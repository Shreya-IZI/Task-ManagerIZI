import { Router } from 'express';
import { AccountStatus, NotificationType } from '@prisma/client';
import { z } from 'zod';
import { prisma, notDeleted } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { isAdminOrSuperAdmin, isLeadOrAbove } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { createNotification } from '../../services/notification.service.js';

export const announcementsRouter = Router();

announcementsRouter.use(authenticate);

announcementsRouter.get('/', async (req, res, next) => {
  try {
    const leadOrAbove = isLeadOrAbove(req.user!.roles);
    const deptId = req.user!.departmentId;

    const announcements = await prisma.announcement.findMany({
      where: leadOrAbove
        ? {}
        : {
            OR: [
              { departmentId: null },
              { departmentId: { isSet: false } },
              ...(deptId ? [{ departmentId: deptId }] : []),
            ],
          },
      include: {
        department: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, fullName: true, employeeId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    res.json({ announcements });
  } catch (err) {
    next(err);
  }
});

const createAnnouncementSchema = z.object({
  title: z.string().min(2).max(160),
  message: z.string().min(2).max(2000),
  priority: z.enum(['NORMAL', 'IMPORTANT', 'URGENT']).default('NORMAL'),
  departmentId: z.string().optional().nullable(),
});

announcementsRouter.post(
  '/',
  validate({ body: createAnnouncementSchema }),
  async (req, res, next) => {
    try {
      if (!isAdminOrSuperAdmin(req.user!.roles)) {
        throw new AppError(403, 'FORBIDDEN', 'Only Admins can post announcements');
      }

      const departmentId = req.body.departmentId || null;
      const announcement = await prisma.announcement.create({
        data: {
          title: req.body.title.trim(),
          message: req.body.message.trim(),
          priority: req.body.priority,
          departmentId,
          createdById: req.user!.id,
        },
        include: {
          department: { select: { id: true, name: true, code: true } },
          createdBy: { select: { id: true, fullName: true, employeeId: true } },
        },
      });

      const targetUsers = await prisma.user.findMany({
        where: {
          ...notDeleted,
          status: AccountStatus.ACTIVE,
          ...(departmentId ? { departmentId } : {}),
        },
        select: { id: true },
      });

      for (const u of targetUsers) {
        if (u.id === req.user!.id) continue;
        await createNotification({
          userId: u.id,
          type: NotificationType.PROJECT_UPDATED,
          title: `[${req.body.priority}] ${announcement.title}`,
          message: announcement.message.slice(0, 180),
          linkUrl: '/dashboard',
        });
      }

      await recordAuditLog({
        userId: req.user!.id,
        action: 'ANNOUNCEMENT_POSTED',
        entityType: 'ANNOUNCEMENT',
        entityId: announcement.id,
        newValue: { title: announcement.title, priority: announcement.priority, departmentId },
        ipAddress: req.ip,
      });

      res.status(201).json({ announcement, notifiedCount: targetUsers.length });
    } catch (err) {
      next(err);
    }
  }
);

announcementsRouter.delete('/:id', async (req, res, next) => {
  try {
    if (!isAdminOrSuperAdmin(req.user!.roles)) {
      throw new AppError(403, 'FORBIDDEN', 'Only Admins can delete announcements');
    }
    await prisma.announcement.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Announcement deleted' });
  } catch (err) {
    next(err);
  }
});
