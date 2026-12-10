import { Router } from 'express';
import { NotificationType, Priority, ProjectStatus, TaskStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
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
      deletedAt: null,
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
        deletedAt: null,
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
        _count: { select: { tasks: { where: { deletedAt: null } } } },
        tasks: {
          where: { deletedAt: null },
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
  code: z.string().min(2).max(12).toUpperCase().regex(/^[A-Z0-9_-]+$/),
  name: z.string().min(2).max(120),
  description: z.string().min(5),
  category: z.string().min(2).max(80),
  documentation: z.string().optional(),
  repositoryUrl: z.string().url().optional().or(z.literal('')),
  repositoryFullName: z.string().optional(),
  managerId: z.string(),
  startDate: z.string(),
  expectedCompletionDate: z.string().optional().nullable(),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  status: z.nativeEnum(ProjectStatus).default(ProjectStatus.PLANNING),
  memberIds: z.array(z.string()).optional(),
});

projectsRouter.post('/', requirePermission('projects:create'), validate({ body: createProjectSchema }), async (req, res, next) => {
  try {
    const { memberIds, startDate, expectedCompletionDate, repositoryUrl, ...data } = req.body;

    const existingCode = await prisma.project.findUnique({ where: { code: data.code } });
    if (existingCode) {
      throw new AppError(409, 'PROJECT_CODE_EXISTS', `Project code ${data.code} already exists`);
    }

    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          ...data,
          repositoryUrl: repositoryUrl || null,
          startDate: new Date(startDate),
          expectedCompletionDate: expectedCompletionDate ? new Date(expectedCompletionDate) : null,
        },
      });

      const uniqueMembers = Array.from(new Set([data.managerId, ...(memberIds || [])]));
      await tx.projectMember.createMany({
        data: uniqueMembers.map((userId) => ({
          projectId: created.id,
          userId,
          roleLabel: userId === data.managerId ? 'Project Lead' : 'Developer',
        })),
        skipDuplicates: true,
      });

      return created;
    });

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
          where: { deletedAt: null },
          include: {
            assignments: { include: { user: { select: { id: true, fullName: true, employeeId: true } } } },
          },
          orderBy: { updatedAt: 'desc' },
        },
        gitActivities: { take: 20, orderBy: { eventTimestamp: 'desc' } },
        attachments: true,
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
});

projectsRouter.patch('/:id', requirePermission('projects:update'), validate({ body: updateProjectSchema }), async (req, res, next) => {
  try {
    const id = String(req.params.id);
    await assertProjectAccess(id, req.user!.id, req.user!.roles);

    const existing = await prisma.project.findUnique({ where: { id } });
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
