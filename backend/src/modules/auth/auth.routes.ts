import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { AccountStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import {
  authenticate,
  getSessionCookieName,
  hashToken,
  signSessionJwt,
} from '../../middleware/auth.js';
import { authRateLimiter } from '../../middleware/rateLimiter.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { sendEmail } from '../../services/email.service.js';

export const authRouter = Router();

const loginSchema = z.object({
  identifier: z.string().min(1).optional(),
  email: z.string().min(1).optional(),
  password: z.string().min(1),
});

authRouter.post('/login', authRateLimiter, validate({ body: loginSchema }), async (req, res, next) => {
  try {
    const rawIdentifier = (req.body.identifier ?? req.body.email ?? '').trim();
    if (!rawIdentifier) {
      throw new AppError(400, 'VALIDATION_ERROR', 'User ID or email is required');
    }
    const { password } = req.body;

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: rawIdentifier.toLowerCase() },
          { employeeId: { equals: rawIdentifier, mode: 'insensitive' } },
        ],
      },
      include: {
        department: true,
        userRoles: {
          include: {
            role: {
              include: { rolePermissions: { include: { permission: true } } },
            },
          },
        },
      },
    });

    if (!user || user.deletedAt !== null || !user.passwordHash) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid user ID/email or password');
    }

    if (user.status !== AccountStatus.ACTIVE) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is not active. Contact an administrator.');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await recordAuditLog({
        userId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        entityId: user.id,
        ipAddress: req.ip,
      });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);
    const sessionId = crypto.randomUUID();
    const jwtToken = signSessionJwt({ userId: user.id, sessionId });
    const tokenHash = hashToken(jwtToken);

    await prisma.$transaction([
      prisma.session.create({
        data: {
          id: sessionId,
          userId: user.id,
          tokenHash,
          userAgent: req.get('user-agent') || null,
          ipAddress: req.ip || null,
          expiresAt,
        },
      }),
      prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      userId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTH',
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.cookie(getSessionCookieName(req), jwtToken, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SECURE ? 'none' : 'lax',
      expires: expiresAt,
      path: '/',
    });

    const roles = user.userRoles.map((ur) => ur.role.name);
    const permissions = Array.from(
      new Set(user.userRoles.flatMap((ur) => ur.role.rolePermissions.map((rp) => rp.permission.key)))
    );

    res.json({
      user: {
        id: user.id,
        employeeId: user.employeeId,
        fullName: user.fullName,
        email: user.email,
        designation: user.designation,
        department: user.department,
        status: user.status,
        emailNotify: user.emailNotify,
        roles,
        permissions,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', authenticate, async (req, res, next) => {
  try {
    await prisma.session.update({
      where: { id: req.user!.sessionId },
      data: { revokedAt: new Date() },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'LOGOUT',
      entityType: 'AUTH',
      entityId: req.user!.id,
      ipAddress: req.ip,
    });

    res.clearCookie(getSessionCookieName(req), {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SECURE ? 'none' : 'lax',
      path: '/',
    });
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        email: true,
        designation: true,
        avatarUrl: true,
        status: true,
        emailNotify: true,
        lastLoginAt: true,
        createdAt: true,
        department: { select: { id: true, name: true, code: true } },
      },
    });

    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    res.json({
      user: {
        ...user,
        roles: req.user!.roles,
        permissions: req.user!.permissions,
      },
    });
  } catch (err) {
    next(err);
  }
});

const updateMeSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  designation: z.string().max(100).optional(),
  emailNotify: z.boolean().optional(),
  currentPassword: z.string().min(1).optional(),
  newPassword: z.string().min(10).optional(),
});

authRouter.patch('/me', authenticate, validate({ body: updateMeSchema }), async (req, res, next) => {
  try {
    const { fullName, designation, emailNotify, currentPassword, newPassword } = req.body;
    const updateData: Record<string, unknown> = {};

    if (fullName !== undefined) updateData.fullName = fullName;
    if (designation !== undefined) updateData.designation = designation;
    if (emailNotify !== undefined) updateData.emailNotify = emailNotify;

    if (newPassword) {
      if (!currentPassword) {
        throw new AppError(400, 'CURRENT_PASSWORD_REQUIRED', 'Current password is required to set a new password');
      }
      const existing = await prisma.user.findUnique({ where: { id: req.user!.id } });
      if (!existing?.passwordHash || !(await bcrypt.compare(currentPassword, existing.passwordHash))) {
        throw new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect');
      }
      updateData.passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
    }

    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: updateData,
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        email: true,
        designation: true,
        emailNotify: true,
        status: true,
      },
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

const acceptInviteSchema = z.object({
  token: z.string().min(16),
  password: z.string().min(10, 'Password must be at least 10 characters'),
});

authRouter.post(
  '/accept-invitation',
  authRateLimiter,
  validate({ body: acceptInviteSchema }),
  async (req, res, next) => {
    try {
      const tokenHash = hashToken(req.body.token);
      const invite = await prisma.invitation.findUnique({ where: { tokenHash } });

      if (!invite || invite.revokedAt || invite.acceptedAt || invite.expiresAt <= new Date()) {
        throw new AppError(400, 'INVALID_INVITATION', 'Invitation token is invalid or expired');
      }

      const role = await prisma.role.findUnique({ where: { name: invite.roleName } });
      if (!role) {
        throw new AppError(500, 'ROLE_MISSING', 'Configured role does not exist');
      }

      const passwordHash = await bcrypt.hash(req.body.password, env.BCRYPT_ROUNDS);

      const user = await prisma.$transaction(async (tx) => {
        let targetUser = await tx.user.findUnique({ where: { email: invite.email } });
        if (targetUser) {
          targetUser = await tx.user.update({
            where: { id: targetUser.id },
            data: {
              passwordHash,
              status: AccountStatus.ACTIVE,
            },
          });
        } else {
          targetUser = await tx.user.create({
            data: {
              email: invite.email,
              employeeId: invite.employeeId,
              fullName: invite.fullName,
              designation: invite.designation,
              departmentId: invite.departmentId,
              passwordHash,
              status: AccountStatus.ACTIVE,
            },
          });
          await tx.userRole.create({
            data: { userId: targetUser.id, roleId: role.id },
          });
        }

        await tx.invitation.update({
          where: { id: invite.id },
          data: {
            acceptedAt: new Date(),
            acceptedUserId: targetUser.id,
          },
        });

        return targetUser;
      });

      await recordAuditLog({
        userId: user.id,
        action: 'INVITATION_ACCEPTED',
        entityType: 'USER',
        entityId: user.id,
        newValue: { email: user.email, role: invite.roleName },
        ipAddress: req.ip,
      });

      res.json({ message: 'Account activated successfully. You may now sign in.' });
    } catch (err) {
      next(err);
    }
  }
);

const forgotSchema = z.object({ email: z.string().email() });

authRouter.post('/forgot-password', authRateLimiter, validate({ body: forgotSchema }), async (req, res, next) => {
  try {
    const email = req.body.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email } });

    if (user && user.deletedAt === null && user.status === AccountStatus.ACTIVE) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      });

      const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;
      await sendEmail({
        to: user.email,
        subject: 'DevTrack Password Reset',
        html: `<p>Hello ${user.fullName},</p><p>Use the link below to reset your password (valid for 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        text: `Reset your DevTrack password: ${resetUrl}`,
      });

      await recordAuditLog({
        userId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'AUTH',
        entityId: user.id,
        ipAddress: req.ip,
      });
    }

    // Always return 200 to prevent account enumeration
    res.json({ message: 'If an active account exists for that email, a reset link has been sent.' });
  } catch (err) {
    next(err);
  }
});

const resetSchema = z.object({
  token: z.string().min(16),
  password: z.string().min(10, 'Password must be at least 10 characters'),
});

authRouter.post('/reset-password', authRateLimiter, validate({ body: resetSchema }), async (req, res, next) => {
  try {
    const tokenHash = hashToken(req.body.token);
    const resetRecord = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= new Date()) {
      throw new AppError(400, 'INVALID_RESET_TOKEN', 'Password reset token is invalid or expired');
    }

    const passwordHash = await bcrypt.hash(req.body.password, env.BCRYPT_ROUNDS);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash },
      }),
      prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
      prisma.session.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      userId: resetRecord.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'AUTH',
      entityId: resetRecord.userId,
      ipAddress: req.ip,
    });

    res.json({ message: 'Password has been reset successfully. Please sign in.' });
  } catch (err) {
    next(err);
  }
});
