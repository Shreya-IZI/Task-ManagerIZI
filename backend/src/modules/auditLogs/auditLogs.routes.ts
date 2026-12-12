import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { recordAuditLog } from '../../services/audit.service.js';

export const auditLogsRouter = Router();

auditLogsRouter.use(authenticate);

auditLogsRouter.get('/audit-logs', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const entityType = typeof req.query.entityType === 'string' && req.query.entityType ? req.query.entityType : undefined;
    const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
    const userId = typeof req.query.userId === 'string' && req.query.userId ? req.query.userId : undefined;
    const from = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : undefined;
    const to = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : undefined;
    if (to) to.setUTCHours(23, 59, 59, 999);

    const logs = await prisma.activityLog.findMany({
      where: {
        ...(entityType ? { entityType } : {}),
        ...(action ? { action: { contains: action, mode: 'insensitive' } } : {}),
        ...(userId ? { userId } : {}),
        ...(from || to
          ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
          : {}),
      },
      include: {
        user: { select: { id: true, fullName: true, employeeId: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });

    if (req.query.format === 'csv') {
      const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = ['Timestamp', 'User', 'EmployeeID', 'Action', 'EntityType', 'EntityID', 'IP'].join(',');
      const rows = logs.map((l) =>
        [
          escape(l.createdAt.toISOString()),
          escape(l.user?.fullName || 'System'),
          escape(l.user?.employeeId || ''),
          escape(l.action),
          escape(l.entityType),
          escape(l.entityId),
          escape(l.ipAddress || ''),
        ].join(',')
      );
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="devtrack-audit-logs.csv"');
      res.send([header, ...rows].join('\n'));
      return;
    }

    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

auditLogsRouter.get('/system-settings', requirePermission('settings:manage'), async (_req, res, next) => {
  try {
    const settings = await prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

auditLogsRouter.put(
  '/system-settings/:key',
  requirePermission('settings:manage'),
  validate({ body: z.object({ value: z.record(z.unknown()) }) }),
  async (req, res, next) => {
    try {
      const key = String(req.params.key);
      const setting = await prisma.systemSetting.upsert({
        where: { key },
        update: { value: req.body.value },
        create: { key, value: req.body.value },
      });

      await recordAuditLog({
        userId: req.user!.id,
        action: 'SYSTEM_SETTING_UPDATED',
        entityType: 'SYSTEM_SETTING',
        entityId: key,
        newValue: req.body.value,
        ipAddress: req.ip,
      });

      res.json({ setting });
    } catch (err) {
      next(err);
    }
  }
);
