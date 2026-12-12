import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { isLeadOrAbove } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { recordAuditLog } from '../../services/audit.service.js';

export const workUpdatesRouter = Router();

workUpdatesRouter.use(authenticate);

workUpdatesRouter.get('/', async (req, res, next) => {
  try {
    const leadOrAbove = isLeadOrAbove(req.user!.roles);
    const userId =
      leadOrAbove && typeof req.query.userId === 'string' && req.query.userId
        ? req.query.userId
        : leadOrAbove
          ? undefined
          : req.user!.id;
    const type = typeof req.query.type === 'string' && req.query.type ? req.query.type : undefined;
    const projectId =
      typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    const departmentId =
      leadOrAbove && typeof req.query.departmentId === 'string' && req.query.departmentId
        ? req.query.departmentId
        : undefined;
    const from = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : undefined;
    const to = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : undefined;

    if (to) {
      to.setUTCHours(23, 59, 59, 999);
    }

    let allowedUserIds: string[] | undefined;
    if (departmentId) {
      const deptUsers = await prisma.user.findMany({
        where: { departmentId },
        select: { id: true },
      });
      allowedUserIds = deptUsers.map((u) => u.id);
    }

    const effectiveUserFilter =
      userId && allowedUserIds
        ? allowedUserIds.includes(userId)
          ? { userId }
          : { userId: '__none__' }
        : userId
          ? { userId }
          : allowedUserIds
            ? { userId: { in: allowedUserIds } }
            : {};

    const typeFilter = type === 'SOD' ? { updateType: 'SOD' } : {};

    const rawUpdates = await prisma.workUpdate.findMany({
      where: {
        ...effectiveUserFilter,
        ...typeFilter,
        ...(projectId ? { projectId } : {}),
        ...(from || to
          ? {
              workDate: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            employeeId: true,
            designation: true,
            department: { select: { id: true, name: true, code: true } },
          },
        },
        project: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    const updates =
      type === 'EOD'
        ? rawUpdates.filter((u) => (u.updateType || 'EOD') === 'EOD')
        : rawUpdates;

    res.json({ updates });
  } catch (err) {
    next(err);
  }
});

const createWorkUpdateSchema = z.object({
  workDate: z.string(),
  updateType: z.enum(['SOD', 'EOD']).default('EOD'),
  projectId: z.string().optional().nullable(),
  taskIds: z.array(z.string()).default([]),
  sodPlan: z.string().optional().nullable(),
  workCompleted: z.string().optional().nullable(),
  changesImplemented: z.string().optional().nullable(),
  proofLinks: z.array(z.string()).default([]),
  problemsEncountered: z.string().optional().nullable(),
  blockers: z.string().optional().nullable(),
  nextDayPlan: z.string().optional().nullable(),
  hoursLogged: z.number().min(0).max(24).optional().nullable(),
});

workUpdatesRouter.post('/', validate({ body: createWorkUpdateSchema }), async (req, res, next) => {
  try {
    const isSod = req.body.updateType === 'SOD';

    if (isSod && !(req.body.sodPlan || '').trim()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please enter your Start of Day (SOD) plan');
    }
    if (!isSod && !(req.body.workCompleted || '').trim()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please enter the work completed for your EOD');
    }

    const dayStart = new Date(req.body.workDate);
    dayStart.setUTCHours(0, 0, 0, 0);
    const dayEnd = new Date(req.body.workDate);
    dayEnd.setUTCHours(23, 59, 59, 999);

    if (isSod) {
      const existingSod = await prisma.workUpdate.findFirst({
        where: {
          userId: req.user!.id,
          updateType: 'SOD',
          workDate: { gte: dayStart, lte: dayEnd },
        },
      });
      if (existingSod) {
        throw new AppError(409, 'SOD_ALREADY_SUBMITTED', 'You have already submitted your SOD for this date');
      }
    } else {
      const existingSod = await prisma.workUpdate.findFirst({
        where: {
          userId: req.user!.id,
          updateType: 'SOD',
          workDate: { gte: dayStart, lte: dayEnd },
        },
      });
      if (!existingSod) {
        throw new AppError(
          400,
          'SOD_REQUIRED',
          'Please submit your Start of Day (SOD) before submitting End of Day (EOD)'
        );
      }
    }

    const now = new Date();
    const update = await prisma.workUpdate.create({
      data: {
        userId: req.user!.id,
        projectId: req.body.projectId || null,
        updateType: req.body.updateType,
        workDate: new Date(req.body.workDate),
        taskIds: req.body.taskIds,
        sodPlan: req.body.sodPlan || null,
        workCompleted: req.body.workCompleted || null,
        changesImplemented: req.body.changesImplemented || null,
        proofLinks: req.body.proofLinks,
        problemsEncountered: req.body.problemsEncountered || null,
        blockers: req.body.blockers || null,
        nextDayPlan: req.body.nextDayPlan || null,
        hoursLogged: req.body.hoursLogged ?? null,
        checkInAt: isSod ? now : null,
        checkOutAt: isSod ? null : now,
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            employeeId: true,
            department: { select: { id: true, name: true, code: true } },
          },
        },
        project: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: isSod ? 'SOD_SUBMITTED' : 'EOD_SUBMITTED',
      entityType: 'WORK_UPDATE',
      entityId: update.id,
      newValue: {
        updateType: req.body.updateType,
        workDate: req.body.workDate,
        projectId: req.body.projectId || null,
        taskIds: req.body.taskIds,
      },
      ipAddress: req.ip,
    });

    res.status(201).json({ update });
  } catch (err) {
    next(err);
  }
});
