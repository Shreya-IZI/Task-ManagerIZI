import { Router } from 'express';
import { NotificationType, Priority, ProofReviewStatus, TaskStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { isAdminOrSuperAdmin, isLeadOrAbove, requirePermission } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { createNotification } from '../../services/notification.service.js';
import { assertProjectAccess } from '../projects/projects.routes.js';

export const tasksRouter = Router();

tasksRouter.use(authenticate);

tasksRouter.get('/', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const priority = typeof req.query.priority === 'string' ? req.query.priority : undefined;
    const assigneeId = typeof req.query.assigneeId === 'string' ? req.query.assigneeId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const mine = req.query.mine === 'true';

    const isAdmin = isAdminOrSuperAdmin(req.user!.roles);

    const tasks = await prisma.task.findMany({
      where: {
        deletedAt: null,
        ...(projectId ? { projectId } : {}),
        ...(status ? { status: status as TaskStatus } : {}),
        ...(priority ? { priority: priority as Priority } : {}),
        ...(mine ? { assignments: { some: { userId: req.user!.id } } } : {}),
        ...(assigneeId ? { assignments: { some: { userId: assigneeId } } } : {}),
        ...(!isAdmin
          ? {
              project: {
                OR: [
                  { managerId: req.user!.id },
                  { members: { some: { userId: req.user!.id } } },
                ],
              },
            }
          : {}),
        ...(search
          ? {
              OR: [
                { code: { contains: search, mode: 'insensitive' } },
                { title: { contains: search, mode: 'insensitive' } },
                { workstream: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        project: { select: { id: true, code: true, name: true } },
        assignedBy: { select: { id: true, fullName: true } },
        assignments: {
          include: { user: { select: { id: true, fullName: true, employeeId: true, designation: true } } },
        },
        _count: {
          select: {
            proofSubmissions: true,
            comments: true,
            subtasks: true,
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
    });

    res.json({ tasks });
  } catch (err) {
    next(err);
  }
});

const createTaskSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().min(5),
  projectId: z.string(),
  workstream: z.string().max(80).optional(),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  status: z.nativeEnum(TaskStatus).default(TaskStatus.ASSIGNED),
  startDate: z.string().optional().nullable(),
  deadline: z.string().optional().nullable(),
  estimatedHours: z.number().positive().optional().nullable(),
  complexity: z.number().int().min(1).max(5).default(2),
  assigneeIds: z.array(z.string()).default([]),
  acceptanceCriteria: z.array(z.string().min(2)).default([]),
  subtasks: z.array(z.string().min(2)).default([]),
});

tasksRouter.post('/', requirePermission('tasks:create'), validate({ body: createTaskSchema }), async (req, res, next) => {
  try {
    await assertProjectAccess(req.body.projectId, req.user!.id, req.user!.roles);

    const project = await prisma.project.findUnique({ where: { id: req.body.projectId } });
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');

    const count = await prisma.task.count({ where: { projectId: project.id } });
    const code = `${project.code}-${101 + count}`;

    const task = await prisma.$transaction(async (tx) => {
      const created = await tx.task.create({
        data: {
          code,
          title: req.body.title,
          description: req.body.description,
          projectId: project.id,
          workstream: req.body.workstream || null,
          assignedById: req.user!.id,
          priority: req.body.priority,
          status: req.body.assigneeIds.length > 0 ? req.body.status : TaskStatus.BACKLOG,
          startDate: req.body.startDate ? new Date(req.body.startDate) : null,
          deadline: req.body.deadline ? new Date(req.body.deadline) : null,
          estimatedHours: req.body.estimatedHours ?? null,
          complexity: req.body.complexity,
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

      if (req.body.acceptanceCriteria.length > 0) {
        await tx.taskAcceptanceCriteria.createMany({
          data: req.body.acceptanceCriteria.map((description: string) => ({
            taskId: created.id,
            description,
          })),
        });
      }

      if (req.body.subtasks.length > 0) {
        await tx.subtask.createMany({
          data: req.body.subtasks.map((title: string, idx: number) => ({
            taskId: created.id,
            title,
            sortOrder: idx,
          })),
        });
      }

      return created;
    });

    for (const userId of req.body.assigneeIds) {
      await createNotification({
        userId,
        type: NotificationType.TASK_ASSIGNED,
        title: `New Task Assigned: ${task.code}`,
        message: `You have been assigned "${task.title}" in ${project.name}.`,
        linkUrl: `/tasks/${task.id}`,
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: 'TASK_CREATED',
      entityType: 'TASK',
      entityId: task.id,
      newValue: { code: task.code, title: task.title, assignees: req.body.assigneeIds },
      ipAddress: req.ip,
    });

    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

tasksRouter.get('/:id', async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: String(req.params.id) },
      include: {
        project: { select: { id: true, code: true, name: true, managerId: true } },
        assignedBy: { select: { id: true, fullName: true, employeeId: true } },
        assignments: {
          include: { user: { select: { id: true, fullName: true, employeeId: true, designation: true } } },
        },
        subtasks: { orderBy: { sortOrder: 'asc' } },
        acceptanceCriteria: { orderBy: { createdAt: 'asc' } },
        comments: {
          include: { user: { select: { id: true, fullName: true, employeeId: true } } },
          orderBy: { createdAt: 'asc' },
        },
        proofSubmissions: {
          include: {
            submittedBy: { select: { id: true, fullName: true, employeeId: true } },
            attachments: true,
            links: true,
            reviews: {
              include: { reviewer: { select: { id: true, fullName: true } } },
              orderBy: { reviewedAt: 'desc' },
            },
          },
          orderBy: { version: 'desc' },
        },
        gitActivities: { orderBy: { eventTimestamp: 'desc' }, take: 30 },
      },
    });

    if (!task || task.deletedAt) {
      throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    }

    await assertProjectAccess(task.projectId, req.user!.id, req.user!.roles);

    res.json({ task });
  } catch (err) {
    next(err);
  }
});

const updateTaskSchema = z.object({
  title: z.string().min(3).max(200).optional(),
  description: z.string().min(5).optional(),
  workstream: z.string().nullable().optional(),
  priority: z.nativeEnum(Priority).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  deadline: z.string().nullable().optional(),
  estimatedHours: z.number().positive().nullable().optional(),
  actualHours: z.number().nonnegative().nullable().optional(),
  complexity: z.number().int().min(1).max(5).optional(),
  assigneeIds: z.array(z.string()).optional(),
});

tasksRouter.patch('/:id', validate({ body: updateTaskSchema }), async (req, res, next) => {
  try {
    const existing = await prisma.task.findUnique({
      where: { id: String(req.params.id) },
      include: {
        assignments: true,
        acceptanceCriteria: true,
        proofSubmissions: { select: { reviewStatus: true } },
      },
    });

    if (!existing || existing.deletedAt) {
      throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    }

    await assertProjectAccess(existing.projectId, req.user!.id, req.user!.roles);

    const leadOrAbove = isLeadOrAbove(req.user!.roles);
    const isAssigned = existing.assignments.some((a) => a.userId === req.user!.id);

    if (!leadOrAbove && !isAssigned) {
      throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this task');
    }

    // Developers can only update status and actualHours on their assigned tasks
    if (!leadOrAbove) {
      const restrictedFields = ['title', 'description', 'priority', 'deadline', 'estimatedHours', 'assigneeIds', 'complexity'];
      const attemptedRestricted = restrictedFields.some((f) => (req.body as Record<string, unknown>)[f] !== undefined);
      if (attemptedRestricted) {
        throw new AppError(403, 'FORBIDDEN', 'Developers cannot modify task scope, priority, or assignments');
      }
      if (req.body.status === TaskStatus.COMPLETED) {
        throw new AppError(403, 'REVIEW_REQUIRED', 'Only Team Leads or Admins can mark a task COMPLETED after Proof of Work review');
      }
    }

    // Enforce Proof of Work & Acceptance Criteria before COMPLETED
    if (req.body.status === TaskStatus.COMPLETED) {
      const hasApprovedProof = existing.proofSubmissions.some(
        (p) => p.reviewStatus === ProofReviewStatus.APPROVED
      );
      if (!hasApprovedProof) {
        throw new AppError(
          400,
          'APPROVED_PROOF_REQUIRED',
          'Cannot mark task COMPLETED without at least one APPROVED Proof of Work submission'
        );
      }
      const unmetCriteria = existing.acceptanceCriteria.some((ac) => !ac.isMet);
      if (unmetCriteria) {
        throw new AppError(
          400,
          'ACCEPTANCE_CRITERIA_UNMET',
          'All acceptance criteria must be marked as met before completing the task'
        );
      }
    }

    const { assigneeIds, deadline, ...fields } = req.body;

    const updated = await prisma.$transaction(async (tx) => {
      const t = await tx.task.update({
        where: { id: existing.id },
        data: {
          ...fields,
          ...(deadline !== undefined ? { deadline: deadline ? new Date(deadline) : null } : {}),
          ...(req.body.status === TaskStatus.COMPLETED ? { completedAt: new Date() } : {}),
        },
      });

      if (assigneeIds) {
        await tx.taskAssignment.deleteMany({ where: { taskId: existing.id } });
        if (assigneeIds.length > 0) {
          await tx.taskAssignment.createMany({
            data: assigneeIds.map((userId: string, idx: number) => ({
              taskId: existing.id,
              userId,
              isPrimary: idx === 0,
            })),
          });
        }
      }

      return t;
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: req.body.status && req.body.status !== existing.status ? 'TASK_STATUS_CHANGED' : 'TASK_UPDATED',
      entityType: 'TASK',
      entityId: existing.id,
      previousValue: { status: existing.status, deadline: existing.deadline },
      newValue: req.body,
      ipAddress: req.ip,
    });

    res.json({ task: updated });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/comments', validate({ body: z.object({ content: z.string().min(1).max(3000) }) }), async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: String(req.params.id) },
      include: { assignments: true },
    });
    if (!task || task.deletedAt) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    await assertProjectAccess(task.projectId, req.user!.id, req.user!.roles);

    const comment = await prisma.taskComment.create({
      data: { taskId: task.id, userId: req.user!.id, content: req.body.content },
      include: { user: { select: { id: true, fullName: true, employeeId: true } } },
    });

    for (const a of task.assignments) {
      if (a.userId !== req.user!.id) {
        await createNotification({
          userId: a.userId,
          type: NotificationType.NEW_COMMENT,
          title: `New Comment on ${task.code}`,
          message: `${req.user!.fullName}: ${req.body.content.slice(0, 120)}`,
          linkUrl: `/tasks/${task.id}`,
        });
      }
    }

    res.status(201).json({ comment });
  } catch (err) {
    next(err);
  }
});

tasksRouter.patch('/:id/subtasks/:subtaskId', async (req, res, next) => {
  try {
    const task = await prisma.task.findUnique({ where: { id: String(req.params.id) } });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    await assertProjectAccess(task.projectId, req.user!.id, req.user!.roles);

    const subtask = await prisma.subtask.update({
      where: { id: String(req.params.subtaskId) },
      data: { isCompleted: Boolean(req.body.isCompleted) },
    });
    res.json({ subtask });
  } catch (err) {
    next(err);
  }
});

tasksRouter.patch('/:id/criteria/:criteriaId', async (req, res, next) => {
  try {
    if (!isLeadOrAbove(req.user!.roles)) {
      throw new AppError(403, 'FORBIDDEN', 'Only Team Leads or Admins can verify acceptance criteria');
    }
    const task = await prisma.task.findUnique({ where: { id: String(req.params.id) } });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    await assertProjectAccess(task.projectId, req.user!.id, req.user!.roles);

    const criteria = await prisma.taskAcceptanceCriteria.update({
      where: { id: String(req.params.criteriaId) },
      data: { isMet: Boolean(req.body.isMet) },
    });
    res.json({ criteria });
  } catch (err) {
    next(err);
  }
});
