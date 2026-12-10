import { describe, expect, it, vi } from 'vitest';
import { RoleName } from '@prisma/client';
import {
  isAdminOrSuperAdmin,
  isLeadOrAbove,
  requirePermission,
  requireRole,
} from '../../src/middleware/rbac.js';

function mockReq(roles: RoleName[], permissions: string[] = []) {
  return {
    user: {
      id: 'u1',
      employeeId: 'EMP-1',
      email: 'dev@devtrack.internal',
      fullName: 'Test User',
      designation: 'Developer',
      departmentId: null,
      roles,
      permissions,
      sessionId: 's1',
    },
  } as any;
}

describe('RBAC Middleware', () => {
  it('identifies admin and lead roles accurately', () => {
    expect(isAdminOrSuperAdmin([RoleName.SUPER_ADMIN])).toBe(true);
    expect(isAdminOrSuperAdmin([RoleName.ADMIN])).toBe(true);
    expect(isAdminOrSuperAdmin([RoleName.TEAM_LEAD])).toBe(false);
    expect(isLeadOrAbove([RoleName.TEAM_LEAD])).toBe(true);
    expect(isLeadOrAbove([RoleName.DEVELOPER])).toBe(false);
  });

  it('blocks developer from admin-only routes', () => {
    const next = vi.fn();
    requireRole(RoleName.ADMIN, RoleName.SUPER_ADMIN)(mockReq([RoleName.DEVELOPER]), {} as any, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it('allows super admin regardless of explicit permission list', () => {
    const next = vi.fn();
    requirePermission('audit:read')(mockReq([RoleName.SUPER_ADMIN], []), {} as any, next);
    expect(next).toHaveBeenCalledWith();
  });

  it('blocks user missing required permission', () => {
    const next = vi.fn();
    requirePermission('proofs:review')(mockReq([RoleName.DEVELOPER], ['proofs:submit']), {} as any, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
});
