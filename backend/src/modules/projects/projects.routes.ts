import { Router } from 'express';
import { NotificationType, Priority, ProjectStatus, TaskStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma, notDeleted } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { isAdminOrSuperAdmin, isLeadOrAbove, requirePermission } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { createNotification } from '../../services/notification.service.js';

export const projectsRouter = Router();

projectsRouter.use(authenticate);

export async function assertProjectAccess(projectId: string, userId: string, roles: any[]): Promise<void> {
  if (isAdminOrSuperAdmin(roles)) return;

  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      ...notDeleted,
      OR: [{ managerId: userId }, { members: { some: { userId } } }],
    },
    select: { id: true },
  });

  if (!project) {
    throw new AppError(403, 'PROJECT_ACCESS_DENIED', 'You do not have access to this project');
  }
}

projectsRouter.get('/', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const isAdmin = isAdminOrSuperAdmin(req.user!.roles);

    const projects = await prisma.project.findMany({
      where: {
        ...notDeleted,
        ...(!isAdmin
          ? {
              OR: [
                { managerId: req.user!.id },
                { members: { some: { userId: req.user!.id } } },
              ],
            }
          : {}),
        ...(status ? { status: status as ProjectStatus } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { code: { contains: search, mode: 'insensitive' } },
                { category: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        manager: { select: { id: true, fullName: true, employeeId: true, email: true } },
        members: {
          include: { user: { select: { id: true, fullName: true, employeeId: true, designation: true } } },
        },
        _count: { select: { tasks: { where: { ...notDeleted } } } },
        tasks: {
          where: { ...notDeleted },
          select: { status: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const formatted = projects.map((p) => {
      const totalTasks = p.tasks.length;
      const completedTasks = p.tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      const computedProgress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : p.progressPercent;
      const { tasks: _tasks, ...rest } = p;
      return {
        ...rest,
        taskStats: { total: totalTasks, completed: completedTasks },
        progressPercent: computedProgress,
      };
    });

    res.json({ projects: formatted });
  } catch (err) {
    next(err);
  }
});

const createProjectSchema = z.object({
  code: z.string().min(2).max(12).toUpperCase().regex(/^[A-Z0-9_-]+$/).optional(),
  name: z.string().min(2).max(120),
  description: z.string().min(1),
  category: z.string().min(2).max(80),
  documentation: z.string().optional(),
  repositoryUrl: z.string().url().optional().or(z.literal('')),
  repositoryFullName: z.string().optional(),
  managerId: z.string(),
  departmentId: z.string().optional().nullable(),
  startDate: z.string(),
  expectedCompletionDate: z.string().optional().nullable(),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  status: z.nativeEnum(ProjectStatus).default(ProjectStatus.PLANNING),
  trl: z.number().int().min(1).max(9).default(1),
  targetWeightGrams: z.number().positive().optional().nullable(),
  memberIds: z.array(z.string()).optional(),
});

projectsRouter.post('/', requirePermission('projects:create'), validate({ body: createProjectSchema }), async (req, res, next) => {
  try {
    const { memberIds, departmentId, startDate, expectedCompletionDate, repositoryUrl, code: rawCode, ...data } = req.body;

    let code = rawCode;
    if (!code) {
      const count = await prisma.project.count();
      code = `PRJ-${String(count + 1).padStart(3, '0')}`;
    }

    const existingCode = await prisma.project.findUnique({ where: { code } });
    if (existingCode) {
      throw new AppError(409, 'PROJECT_CODE_EXISTS', `Project code ${code} already exists`);
    }

    let deptMemberIds: string[] = [];
    if (departmentId) {
      const deptUsers = await prisma.user.findMany({
        where: { ...notDeleted, departmentId },
        select: { id: true },
      });
      deptMemberIds = deptUsers.map((u) => u.id);
    }

    const uniqueMembers = Array.from(new Set([data.managerId, ...(memberIds || []), ...deptMemberIds]));

    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          ...data,
          code,
          repositoryUrl: repositoryUrl || null,
          startDate: new Date(startDate),
          expectedCompletionDate: expectedCompletionDate ? new Date(expectedCompletionDate) : null,
        },
      });

      await tx.projectMember.createMany({
        data: uniqueMembers.map((userId) => ({
          projectId: created.id,
          userId,
          roleLabel: userId === data.managerId ? 'Project Lead' : 'Developer',
        })),
      });

      return created;
    });

    for (const uid of uniqueMembers) {
      await createNotification({
        userId: uid,
        type: NotificationType.PROJECT_UPDATED,
        title: `Assigned to Project ${project.code}`,
        message:
          uid === data.managerId
            ? `You were assigned as Manager for "${project.name}".`
            : `You were added to team for project "${project.name}".`,
        linkUrl: `/projects/${project.id}`,
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: 'PROJECT_CREATED',
      entityType: 'PROJECT',
      entityId: project.id,
      newValue: { code: project.code, name: project.name, status: project.status },
      ipAddress: req.ip,
    });

    res.status(201).json({ project });
  } catch (err) {
    next(err);
  }
});

projectsRouter.get('/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    await assertProjectAccess(id, req.user!.id, req.user!.roles);

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        manager: { select: { id: true, fullName: true, employeeId: true, email: true } },
        members: {
          include: {
            user: {
              select: { id: true, fullName: true, employeeId: true, designation: true, email: true },
            },
          },
        },
        tasks: {
          where: { ...notDeleted },
          include: {
            assignments: { include: { user: { select: { id: true, fullName: true, employeeId: true } } } },
          },
          orderBy: { updatedAt: 'desc' },
        },
        gitActivities: { take: 20, orderBy: { eventTimestamp: 'desc' } },
        attachments: true,
        milestones: { orderBy: { dueDate: 'asc' } },
      },
    });

    if (!project || project.deletedAt) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    const totalTasks = project.tasks.length;
    const completedTasks = project.tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;

    res.json({
      project: {
        ...project,
        progressPercent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : project.progressPercent,
      },
    });
  } catch (err) {
    next(err);
  }
});

const updateProjectSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().min(5).optional(),
  category: z.string().min(2).max(80).optional(),
  documentation: z.string().nullable().optional(),
  repositoryUrl: z.string().nullable().optional(),
  repositoryFullName: z.string().nullable().optional(),
  managerId: z.string().optional(),
  expectedCompletionDate: z.string().nullable().optional(),
  priority: z.nativeEnum(Priority).optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
  trl: z.number().int().min(1).max(9).optional(),
  targetWeightGrams: z.number().positive().nullable().optional(),
});

projectsRouter.patch('/:id', requirePermission('projects:update'), validate({ body: updateProjectSchema }), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    await assertProjectAccess(id, req.user!.id, req.user!.roles);

    const existing = await prisma.project.findUnique({
      where: { id },
      include: { members: true, tasks: { include: { assignments: true } } },
    });
    if (!existing || existing.deletedAt) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');

    const { expectedCompletionDate, ...rest } = req.body;
    const updated = await prisma.project.update({
      where: { id: existing.id },
      data: {
        ...rest,
        ...(expectedCompletionDate !== undefined
          ? { expectedCompletionDate: expectedCompletionDate ? new Date(expectedCompletionDate) : null }
          : {}),
      },
    });

    const recipientIds = Array.from(
      new Set([
        existing.managerId,
        ...existing.members.map((m) => m.userId),
        ...existing.tasks.flatMap((t) => t.assignments.map((a) => a.userId)),
      ])
    ).filter((uid) => uid !== req.user!.id);

    for (const uid of recipientIds) {
      await createNotification({
        userId: uid,
        type: NotificationType.PROJECT_UPDATED,
        title: `Project Updated: ${existing.code}`,
        message: `${req.user!.fullName} updated project "${updated.name}" (Status: ${updated.status}).`,
        linkUrl: `/projects/${existing.id}`,
      });
    }

    await recordAuditLog({
      userId: req.user!.id,
      action: 'PROJECT_UPDATED',
      entityType: 'PROJECT',
      entityId: existing.id,
      previousValue: { status: existing.status, priority: existing.priority },
      newValue: req.body,
      ipAddress: req.ip,
    });

    res.json({ project: updated });
  } catch (err) {
    next(err);
  }
});

projectsRouter.post(
  '/:id/review',
  requirePermission('projects:update'),
  validate({
    body: z.object({
      status: z.nativeEnum(ProjectStatus),
      alertMessage: z.string().max(1000).optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      if (!isAdminOrSuperAdmin(req.user!.roles)) {
        throw new AppError(403, 'FORBIDDEN', 'Only Admins can review, alert, or complete projects');
      }
      const id = String(req.params.id);
      const existing = await prisma.project.findUnique({
        where: { id },
        include: { members: true, tasks: { include: { assignments: true } } },
      });
      if (!existing || existing.deletedAt) {
        throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
      }

      const updated = await prisma.project.update({
        where: { id: existing.id },
        data: {
          status: req.body.status,
          ...(req.body.status === ProjectStatus.COMPLETED ? { progressPercent: 100 } : {}),
        },
      });

      const recipientIds = Array.from(
        new Set([
          existing.managerId,
          ...existing.members.map((m) => m.userId),
          ...existing.tasks.flatMap((t) => t.assignments.map((a) => a.userId)),
        ])
      ).filter((uid) => uid !== req.user!.id);

      const title =
        req.body.status === ProjectStatus.COMPLETED
          ? `Project Completed: ${existing.code}`
          : `Project Alert: ${existing.code} (${req.body.status})`;
      const message = req.body.alertMessage?.trim()
        ? `${req.user!.fullName}: ${req.body.alertMessage.trim()}`
        : `Project "${existing.name}" status updated to ${req.body.status} by ${req.user!.fullName}.`;

      for (const uid of recipientIds) {
        await createNotification({
          userId: uid,
          type: NotificationType.PROJECT_UPDATED,
          title,
          message,
          linkUrl: `/projects/${existing.id}`,
        });
      }

      await recordAuditLog({
        userId: req.user!.id,
        action: req.body.status === ProjectStatus.COMPLETED ? 'PROJECT_COMPLETED' : 'PROJECT_ALERT_SENT',
        entityType: 'PROJECT',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: req.body.status, alertMessage: req.body.alertMessage || null },
        ipAddress: req.ip,
      });

      res.json({ project: updated, notifiedCount: recipientIds.length });
    } catch (err) {
      next(err);
    }
  }
);

const addMemberSchema = z.object({
  userId: z.string(),
  roleLabel: z.string().default('Developer'),
});

projectsRouter.post('/:id/members', requirePermission('projects:update'), validate({ body: addMemberSchema }), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    await assertProjectAccess(id, req.user!.id, req.user!.roles);

    const member = await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId: id, userId: req.body.userId } },
      update: { roleLabel: req.body.roleLabel },
      create: { projectId: id, userId: req.body.userId, roleLabel: req.body.roleLabel },
    });

    await createNotification({
      userId: req.body.userId,
      type: NotificationType.PROJECT_UPDATED,
      title: 'Added to Project',
      message: `You were added to project as ${req.body.roleLabel}.`,
      linkUrl: `/projects/${id}`,
    });

    res.status(201).json({ member });
  } catch (err) {
    next(err);
  }
});

projectsRouter.delete('/:id/members/:userId', requirePermission('projects:update'), async (req, res, next) => {
  try {
    if (!isLeadOrAbove(req.user!.roles)) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions');
    }
    const id = String(req.params.id);
    const userId = String(req.params.userId);
    await assertProjectAccess(id, req.user!.id, req.user!.roles);

    await prisma.projectMember.deleteMany({
      where: { projectId: id, userId },
    });

    res.json({ message: 'Member removed' });
  } catch (err) {
    next(err);
  }
});

projectsRouter.delete('/:id', requirePermission('projects:update'), async (req, res, next) => {
  try {
    if (!isAdminOrSuperAdmin(req.user!.roles)) {
      throw new AppError(403, 'FORBIDDEN', 'Only Admins can archive or delete projects');
    }
    const id = String(req.params.id);
    const existing = await prisma.project.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }

    await prisma.project.update({
      where: { id },
      data: { status: ProjectStatus.ARCHIVED, deletedAt: new Date() },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'PROJECT_ARCHIVED',
      entityType: 'PROJECT',
      entityId: id,
      previousValue: { status: existing.status },
      newValue: { status: ProjectStatus.ARCHIVED },
      ipAddress: req.ip,
    });

    res.json({ message: 'Project archived' });
  } catch (err) {
    next(err);
  }
});

// Project Milestones / Sprints
projectsRouter.post(
  '/:id/milestones',
  requirePermission('projects:update'),
  validate({
    body: z.object({
      title: z.string().min(2).max(120),
      description: z.string().max(500).optional().nullable(),
      dueDate: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.id);
      await assertProjectAccess(projectId, req.user!.id, req.user!.roles);

      const milestone = await prisma.projectMilestone.create({
        data: {
          projectId,
          title: req.body.title.trim(),
          description: req.body.description?.trim() || null,
          dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null,
        },
      });
      res.status(201).json({ milestone });
    } catch (err) {
      next(err);
    }
  }
);

projectsRouter.patch(
  '/:id/milestones/:milestoneId',
  requirePermission('projects:update'),
  validate({
    body: z.object({
      status: z.enum(['ACTIVE', 'COMPLETED']).optional(),
      title: z.string().min(2).max(120).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.id);
      await assertProjectAccess(projectId, req.user!.id, req.user!.roles);

      const milestone = await prisma.projectMilestone.update({
        where: { id: String(req.params.milestoneId) },
        data: {
          ...(req.body.status ? { status: req.body.status } : {}),
          ...(req.body.title ? { title: req.body.title.trim() } : {}),
        },
      });
      res.json({ milestone });
    } catch (err) {
      next(err);
    }
  }
);

// Export Project & Tasks Summary CSV
projectsRouter.get('/:id/export', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    await assertProjectAccess(id, req.user!.id, req.user!.roles);

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        tasks: {
          where: { ...notDeleted },
          include: {
            assignments: { include: { user: { select: { fullName: true, employeeId: true } } } },
            _count: { select: { proofSubmissions: true } },
          },
          orderBy: { code: 'asc' },
        },
      },
    });
    if (!project || project.deletedAt) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found');

    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      'ProjectCode',
      'ProjectName',
      'TaskCode',
      'TaskTitle',
      'Status',
      'Priority',
      'Assignees',
      'EstimatedHours',
      'ActualHours',
      'ProofSubmissions',
      'Deadline',
    ].join(',');

    const rows = project.tasks.map((t) =>
      [
        esc(project.code),
        esc(project.name),
        esc(t.code),
        esc(t.title),
        esc(t.status),
        esc(t.priority),
        esc(t.assignments.map((a) => `${a.user.fullName} (${a.user.employeeId})`).join('; ')),
        esc(t.estimatedHours ?? ''),
        esc(t.actualHours ?? ''),
        esc(t._count.proofSubmissions),
        esc(t.deadline ? t.deadline.toISOString().slice(0, 10) : ''),
      ].join(',')
    );

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${project.code}-summary.csv"`);
    res.send([header, ...rows].join('\n'));
  } catch (err) {
    next(err);
  }
});
