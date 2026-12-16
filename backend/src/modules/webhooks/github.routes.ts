import { Router } from 'express';
import { GitEventType } from '@prisma/client';
import { prisma, notDeleted } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { extractTaskCode, verifyGitHubSignature } from '../../services/github.service.js';

export const webhooksRouter = Router();

webhooksRouter.post('/webhooks/github', async (req, res, next) => {
  try {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body));
    const sig = req.header('x-hub-signature-256');
    const event = req.header('x-github-event') || 'unknown';

    if (!verifyGitHubSignature(rawBody, sig)) {
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid GitHub webhook signature');
    }

    const payload = req.body as Record<string, any>;
    const repoFullName: string = payload.repository?.full_name || 'unknown/repo';

    const project = await prisma.project.findFirst({
      where: { repositoryFullName: repoFullName, ...notDeleted },
      select: { id: true },
    });

    const createdRecords: string[] = [];

    if (event === 'push' && Array.isArray(payload.commits)) {
      const branch = typeof payload.ref === 'string' ? payload.ref.replace('refs/heads/', '') : null;
      for (const commit of payload.commits) {
        const taskCode = extractTaskCode(branch, commit.message);
        const task = taskCode
          ? await prisma.task.findUnique({ where: { code: taskCode }, select: { id: true, projectId: true } })
          : null;

        const record = await prisma.gitActivity.create({
          data: {
            projectId: task?.projectId ?? project?.id ?? null,
            taskId: task?.id ?? null,
            taskCodeMatched: taskCode,
            eventType: GitEventType.COMMIT,
            repository: repoFullName,
            branch,
            commitSha: commit.id,
            commitMessage: commit.message,
            authorName: commit.author?.name || payload.pusher?.name || 'unknown',
            authorEmail: commit.author?.email || null,
            eventTimestamp: new Date(commit.timestamp || Date.now()),
          },
        });
        createdRecords.push(record.id);
      }
    } else if (event === 'create' && payload.ref_type === 'branch') {
      const branch = payload.ref as string;
      const taskCode = extractTaskCode(branch);
      const task = taskCode
        ? await prisma.task.findUnique({ where: { code: taskCode }, select: { id: true, projectId: true } })
        : null;

      const record = await prisma.gitActivity.create({
        data: {
          projectId: task?.projectId ?? project?.id ?? null,
          taskId: task?.id ?? null,
          taskCodeMatched: taskCode,
          eventType: GitEventType.BRANCH_CREATED,
          repository: repoFullName,
          branch,
          authorName: payload.sender?.login || 'unknown',
          eventTimestamp: new Date(),
        },
      });
      createdRecords.push(record.id);
    } else if (event === 'pull_request' && payload.pull_request) {
      const pr = payload.pull_request;
      const branch = pr.head?.ref as string | undefined;
      const taskCode = extractTaskCode(branch, pr.title);
      const task = taskCode
        ? await prisma.task.findUnique({ where: { code: taskCode }, select: { id: true, projectId: true } })
        : null;

      const isMerged = payload.action === 'closed' && pr.merged === true;
      const record = await prisma.gitActivity.create({
        data: {
          projectId: task?.projectId ?? project?.id ?? null,
          taskId: task?.id ?? null,
          taskCodeMatched: taskCode,
          eventType: isMerged ? GitEventType.MERGE : GitEventType.PULL_REQUEST,
          repository: repoFullName,
          branch: branch || null,
          commitSha: pr.merge_commit_sha || pr.head?.sha || null,
          authorName: pr.user?.login || 'unknown',
          pullRequestNumber: pr.number,
          pullRequestTitle: pr.title,
          pullRequestUrl: pr.html_url,
          pullRequestStatus: isMerged ? 'merged' : pr.state,
          eventTimestamp: new Date(pr.updated_at || Date.now()),
        },
      });
      createdRecords.push(record.id);
    } else if (event === 'pull_request_review' && payload.pull_request) {
      const pr = payload.pull_request;
      const taskCode = extractTaskCode(pr.head?.ref, pr.title);
      const task = taskCode
        ? await prisma.task.findUnique({ where: { code: taskCode }, select: { id: true, projectId: true } })
        : null;

      const record = await prisma.gitActivity.create({
        data: {
          projectId: task?.projectId ?? project?.id ?? null,
          taskId: task?.id ?? null,
          taskCodeMatched: taskCode,
          eventType: GitEventType.PULL_REQUEST_REVIEW,
          repository: repoFullName,
          branch: pr.head?.ref || null,
          authorName: payload.review?.user?.login || 'unknown',
          pullRequestNumber: pr.number,
          pullRequestTitle: pr.title,
          pullRequestUrl: payload.review?.html_url || pr.html_url,
          pullRequestStatus: payload.review?.state || 'reviewed',
          eventTimestamp: new Date(payload.review?.submitted_at || Date.now()),
        },
      });
      createdRecords.push(record.id);
    }

    await recordAuditLog({
      action: 'GITHUB_WEBHOOK_RECEIVED',
      entityType: 'GIT_ACTIVITY',
      entityId: repoFullName,
      newValue: { event, recordsCreated: createdRecords.length },
      ipAddress: req.ip,
    });

    res.json({ received: true, event, recordsCreated: createdRecords.length });
  } catch (err) {
    next(err);
  }
});

webhooksRouter.get('/git-activities', authenticate, async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const taskId = typeof req.query.taskId === 'string' ? req.query.taskId : undefined;

    const activities = await prisma.gitActivity.findMany({
      where: {
        ...(projectId ? { projectId } : {}),
        ...(taskId ? { taskId } : {}),
      },
      include: {
        project: { select: { id: true, code: true, name: true } },
        task: { select: { id: true, code: true, title: true } },
      },
      orderBy: { eventTimestamp: 'desc' },
      take: 100,
    });

    res.json({ activities });
  } catch (err) {
    next(err);
  }
});
