import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { isLeadOrAbove } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { recordAuditLog } from '../../services/audit.service.js';

export const workUpdatesRouter = Router();

workUpdatesRouter.use(authenticate);

workUpdatesRouter.get('/', async (req, res, next) => {
  try {
    const leadOrAbove = isLeadOrAbove(req.user!.roles);
    const userId =
      leadOrAbove && typeof req.query.userId === 'string' ? req.query.userId : leadOrAbove ? undefined : req.user!.id;
    const from = typeof req.query.from === 'string' ? new Date(req.query.from) : undefined;
    const to = typeof req.query.to === 'string' ? new Date(req.query.to) : undefined;

    const updates = await prisma.workUpdate.findMany({
      where: {
        ...(userId ? { userId } : {}),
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
        user: { select: { id: true, fullName: true, employeeId: true, designation: true } },
      },
      orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    res.json({ updates });
  } catch (err) {
    next(err);
  }
});

const createWorkUpdateSchema = z.object({
  workDate: z.string(),
  taskIds: z.array(z.string()).default([]),
  workCompleted: z.string().min(5),
  changesImplemented: z.string().min(5),
  proofLinks: z.array(z.string()).default([]),
  problemsEncountered: z.string().optional().nullable(),
  blockers: z.string().optional().nullable(),
  nextDayPlan: z.string().min(5),
  hoursLogged: z.number().min(0).max(24).optional().nullable(),
});

workUpdatesRouter.post('/', validate({ body: createWorkUpdateSchema }), async (req, res, next) => {
  try {
    const update = await prisma.workUpdate.create({
      data: {
        userId: req.user!.id,
        workDate: new Date(req.body.workDate),
        taskIds: req.body.taskIds,
        workCompleted: req.body.workCompleted,
        changesImplemented: req.body.changesImplemented,
        proofLinks: req.body.proofLinks,
        problemsEncountered: req.body.problemsEncountered || null,
        blockers: req.body.blockers || null,
        nextDayPlan: req.body.nextDayPlan,
        hoursLogged: req.body.hoursLogged ?? null,
      },
      include: {
        user: { select: { id: true, fullName: true, employeeId: true } },
      },
    });

    await recordAuditLog({
      userId: req.user!.id,
      action: 'WORK_UPDATE_SUBMITTED',
      entityType: 'WORK_UPDATE',
      entityId: update.id,
      newValue: { workDate: req.body.workDate, taskIds: req.body.taskIds },
      ipAddress: req.ip,
    });

    res.status(201).json({ update });
  } catch (err) {
    next(err);
  }
});
