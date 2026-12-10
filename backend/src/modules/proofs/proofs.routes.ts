import { Router } from 'express';
import {
  NotificationType,
  ProofCategory,
  ProofReviewStatus,
  ReviewDecision,
  TaskStatus,
} from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { isAdminOrSuperAdmin, isLeadOrAbove, requirePermission } from '../../middleware/rbac.js';
import { uploadMiddleware } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { createNotification } from '../../services/notification.service.js';
import { storeUploadedFile } from '../../services/storage.service.js';
import { assertProjectAccess } from '../projects/projects.routes.js';

export const proofsRouter = Router();

proofsRouter.use(authenticate);

// Review queue for Team Leads & Admins
proofsRouter.get('/proofs/queue', requirePermission('proofs:review'), async (req, res, next) => {
  try {
    const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
    const isAdmin = isAdminOrSuperAdmin(req.user!.roles);

    const proofs = await prisma.proofSubmission.findMany({
      where: {
        reviewStatus: statusParam
          ? (statusParam as ProofReviewStatus)
          : { in: [ProofReviewStatus.SUBMITTED, ProofReviewStatus.UNDER_REVIEW] },
        ...(!isAdmin
          ? {
              task: {
                project: {
                  OR: [{ managerId: req.user!.id }, { members: { some: { userId: req.user!.id } } }],
                },
              },
            }
          : {}),
      },
      include: {
        task: {
          select: {
            id: true,
            code: true,
            title: true,
            status: true,
            project: { select: { id: true, code: true, name: true } },
          },
        },
        submittedBy: { select: { id: true, fullName: true, employeeId: true, designation: true } },
        attachments: true,
        links: true,
        reviews: {
          include: { reviewer: { select: { id: true, fullName: true } } },
          orderBy: { reviewedAt: 'desc' },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });

    res.json({ proofs });
  } catch (err) {
    next(err);
  }
});

// List proofs for a task
proofsRouter.get('/tasks/:id/proofs', async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({ where: { id: String(req.params.id) } });
    if (!task || task.deletedAt) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');

    await assertProjectAccess(task.projectId, req.user!.id, req.user!.roles);

    const proofs = await prisma.proofSubmission.findMany({
      where: { taskId: task.id },
      include: {
        submittedBy: { select: { id: true, fullName: true, employeeId: true } },
        attachments: true,
        links: true,
        reviews: {
          include: { reviewer: { select: { id: true, fullName: true } } },
          orderBy: { reviewedAt: 'desc' },
        },
        comments: {
          include: { user: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { version: 'desc' },
    });

    res.json({ proofs });
  } catch (err) {
    next(err);
  }
});

const createProofSchema = z.object({
  workDescription: z.string().min(10, 'Provide a clear work description (min 10 chars)'),
  evidenceCategory: z.nativeEnum(ProofCategory),
  testingPerformed: z.string().optional(),
  testingResult: z.string().optional(),
  parentProofId: z.string().optional(),
  submitNow: z.union([z.boolean(), z.string()]).optional(),
  links: z
    .union([
      z.string(),
      z.array(z.object({ label: z.string().min(1), url: z.string().url(), linkType: z.string().default('EXTERNAL') })),
    ])
    .optional(),
});

proofsRouter.post(
  '/tasks/:id/proofs',
  uploadMiddleware.array('files', 10),
  async (req, res, next) => {
    try {
      const task = await prisma.task.findUnique({
        where: { id: String(req.params.id) },
        include: { project: true, assignments: true },
      });
      if (!task || task.deletedAt) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');

      await assertProjectAccess(task.projectId, req.user!.id, req.user!.roles);

      const isAssigned = task.assignments.some((a) => a.userId === req.user!.id);
      if (!isAssigned && !isLeadOrAbove(req.user!.roles)) {
        throw new AppError(403, 'FORBIDDEN', 'Only assigned developers or leads can submit proof for this task');
      }

      const parsed = createProofSchema.parse(req.body);
      let parsedLinks: Array<{ label: string; url: string; linkType: string }> = [];
      if (typeof parsed.links === 'string' && parsed.links.trim()) {
        parsedLinks = JSON.parse(parsed.links);
      } else if (Array.isArray(parsed.links)) {
        parsedLinks = parsed.links;
      }

      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      const submitNow = parsed.submitNow === true || parsed.submitNow === 'true';

      if (submitNow && files.length === 0 && parsedLinks.length === 0) {
        throw new AppError(
          400,
          'EVIDENCE_REQUIRED',
          'At least one uploaded file or external/GitHub link is required to submit proof'
        );
      }

      const storedFiles = await Promise.all(
        files.map((file) => storeUploadedFile(file, `proofs/${task.code}`))
      );

      const existingCount = await prisma.proofSubmission.count({ where: { taskId: task.id } });
      const version = existingCount + 1;
      const submissionCode = `POW-${task.code}-V${version}`;

      const proof = await prisma.$transaction(async (tx) => {
        const created = await tx.proofSubmission.create({
          data: {
            submissionCode,
            taskId: task.id,
            submittedById: req.user!.id,
            version,
            parentProofId: parsed.parentProofId || null,
            workDescription: parsed.workDescription,
            evidenceCategory: parsed.evidenceCategory,
            testingPerformed: parsed.testingPerformed || null,
            testingResult: parsed.testingResult || null,
            reviewStatus: submitNow ? ProofReviewStatus.SUBMITTED : ProofReviewStatus.DRAFT,
            submittedAt: submitNow ? new Date() : null,
            attachments: {
              create: storedFiles,
            },
            links: {
              create: parsedLinks.map((l) => ({
                label: l.label,
                url: l.url,
                linkType: l.linkType || 'EXTERNAL',
              })),
            },
          },
          include: { attachments: true, links: true },
        });

        if (submitNow) {
          await tx.task.update({
            where: { id: task.id },
            data: { status: TaskStatus.UNDER_REVIEW },
          });
        }

        return created;
      });

      if (submitNow) {
        await createNotification({
          userId: task.project.managerId,
          type: NotificationType.PROOF_SUBMITTED,
          title: `Proof Submitted: ${task.code} (v${version})`,
          message: `${req.user!.fullName} submitted proof of work for "${task.title}".`,
          linkUrl: `/tasks/${task.id}`,
        });
      }

      await recordAuditLog({
        userId: req.user!.id,
        action: submitNow ? 'PROOF_SUBMITTED' : 'PROOF_DRAFT_CREATED',
        entityType: 'PROOF_SUBMISSION',
        entityId: proof.id,
        newValue: { submissionCode, version, taskCode: task.code, filesCount: storedFiles.length },
        ipAddress: req.ip,
      });

      res.status(201).json({ proof });
    } catch (err) {
      next(err);
    }
  }
);

// Submit an existing draft proof
proofsRouter.post('/proofs/:id/submit', async (req, res, next) => {
  try {
    const proof = await prisma.proofSubmission.findUnique({
      where: { id: String(req.params.id) },
      include: {
        task: { include: { project: true } },
        attachments: true,
        links: true,
      },
    });

    if (!proof) throw new AppError(404, 'PROOF_NOT_FOUND', 'Proof submission not found');

    if (proof.submittedById !== req.user!.id && !isLeadOrAbove(req.user!.roles)) {
      throw new AppError(403, 'FORBIDDEN', 'Only the submitter can submit this proof');
    }

    if (proof.reviewStatus === ProofReviewStatus.APPROVED) {
      throw new AppError(400, 'PROOF_IMMUTABLE', 'Approved proof cannot be modified or resubmitted');
    }

    if (proof.attachments.length === 0 && proof.links.length === 0) {
      throw new AppError(400, 'EVIDENCE_REQUIRED', 'Attach at least one file or link before submitting');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const p = await tx.proofSubmission.update({
        where: { id: proof.id },
        data: {
          reviewStatus: ProofReviewStatus.SUBMITTED,
          submittedAt: new Date(),
        },
      });
      await tx.task.update({
        where: { id: proof.taskId },
        data: { status: TaskStatus.UNDER_REVIEW },
      });
      return p;
    });

    await createNotification({
      userId: proof.task.project.managerId,
      type: NotificationType.PROOF_SUBMITTED,
      title: `Proof Submitted: ${proof.submissionCode}`,
      message: `${req.user!.fullName} submitted proof for "${proof.task.title}".`,
      linkUrl: `/tasks/${proof.taskId}`,
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'PROOF_SUBMITTED',
      entityType: 'PROOF_SUBMISSION',
      entityId: proof.id,
      previousValue: { reviewStatus: proof.reviewStatus },
      newValue: { reviewStatus: ProofReviewStatus.SUBMITTED },
      ipAddress: req.ip,
    });

    res.json({ proof: updated });
  } catch (err) {
    next(err);
  }
});

// Prevent silent replacement or deletion of approved proof
proofsRouter.patch('/proofs/:id', async (req, res, next) => {
  try {
    const proof = await prisma.proofSubmission.findUnique({ where: { id: String(req.params.id) } });
    if (!proof) throw new AppError(404, 'PROOF_NOT_FOUND', 'Proof submission not found');
    if (proof.reviewStatus === ProofReviewStatus.APPROVED) {
      throw new AppError(403, 'PROOF_IMMUTABLE', 'Approved proof evidence is immutable and cannot be modified');
    }
    if (proof.submittedById !== req.user!.id) {
      throw new AppError(403, 'FORBIDDEN', 'You can only edit your own draft proof');
    }
    const updated = await prisma.proofSubmission.update({
      where: { id: proof.id },
      data: {
        workDescription: req.body.workDescription ?? proof.workDescription,
        testingPerformed: req.body.testingPerformed ?? proof.testingPerformed,
        testingResult: req.body.testingResult ?? proof.testingResult,
      },
    });
    res.json({ proof: updated });
  } catch (err) {
    next(err);
  }
});

proofsRouter.delete('/proofs/:id', async (req, res, next) => {
  try {
    const proof = await prisma.proofSubmission.findUnique({ where: { id: String(req.params.id) } });
    if (!proof) throw new AppError(404, 'PROOF_NOT_FOUND', 'Proof submission not found');
    if (proof.reviewStatus === ProofReviewStatus.APPROVED) {
      throw new AppError(403, 'PROOF_IMMUTABLE', 'Approved proof evidence cannot be deleted');
    }
    if (proof.submittedById !== req.user!.id && !isAdminOrSuperAdmin(req.user!.roles)) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions to delete this draft');
    }
    await prisma.proofSubmission.delete({ where: { id: proof.id } });
    res.json({ message: 'Draft proof deleted' });
  } catch (err) {
    next(err);
  }
});

const reviewProofSchema = z.object({
  decision: z.nativeEnum(ReviewDecision),
  comments: z.string().min(3, 'Review comments are required'),
});

proofsRouter.post(
  '/proofs/:id/review',
  requirePermission('proofs:review'),
  validate({ body: reviewProofSchema }),
  async (req, res, next) => {
    try {
      const proof = await prisma.proofSubmission.findUnique({
        where: { id: String(req.params.id) },
        include: { task: true },
      });
      if (!proof) throw new AppError(404, 'PROOF_NOT_FOUND', 'Proof submission not found');

      await assertProjectAccess(proof.task.projectId, req.user!.id, req.user!.roles);

      if (
        proof.reviewStatus !== ProofReviewStatus.SUBMITTED &&
        proof.reviewStatus !== ProofReviewStatus.UNDER_REVIEW
      ) {
        throw new AppError(
          400,
          'INVALID_PROOF_STATE',
          `Cannot review proof in status ${proof.reviewStatus}`
        );
      }

      const { decision, comments } = req.body;
      const nextReviewStatus =
        decision === ReviewDecision.APPROVED
          ? ProofReviewStatus.APPROVED
          : decision === ReviewDecision.CHANGES_REQUESTED
            ? ProofReviewStatus.CHANGES_REQUESTED
            : ProofReviewStatus.REJECTED;

      const result = await prisma.$transaction(async (tx) => {
        const review = await tx.proofReview.create({
          data: {
            proofSubmissionId: proof.id,
            reviewerId: req.user!.id,
            decision,
            comments,
          },
        });

        const updatedProof = await tx.proofSubmission.update({
          where: { id: proof.id },
          data: {
            reviewStatus: nextReviewStatus,
            ...(decision === ReviewDecision.APPROVED ? { approvedAt: new Date() } : {}),
          },
        });

        if (decision === ReviewDecision.CHANGES_REQUESTED) {
          await tx.task.update({
            where: { id: proof.taskId },
            data: { status: TaskStatus.CHANGES_REQUESTED },
          });
        }

        return { review, updatedProof };
      });

      const notifType =
        decision === ReviewDecision.APPROVED
          ? NotificationType.PROOF_APPROVED
          : decision === ReviewDecision.CHANGES_REQUESTED
            ? NotificationType.PROOF_CHANGES_REQUESTED
            : NotificationType.PROOF_REJECTED;

      await createNotification({
        userId: proof.submittedById,
        type: notifType,
        title: `Proof ${decision}: ${proof.submissionCode}`,
        message: `${req.user!.fullName} reviewed your proof: "${comments}"`,
        linkUrl: `/tasks/${proof.taskId}`,
      });

      await recordAuditLog({
        userId: req.user!.id,
        action: `PROOF_${decision}`,
        entityType: 'PROOF_SUBMISSION',
        entityId: proof.id,
        previousValue: { reviewStatus: proof.reviewStatus },
        newValue: { reviewStatus: nextReviewStatus, comments },
        ipAddress: req.ip,
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);
