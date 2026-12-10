import type { NextFunction, Request, Response } from 'express';
import { RoleName } from '@prisma/client';
import { AppError } from './errorHandler.js';

export function requireRole(...allowedRoles: RoleName[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    }

    const hasRole = req.user.roles.some((r) => allowedRoles.includes(r));
    if (!hasRole) {
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient role permissions'));
    }

    next();
  };
}

export function requirePermission(...requiredPermissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    }

    if (req.user.roles.includes(RoleName.SUPER_ADMIN)) {
      return next();
    }

    const hasAll = requiredPermissions.every((p) => req.user!.permissions.includes(p));
    if (!hasAll) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission for this action'));
    }

    next();
  };
}

export function isAdminOrSuperAdmin(roles: RoleName[]): boolean {
  return roles.includes(RoleName.SUPER_ADMIN) || roles.includes(RoleName.ADMIN);
}

export function isLeadOrAbove(roles: RoleName[]): boolean {
  return (
    roles.includes(RoleName.SUPER_ADMIN) ||
    roles.includes(RoleName.ADMIN) ||
    roles.includes(RoleName.TEAM_LEAD)
  );
}
