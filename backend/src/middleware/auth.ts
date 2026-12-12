import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AccountStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from './errorHandler.js';

export const SESSION_COOKIE_NAME = 'devtrack_session';
export const ADMIN_SESSION_COOKIE_NAME = 'devtrack_admin_session';

export function getSessionCookieName(req: Request): string {
  return req.get('x-devtrack-client') === 'admin-panel'
    ? ADMIN_SESSION_COOKIE_NAME
    : SESSION_COOKIE_NAME;
}

export interface AuthenticatedUser {
  id: string;
  employeeId: string;
  email: string;
  fullName: string;
  designation: string | null;
  departmentId: string | null;
  roles: string[];
  permissions: string[];
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      rawBody?: Buffer;
    }
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signSessionJwt(payload: { userId: string; sessionId: string }): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: `${env.SESSION_TTL_HOURS}h`,
    issuer: 'devtrack',
  });
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[getSessionCookieName(req)] as string | undefined;
    if (!token) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
    }

    let decoded: { userId: string; sessionId: string };
    try {
      decoded = jwt.verify(token, env.JWT_SECRET, { issuer: 'devtrack' }) as {
        userId: string;
        sessionId: string;
      };
    } catch {
      throw new AppError(401, 'INVALID_SESSION', 'Session is invalid or expired');
    }

    const tokenHash = hashToken(token);
    const session = await prisma.session.findUnique({
      where: { id: decoded.sessionId },
      include: {
        user: {
          include: {
            userRoles: {
              include: {
                role: {
                  include: {
                    rolePermissions: {
                      include: { permission: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.tokenHash !== tokenHash ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      throw new AppError(401, 'SESSION_EXPIRED', 'Session has been revoked or expired');
    }

    const user = session.user;
    if (!user || user.deletedAt !== null || user.status !== AccountStatus.ACTIVE) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account is inactive or suspended');
    }

    const roles = user.userRoles.map((ur) => ur.role.name);
    const permSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permSet.add(rp.permission.key);
      }
    }

    req.user = {
      id: user.id,
      employeeId: user.employeeId,
      email: user.email,
      fullName: user.fullName,
      designation: user.designation,
      departmentId: user.departmentId,
      roles,
      permissions: Array.from(permSet),
      sessionId: session.id,
    };

    next();
  } catch (err) {
    next(err);
  }
}
