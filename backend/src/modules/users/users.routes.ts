import crypto from 'crypto';
import { Router } from 'express';
import { AccountStatus, NotificationType, RoleName } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { authenticate, hashToken } from '../../middleware/auth.js';
import { isAdminOrSuperAdmin, requirePermission } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { sendEmail } from '../../services/email.service.js';

export const usersRouter = Router();

usersRouter.use(authenticate);

usersRouter.get('/meta/departments', async (_req, res, next) => {
  try {
    const departments = await prisma.department.findMany({ orderBy: { name: 'asc' } });
    res.json({ departments });
  } catch (err) {
    next(err);
  }
});

const createDeptSchema = z.object({
  name: z.string().min(2).max(80),
  code: z.string().min(2).max(16).toUpperCase(),
  description: z.string().max(300).optional(),
});

usersRouter.post(
  '/meta/departments',
  requirePermission('users:create'),
  validate({ body: createDeptSchema }),
  async (req, res, next) => {
    try {
      const dept = await prisma.department.create({ data: req.body });
      await recordAuditLog({
        userId: req.user!.id,
        action: 'DEPARTMENT_CREATED',
        entityType: 'DEPARTMENT',
        entityId: dept.id,
        newValue: dept,
        ipAddress: req.ip,
      });
      res.status(201).json({ department: dept });
    } catch (err) {
      next(err);
    }
  }
);

usersRouter.get('/meta/roles', requirePermission('users:read'), async (_req, res, next) => {
  try {
    const roles = await prisma.role.findMany({
      include: { rolePermissions: { include: { permission: true } } },
      orderBy: { name: 'asc' },
    });
    res.json({ roles });
  } catch (err) {
    next(err);
  }
});

usersRouter.get('/', requirePermission('users:read'), async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const role = typeof req.query.role === 'string' ? req.query.role : undefined;
    const departmentId = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;

    const users = await prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(status ? { status: status as AccountStatus } : {}),
        ...(departmentId ? { departmentId } : {}),
        ...(role ? { userRoles: { some: { role: { name: role as RoleName } } } } : {}),
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { employeeId: { contains: search, mode: 'insensitive' } },
                { designation: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        email: true,
        designation: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        department: { select: { id: true, name: true, code: true } },
        userRoles: { include: { role: { select: { id: true, name: true, displayName: true } } } },
        projectMemberships: { select: { projectId: true, project: { select: { id: true, code: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const formatted = users.map((u) => ({
      ...u,
      roles: u.userRoles.map((ur) => ur.role),
      projects: u.projectMemberships.map((pm) => pm.project),
    }));

    res.json({ users: formatted });
  } catch (err) {
    next(err);
  }
});

const createUserInviteSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  employeeId: z.string().min(2).max(32),
  designation: z.string().max(100).optional(),
  departmentId: z.string().optional().nullable(),
  roleName: z.nativeEnum(RoleName).default(RoleName.DEVELOPER),
  projectIds: z.array(z.string()).optional(),
});

usersRouter.post('/', requirePermission('users:create'), validate({ body: createUserInviteSchema }), async (req, res, next) => {
  try {
    const { fullName, employeeId, designation, departmentId, roleName, projectIds } = req.body;
    const email = req.body.email.toLowerCase().trim();

    // Only SUPER_ADMIN can create ADMIN or SUPER_ADMIN accounts
    if (
      (roleName === RoleName.SUPER_ADMIN || roleName === RoleName.ADMIN) &&
      !req.user!.roles.includes(RoleName.SUPER_ADMIN)
    ) {
      throw new AppError(403, 'FORBIDDEN_ROLE_ASSIGNMENT', 'Only Super Admin can invite Admin or Super Admin users');
    }

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { employeeId }] },
    });
    if (existing) {
      throw new AppError(409, 'USER_EXISTS', 'A user with this email or employee ID already exists');
    }

    const role = await prisma.role.findUnique({ where: { name: roleName } });
    if (!role) {
      throw new AppError(400, 'INVALID_ROLE', 'Requested role does not exist');
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000); // 72h

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          employeeId,
          fullName,
          designation: designation || null,
          departmentId: departmentId || null,
          status: AccountStatus.PENDING_INVITE,
        },
      });

      await tx.userRole.create({
        data: { userId: user.id, roleId: role.id },
      });

      if (projectIds && projectIds.length > 0) {
        await tx.projectMember.createMany({
          data: projectIds.map((projectId: string) => ({ projectId, userId: user.id })),
          skipDuplicates: true,
        });
      }

      const invitation = await tx.invitation.create({
        data: {
          email,
          employeeId,
          fullName,
          designation: designation || null,
          departmentId: departmentId || null,
          roleName,
          tokenHash,
          invitedById: req.user!.id,
          expiresAt,
        },
      });

      return { user, invitation };
    });

    const inviteUrl = `${env.FRONTEND_URL}/accept-invitation?token=${rawToken}`;
    await sendEmail({
      to: email,
      subject: 'You are invited to DevTrack',
      html: `<p>Hello ${fullName},</p><p>You have been invited to join <strong>DevTrack</strong> as <strong>${role.displayName}</strong>.</p><p>Set your password and activate your account here:</p><p><a href="${inviteUrl}">${inviteUrl}</a></p>`,
      text: `You are invited to DevTrack. Activate your account: ${inviteUrl}`,
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'USER_INVITED',
      entityType: 'USER',
      entityId: result.user.id,
      newValue: { email, employeeId, roleName },
      ipAddress: req.ip,
    });

    res.status(201).json({
      user: {
        id: result.user.id,
        employeeId: result.user.employeeId,
        fullName: result.user.fullName,
        email: result.user.email,
        status: result.user.status,
        roleName,
      },
      invitationLink: env.NODE_ENV !== 'production' ? inviteUrl : undefined,
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.get('/:id', requirePermission('users:read'), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        email: true,
        designation: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        department: true,
        userRoles: { include: { role: true } },
        projectMemberships: { include: { project: { select: { id: true, code: true, name: true, status: true } } } },
        activityLogs: { take: 25, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

const updateUserSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  employeeId: z.string().min(2).max(32).optional(),
  designation: z.string().max(100).nullable().optional(),
  departmentId: z.string().nullable().optional(),
  roleName: z.nativeEnum(RoleName).optional(),
  projectIds: z.array(z.string()).optional(),
});

usersRouter.patch('/:id', requirePermission('users:update'), validate({ body: updateUserSchema }), async (req, res, next) => {
  try {
    const existing = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      include: { userRoles: { include: { role: true } } },
    });
    if (!existing || existing.deletedAt) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const { roleName, projectIds, ...fields } = req.body;

    if (
      roleName &&
      (roleName === RoleName.SUPER_ADMIN || roleName === RoleName.ADMIN) &&
      !req.user!.roles.includes(RoleName.SUPER_ADMIN)
    ) {
      throw new AppError(403, 'FORBIDDEN_ROLE_ASSIGNMENT', 'Only Super Admin can assign Admin or Super Admin roles');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: existing.id },
        data: fields,
        select: {
          id: true,
          employeeId: true,
          fullName: true,
          email: true,
          designation: true,
          departmentId: true,
          status: true,
        },
      });

      if (roleName) {
        const role = await tx.role.findUnique({ where: { name: roleName } });
        if (!role) throw new AppError(400, 'INVALID_ROLE', 'Role not found');
        await tx.userRole.deleteMany({ where: { userId: existing.id } });
        await tx.userRole.create({ data: { userId: existing.id, roleId: role.id } });
      }

      if (projectIds) {
        await tx.projectMember.deleteMany({ where: { userId: existing.id } });
        if (projectIds.length > 0) {
          await tx.projectMember.createMany({
            data: projectIds.map((projectId: string) => ({ projectId, userId: existing.id })),
            skipDuplicates: true,
          });
        }
      }

      return user;
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: existing.id,
      previousValue: {
        fullName: existing.fullName,
        designation: existing.designation,
        roles: existing.userRoles.map((r) => r.role.name),
      },
      newValue: req.body,
      ipAddress: req.ip,
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

const statusSchema = z.object({
  status: z.nativeEnum(AccountStatus),
});

usersRouter.patch('/:id/status', requirePermission('users:update'), validate({ body: statusSchema }), async (req, res, next) => {
  try {
    if (req.params.id === req.user!.id && req.body.status !== AccountStatus.ACTIVE) {
      throw new AppError(400, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own active account');
    }

    const existing = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      include: { userRoles: { include: { role: true } } },
    });
    if (!existing) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');

    const targetIsAdmin = existing.userRoles.some(
      (ur) => ur.role.name === RoleName.SUPER_ADMIN || ur.role.name === RoleName.ADMIN
    );
    if (targetIsAdmin && !req.user!.roles.includes(RoleName.SUPER_ADMIN)) {
      throw new AppError(403, 'FORBIDDEN', 'Only Super Admin can change status of Admin accounts');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: existing.id },
        data: { status: req.body.status },
        select: { id: true, email: true, fullName: true, status: true },
      });

      if (req.body.status !== AccountStatus.ACTIVE) {
        await tx.session.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return u;
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'USER_STATUS_CHANGED',
      entityType: 'USER',
      entityId: existing.id,
      previousValue: { status: existing.status },
      newValue: { status: req.body.status },
      ipAddress: req.ip,
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

usersRouter.post('/:id/resend-invitation', requirePermission('users:create'), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      include: { userRoles: { include: { role: true } } },
    });
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const roleName = user.userRoles[0]?.role.name ?? RoleName.DEVELOPER;

    await prisma.invitation.create({
      data: {
        email: user.email,
        employeeId: user.employeeId,
        fullName: user.fullName,
        designation: user.designation,
        departmentId: user.departmentId,
        roleName,
        tokenHash,
        invitedById: req.user!.id,
        expiresAt,
      },
    });

    const inviteUrl = `${env.FRONTEND_URL}/accept-invitation?token=${rawToken}`;
    await sendEmail({
      to: user.email,
      subject: 'DevTrack Invitation Reminder',
      html: `<p>Hello ${user.fullName},</p><p>Here is your new invitation link for DevTrack:</p><p><a href="${inviteUrl}">${inviteUrl}</a></p>`,
    });

    res.json({
      message: 'Invitation resent',
      invitationLink: env.NODE_ENV !== 'production' ? inviteUrl : undefined,
    });
  } catch (err) {
    next(err);
  }
});
