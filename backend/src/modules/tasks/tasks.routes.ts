import { Router } from 'express';
import { NotificationType, Priority, ProofReviewStatus, TaskStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma, notDeleted } from '../../config/prisma.js';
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
        ...notDeleted,
        ...(projectId ? { projectId } : {}),
        ...(status ? { status: status as TaskStatus } : {}),
        ...(priority ? { priority: priority as Priority } : {}),
        ...(mine ? { assignments: { some: { userId: req.user!.id } } } : {}),
        ...(assigneeId ? { assignments: { some: { userId: assigneeId } } } : {}),
        ...(!isAdmin
          ? {
              OR: [
                { assignments: { some: { userId: req.user!.id } } },
                {
                  project: {
                    OR: [
                      { managerId: req.user!.id },
                      { members: { some: { userId: req.user!.id } } },
                    ],
                  },
                },
              ],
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
  title: z.string().min(1).max(200),
  description: z.string().min(1),
  projectId: z.string().min(1),
  workstream: z.string().max(80).optional(),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  status: z.nativeEnum(TaskStatus).default(TaskStatus.ASSIGNED),
  startDate: z.string().optional().nullable(),
  deadline: z.string().optional().nullable(),
  estimatedHours: z.number().positive().optional().nullable(),
  complexity: z.number().int().min(1).max(5).default(2),
  milestoneId: z.string().optional().nullable(),
  blockedByTaskId: z.string().optional().nullable(),
  stageName: z.string().optional().nullable(),
  requirementRef: z.string().optional().nullable(),
  activityType: z.enum(['GENERAL', 'PURCHASE', 'BUILD', 'FLIGHT']).default('GENERAL'),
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
          milestoneId: req.body.milestoneId || null,
          blockedByTaskId: req.body.blockedByTaskId || null,
          stageName: req.body.stageName?.trim() || null,
          requirementRef: req.body.requirementRef?.trim() || null,
          activityType: req.body.activityType,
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

        // Ensure assigned users are members of the project so they can access task details, comments, and proofs
        for (const userId of req.body.assigneeIds) {
          const existingMember = await tx.projectMember.findUnique({
            where: { projectId_userId: { projectId: project.id, userId } },
          });
          if (!existingMember) {
            await tx.projectMember.create({
              data: { projectId: project.id, userId, roleLabel: 'Developer' },
            });
          }
        }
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

tasksRouter.get('/help-requests/inbox', async (req, res, next) => {
  try {
    const requests = await prisma.taskHelpRequest.findMany({
      where: {
        OR: [
          { helperId: req.user!.id },
          { requesterId: req.user!.id },
          {
            helperId: null,
            task: {
              project: {
                OR: [
                  { managerId: req.user!.id },
                  { members: { some: { userId: req.user!.id } } },
                ],
              },
            },
          },
        ],
      },
      include: {
        task: { select: { id: true, code: true, title: true, project: { select: { code: true, name: true } } } },
        requester: { select: { id: true, fullName: true, employeeId: true, availabilityStatus: true } },
        helper: { select: { id: true, fullName: true, employeeId: true, availabilityStatus: true } },
        respondedBy: { select: { id: true, fullName: true, employeeId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json({ requests });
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
        milestone: { select: { id: true, title: true, status: true } },
        blockedByTask: { select: { id: true, code: true, title: true, status: true } },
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
        helpRequests: {
          include: {
            requester: { select: { id: true, fullName: true, employeeId: true, availabilityStatus: true } },
            helper: { select: { id: true, fullName: true, employeeId: true, availabilityStatus: true } },
            respondedBy: { select: { id: true, fullName: true, employeeId: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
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
  milestoneId: z.string().nullable().optional(),
  blockedByTaskId: z.string().nullable().optional(),
  stageName: z.string().nullable().optional(),
  requirementRef: z.string().nullable().optional(),
  activityType: z.enum(['GENERAL', 'PURCHASE', 'BUILD', 'FLIGHT']).optional(),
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

    // No buy / build / fly without the 4-point project gate
    const effectiveActivity = req.body.activityType ?? existing.activityType;
    if (
      ['PURCHASE', 'BUILD', 'FLIGHT'].includes(effectiveActivity) &&
      (req.body.status === TaskStatus.IN_PROGRESS || req.body.status === TaskStatus.COMPLETED)
    ) {
      const [reqCount, calcCount, compCount, plannedTestCount] = await Promise.all([
        prisma.requirement.count({ where: { projectId: existing.projectId } }),
        prisma.engineeringCalculation.count({
          where: { projectId: existing.projectId, status: { in: ['CHECKED', 'APPROVED'] } },
        }),
        prisma.componentSelection.count({
          where: { projectId: existing.projectId, approvalStatus: 'APPROVED' },
        }),
        prisma.testDemoRecord.count({
          where: { projectId: existing.projectId, outcome: 'PLANNED', targetValue: { not: null } },
        }),
      ]);
      if (reqCount === 0 || calcCount === 0 || compCount === 0 || plannedTestCount === 0) {
        throw new AppError(
          400,
          'GATE_NOT_READY',
          `STOP: ${effectiveActivity} tasks require project Requirements, a Checked Calculation, an Approved Component, and a Planned Test with Target`
        );
      }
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

    const notifiedIds = new Set<string>();
    for (const a of task.assignments) {
      if (a.userId !== req.user!.id) {
        notifiedIds.add(a.userId);
        await createNotification({
          userId: a.userId,
          type: NotificationType.NEW_COMMENT,
          title: `New Comment on ${task.code}`,
          message: `${req.user!.fullName}: ${req.body.content.slice(0, 120)}`,
          linkUrl: `/tasks/${task.id}`,
        });
      }
    }

    // Parse @mentions (e.g. @EMP001 or @Sanjay)
    const mentionMatches = Array.from(
      String(req.body.content).matchAll(/@([A-Za-z0-9_-]+)/g),
      (m) => m[1].toLowerCase()
    );
    if (mentionMatches.length > 0) {
      const candidates = await prisma.user.findMany({
        where: { ...notDeleted },
        select: { id: true, employeeId: true, fullName: true },
      });
      for (const c of candidates) {
        if (c.id === req.user!.id || notifiedIds.has(c.id)) continue;
        const empMatch = mentionMatches.includes(c.employeeId.toLowerCase());
        const firstName = c.fullName.split(' ')[0].toLowerCase();
        const nameMatch = mentionMatches.includes(firstName);
        if (empMatch || nameMatch) {
          notifiedIds.add(c.id);
          await createNotification({
            userId: c.id,
            type: NotificationType.NEW_COMMENT,
            title: `You were mentioned on ${task.code}`,
            message: `${req.user!.fullName} mentioned you: "${req.body.content.slice(0, 120)}"`,
            linkUrl: `/tasks/${task.id}`,
          });
        }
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

tasksRouter.post(
  '/:id/subtasks',
  validate({ body: z.object({ title: z.string().min(2).max(200) }) }),
  async (req, res, next) => {
    try {
      const task = await prisma.task.findUnique({ where: { id: String(req.params.id) } });
      if (!task || task.deletedAt) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
      await assertProjectAccess(task.projectId, req.user!.id, req.user!.roles);

      const count = await prisma.subtask.count({ where: { taskId: task.id } });
      const subtask = await prisma.subtask.create({
        data: {
          taskId: task.id,
          title: req.body.title.trim(),
          sortOrder: count,
        },
      });
      res.status(201).json({ subtask });
    } catch (err) {
      next(err);
    }
  }
);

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

tasksRouter.post(
  '/:id/help-requests',
  validate({
    body: z.object({
      message: z.string().min(2).max(1000),
      helperId: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const task = await prisma.task.findUnique({
        where: { id: String(req.params.id) },
        include: { project: { include: { members: true } } },
      });
      if (!task || task.deletedAt) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
      await assertProjectAccess(task.projectId, req.user!.id, req.user!.roles);

      const helpRequest = await prisma.taskHelpRequest.create({
        data: {
          taskId: task.id,
          requesterId: req.user!.id,
          helperId: req.body.helperId || null,
          message: req.body.message.trim(),
          status: 'OPEN',
        },
        include: {
          requester: { select: { id: true, fullName: true, employeeId: true, availabilityStatus: true } },
          helper: { select: { id: true, fullName: true, employeeId: true, availabilityStatus: true } },
        },
      });

      const targetIds = req.body.helperId
        ? [req.body.helperId]
        : task.project.members.map((m) => m.userId).filter((uid) => uid !== req.user!.id);

      for (const uid of targetIds) {
        await createNotification({
          userId: uid,
          type: NotificationType.NEW_COMMENT,
          title: `Help Requested on ${task.code}`,
          message: `${req.user!.fullName} asked for help: "${req.body.message.slice(0, 120)}"`,
          linkUrl: `/tasks/${task.id}`,
        });
      }

      res.status(201).json({ helpRequest });
    } catch (err) {
      next(err);
    }
  }
);

tasksRouter.patch(
  '/help-requests/:requestId',
  validate({
    body: z.object({
      status: z.enum(['ACCEPTED', 'BUSY', 'RESOLVED']),
      availabilityNote: z.string().max(500).optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const existing = await prisma.taskHelpRequest.findUnique({
        where: { id: String(req.params.requestId) },
        include: { task: true },
      });
      if (!existing) throw new AppError(404, 'HELP_REQUEST_NOT_FOUND', 'Help request not found');
      await assertProjectAccess(existing.task.projectId, req.user!.id, req.user!.roles);

      const updated = await prisma.taskHelpRequest.update({
        where: { id: existing.id },
        data: {
          status: req.body.status,
          availabilityNote: req.body.availabilityNote || null,
          respondedById: req.user!.id,
          respondedAt: new Date(),
        },
        include: {
          requester: { select: { id: true, fullName: true, employeeId: true } },
          helper: { select: { id: true, fullName: true, employeeId: true } },
          respondedBy: { select: { id: true, fullName: true, employeeId: true } },
        },
      });

      if (existing.requesterId !== req.user!.id) {
        await createNotification({
          userId: existing.requesterId,
          type: NotificationType.NEW_COMMENT,
          title: `Help Response on ${existing.task.code}`,
          message: `${req.user!.fullName} responded (${req.body.status}): ${req.body.availabilityNote || 'Check task details'}`,
          linkUrl: `/tasks/${existing.taskId}`,
        });
      }

      res.json({ helpRequest: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Trigger Deadline & Overdue Reminders
tasksRouter.post('/reminders/check', async (_req, res, next) => {
  try {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const todayStart = new Date(now);
    todayStart.setUTCHours(0, 0, 0, 0);

    const dueTasks = await prisma.task.findMany({
      where: {
        ...notDeleted,
        status: { not: TaskStatus.COMPLETED },
        deadline: { lte: tomorrow },
      },
      include: {
        assignments: true,
        project: { select: { managerId: true, code: true } },
      },
    });

    let sentCount = 0;
    for (const t of dueTasks) {
      if (!t.deadline) continue;
      const isOverdue = t.deadline < now;
      const type = isOverdue ? NotificationType.TASK_OVERDUE : NotificationType.TASK_DEADLINE_APPROACHING;
      const title = isOverdue ? `Task Overdue: ${t.code}` : `Deadline Approaching: ${t.code}`;
      const recipients = Array.from(
        new Set([...t.assignments.map((a) => a.userId), t.project.managerId])
      );

      for (const uid of recipients) {
        const alreadySentToday = await prisma.notification.findFirst({
          where: {
            userId: uid,
            type,
            title,
            createdAt: { gte: todayStart },
          },
        });
        if (!alreadySentToday) {
          await createNotification({
            userId: uid,
            type,
            title,
            message: `"${t.title}" is ${isOverdue ? 'overdue' : 'due within 24 hours'}.`,
            linkUrl: `/tasks/${t.id}`,
          });
          sentCount += 1;
        }
      }
    }

    res.json({ checkedTasks: dueTasks.length, sentNotifications: sentCount });
  } catch (err) {
    next(err);
  }
});
