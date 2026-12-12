import { Router } from 'express';
import { IdeaCategory, IdeaStatus, NotificationType, Priority, TaskStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma, notDeleted } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { createNotification } from '../../services/notification.service.js';

export const ideasRouter = Router();

ideasRouter.use(authenticate);

ideasRouter.get('/', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const ideas = await prisma.idea.findMany({
      where: {
        ...notDeleted,
        ...(status ? { status: status as IdeaStatus } : {}),
        ...(category ? { category: category as IdeaCategory } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { ideaCode: { contains: search, mode: 'insensitive' } },
                { problemStatement: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        submittedBy: { select: { id: true, fullName: true, employeeId: true, designation: true } },
        project: { select: { id: true, code: true, name: true } },
        votes: { select: { userId: true } },
        comments: {
          include: { user: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const formatted = ideas.map((i) => ({
      ...i,
      voteCount: i.votes.length,
      hasVoted: i.votes.some((v) => v.userId === req.user!.id),
    }));

    res.json({ ideas: formatted });
  } catch (err) {
    next(err);
  }
});

const createIdeaSchema = z.object({
  title: z.string().min(4).max(160),
  category: z.nativeEnum(IdeaCategory),
  projectId: z.string().optional().nullable(),
  problemStatement: z.string().min(10),
  proposedSolution: z.string().min(10),
  expectedBenefit: z.string().min(5),
  technicalFeasibility: z.string().min(3),
  estimatedEffort: z.string().min(2),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
});

ideasRouter.post('/', validate({ body: createIdeaSchema }), async (req, res, next) => {
  try {
    const count = await prisma.idea.count();
    const ideaCode = `IDEA-${101 + count}`;

    const idea = await prisma.idea.create({
      data: {
        ...req.body,
        ideaCode,
        projectId: req.body.projectId || null,
        submittedById: req.user!.id,
      },
      include: {
        submittedBy: { select: { id: true, fullName: true, employeeId: true } },
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'IDEA_SUBMITTED',
      entityType: 'IDEA',
      entityId: idea.id,
      newValue: { ideaCode, title: idea.title, category: idea.category },
      ipAddress: req.ip,
    });

    res.status(201).json({ idea });
  } catch (err) {
    next(err);
  }
});

ideasRouter.patch(
  '/:id',
  requirePermission('ideas:review'),
  validate({
    body: z.object({
      status: z.nativeEnum(IdeaStatus).optional(),
      priority: z.nativeEnum(Priority).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const existing = await prisma.idea.findUnique({ where: { id: String(req.params.id) } });
      if (!existing || existing.deletedAt) throw new AppError(404, 'IDEA_NOT_FOUND', 'Idea not found');

      const updated = await prisma.idea.update({
        where: { id: existing.id },
        data: req.body,
      });

      if (req.body.status && req.body.status !== existing.status) {
        await createNotification({
          userId: existing.submittedById,
          type: NotificationType.IDEA_REVIEWED,
          title: `Idea ${existing.ideaCode} Updated`,
          message: `Your idea "${existing.title}" is now ${req.body.status}.`,
          linkUrl: `/ideas`,
        });
      }

      await recordAuditLog({
        userId: req.user!.id,
        action: 'IDEA_REVIEWED',
        entityType: 'IDEA',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: req.body,
        ipAddress: req.ip,
      });

      res.json({ idea: updated });
    } catch (err) {
      next(err);
    }
  }
);

ideasRouter.post('/:id/vote', async (req, res, next) => {
  try {
    const ideaId = String(req.params.id);
    const existing = await prisma.ideaVote.findUnique({
      where: { ideaId_userId: { ideaId, userId: req.user!.id } },
    });

    if (existing) {
      await prisma.ideaVote.delete({ where: { id: existing.id } });
      return res.json({ voted: false });
    }

    await prisma.ideaVote.create({
      data: { ideaId, userId: req.user!.id },
    });
    res.json({ voted: true });
  } catch (err) {
    next(err);
  }
});

ideasRouter.post(
  '/:id/comments',
  validate({ body: z.object({ content: z.string().min(1).max(2000) }) }),
  async (req, res, next) => {
    try {
      const comment = await prisma.ideaComment.create({
        data: { ideaId: String(req.params.id), userId: req.user!.id, content: req.body.content },
        include: { user: { select: { id: true, fullName: true } } },
      });
      res.status(201).json({ comment });
    } catch (err) {
      next(err);
    }
  }
);

ideasRouter.post(
  '/:id/convert-to-task',
  requirePermission('ideas:review'),
  validate({ body: z.object({ projectId: z.string(), assigneeIds: z.array(z.string()).default([]) }) }),
  async (req, res, next) => {
    try {
      const idea = await prisma.idea.findUnique({ where: { id: String(req.params.id) } });
      if (!idea || idea.deletedAt) throw new AppError(404, 'IDEA_NOT_FOUND', 'Idea not found');
      if (idea.convertedTaskId) {
        throw new AppError(400, 'ALREADY_CONVERTED', 'Idea has already been converted to a task');
      }

      const project = await prisma.project.findUnique({ where: { id: req.body.projectId } });
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Target project not found');

      const taskCount = await prisma.task.count({ where: { projectId: project.id } });
      const taskCode = `${project.code}-${101 + taskCount}`;

      const task = await prisma.$transaction(async (tx) => {
        const created = await tx.task.create({
          data: {
            code: taskCode,
            title: `[Idea ${idea.ideaCode}] ${idea.title}`,
            description: `Problem:\n${idea.problemStatement}\n\nProposed Solution:\n${idea.proposedSolution}\n\nExpected Benefit:\n${idea.expectedBenefit}`,
            projectId: project.id,
            workstream: 'Innovation',
            assignedById: req.user!.id,
            priority: idea.priority,
            status: req.body.assigneeIds.length > 0 ? TaskStatus.ASSIGNED : TaskStatus.BACKLOG,
          },
        });

        if (req.body.assigneeIds.length > 0) {
          await tx.taskAssignment.createMany({
            data: req.body.assigneeIds.map((userId: string, idx: number) => ({
              taskId: created.id,
              userId,
              isPrimary: idx === 0,
            })),
          });
        }

        await tx.idea.update({
          where: { id: idea.id },
          data: { status: IdeaStatus.IN_DEVELOPMENT, convertedTaskId: created.id },
        });

        return created;
      });

      await recordAuditLog({
        userId: req.user!.id,
        action: 'IDEA_CONVERTED_TO_TASK',
        entityType: 'IDEA',
        entityId: idea.id,
        newValue: { taskId: task.id, taskCode: task.code },
        ipAddress: req.ip,
      });

      res.status(201).json({ task });
    } catch (err) {
      next(err);
    }
  }
);
