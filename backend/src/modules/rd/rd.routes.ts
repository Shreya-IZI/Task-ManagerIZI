import { Router } from 'express';
import { AccountStatus, TaskStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma, notDeleted } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { isAdminOrSuperAdmin } from '../../middleware/rbac.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';

export const rdRouter = Router();

rdRouter.use(authenticate);

const DEFAULT_THRESHOLDS = {
  dueSoonDays: 3,
  amberOverdueThreshold: 1,
  redOverdueThreshold: 3,
  blockerCategories: ['PROCUREMENT', 'APPROVAL', 'VENDOR', 'TEST_PERMISSION', 'TECHNICAL'],
  calcTypes: [
    'AERODYNAMICS',
    'PROPULSION',
    'STRUCTURES',
    'BATTERY_ENDURANCE',
    'CG_STABILITY',
    'THERMAL_AVIONICS',
  ],
};

const SIX_STAGES = [
  'Requirements',
  'Calculations & Components',
  'Design',
  'Prototype',
  'Testing',
  'Release',
];

async function getThresholds() {
  const row = await prisma.systemSetting.findUnique({ where: { key: 'rd_thresholds' } });
  const val = (row?.value as Record<string, unknown> | undefined) ?? {};
  return {
    dueSoonDays: Number(val.dueSoonDays ?? DEFAULT_THRESHOLDS.dueSoonDays),
    amberOverdueThreshold: Number(val.amberOverdueThreshold ?? DEFAULT_THRESHOLDS.amberOverdueThreshold),
    redOverdueThreshold: Number(val.redOverdueThreshold ?? DEFAULT_THRESHOLDS.redOverdueThreshold),
    blockerCategories: Array.isArray(val.blockerCategories)
      ? val.blockerCategories
      : DEFAULT_THRESHOLDS.blockerCategories,
    calcTypes: Array.isArray(val.calcTypes) ? val.calcTypes : DEFAULT_THRESHOLDS.calcTypes,
  };
}

function computeHealth(
  overdueCount: number,
  openBlockers: number,
  highRisks: number,
  expectedCompletionDate: Date | null,
  now: Date,
  thresholds: { amberOverdueThreshold: number; redOverdueThreshold: number }
): 'GREEN' | 'AMBER' | 'RED' {
  if (
    (expectedCompletionDate && expectedCompletionDate < now) ||
    overdueCount >= thresholds.redOverdueThreshold ||
    highRisks > 0
  ) {
    return 'RED';
  }
  if (!expectedCompletionDate || overdueCount >= thresholds.amberOverdueThreshold || openBlockers > 0) {
    return 'AMBER';
  }
  return 'GREEN';
}

async function getUserMap() {
  const users = await prisma.user.findMany({
    where: { ...notDeleted },
    select: {
      id: true,
      employeeId: true,
      fullName: true,
      designation: true,
      department: { select: { id: true, name: true, code: true } },
    },
  });
  return new Map(users.map((u) => [u.id, u]));
}

// 1. Management Dashboard (Auto-updated)
rdRouter.get('/dashboard', async (_req, res, next) => {
  try {
    const now = new Date();
    const thresholds = await getThresholds();

    const [projects, overdueTasks, openBlockers, demoFollowUps, highRisks] = await Promise.all([
      prisma.project.findMany({
        where: { ...notDeleted },
        include: {
          manager: { select: { id: true, fullName: true, employeeId: true } },
          tasks: { where: { ...notDeleted }, select: { id: true, status: true, deadline: true } },
          blockers: { where: { status: 'OPEN' }, select: { id: true } },
          risks: { where: { severity: 'HIGH', status: 'OPEN' }, select: { id: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.task.findMany({
        where: {
          ...notDeleted,
          status: { not: TaskStatus.COMPLETED },
          deadline: { lt: now },
        },
        include: {
          project: { select: { id: true, code: true, name: true } },
          assignments: { include: { user: { select: { id: true, fullName: true, employeeId: true } } } },
        },
        orderBy: { deadline: 'asc' },
        take: 25,
      }),
      prisma.blocker.findMany({
        where: { status: 'OPEN' },
        include: { project: { select: { id: true, code: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      prisma.testDemoRecord.findMany({
        where: { recordType: 'DEMO' },
        include: { project: { select: { id: true, code: true, name: true } } },
        orderBy: { conductedAt: 'desc' },
        take: 15,
      }),
      prisma.riskIssue.findMany({
        where: { severity: 'HIGH', status: 'OPEN' },
        include: { project: { select: { id: true, code: true, name: true } } },
        orderBy: { score: 'desc' },
        take: 15,
      }),
    ]);

    const userMap = await getUserMap();

    const projectSummaries = projects.map((p) => {
      const total = p.tasks.length;
      const completed = p.tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      const overdue = p.tasks.filter(
        (t) => t.status !== TaskStatus.COMPLETED && t.deadline && t.deadline < now
      ).length;
      const progressPercent = total > 0 ? Math.round((completed / total) * 100) : p.progressPercent;
      const health = computeHealth(
        overdue,
        p.blockers.length,
        p.risks.length,
        p.expectedCompletionDate,
        now,
        thresholds
      );

      return {
        id: p.id,
        code: p.code,
        name: p.name,
        manager: p.manager,
        priority: p.priority,
        status: p.status,
        trl: p.trl,
        startDate: p.startDate,
        expectedCompletionDate: p.expectedCompletionDate,
        progressPercent,
        overdueCount: overdue,
        openBlockersCount: p.blockers.length,
        health,
      };
    });

    res.json({
      projects: projectSummaries,
      overdueTasks,
      openBlockers: openBlockers.map((b) => ({
        ...b,
        owner: b.ownerId ? userMap.get(b.ownerId) ?? null : null,
      })),
      demoFollowUps,
      highRisks,
    });
  } catch (err) {
    next(err);
  }
});

// 2. Projects Rollup (TRL, Progress, Overdue, Health)
rdRouter.get('/projects', async (_req, res, next) => {
  try {
    const now = new Date();
    const thresholds = await getThresholds();
    const projects = await prisma.project.findMany({
      where: { ...notDeleted },
      include: {
        manager: { select: { id: true, fullName: true, employeeId: true } },
        tasks: { where: { ...notDeleted }, select: { id: true, status: true, deadline: true } },
        blockers: { where: { status: 'OPEN' }, select: { id: true } },
        risks: { where: { severity: 'HIGH', status: 'OPEN' }, select: { id: true } },
        requirements: { select: { id: true } },
        calculations: { select: { id: true, status: true } },
        components: { select: { id: true, approvalStatus: true } },
        testsDemos: { select: { id: true, outcome: true, targetValue: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const rows = projects.map((p) => {
      const total = p.tasks.length;
      const completed = p.tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      const overdue = p.tasks.filter(
        (t) => t.status !== TaskStatus.COMPLETED && t.deadline && t.deadline < now
      ).length;
      const progressPercent = total > 0 ? Math.round((completed / total) * 100) : p.progressPercent;
      const health = computeHealth(
        overdue,
        p.blockers.length,
        p.risks.length,
        p.expectedCompletionDate,
        now,
        thresholds
      );
      const gateChecks = {
        requirementsWritten: p.requirements.length > 0,
        calculationsChecked: p.calculations.some((c) => c.status === 'CHECKED' || c.status === 'APPROVED'),
        componentsApproved: p.components.some((c) => c.approvalStatus === 'APPROVED'),
        plannedTestReady: p.testsDemos.some((t) => t.outcome === 'PLANNED' && Boolean(t.targetValue)),
      };
      const gateReady =
        gateChecks.requirementsWritten &&
        gateChecks.calculationsChecked &&
        gateChecks.componentsApproved &&
        gateChecks.plannedTestReady;

      return {
        id: p.id,
        code: p.code,
        name: p.name,
        category: p.category,
        manager: p.manager,
        priority: p.priority,
        status: p.status,
        trl: p.trl,
        targetWeightGrams: p.targetWeightGrams,
        startDate: p.startDate,
        expectedCompletionDate: p.expectedCompletionDate,
        progressPercent,
        overdueCount: overdue,
        health,
        gateChecks,
        gateReady,
      };
    });

    res.json({ projects: rows });
  } catch (err) {
    next(err);
  }
});

// 5. Blockers
rdRouter.get('/blockers', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const [blockers, userMap] = await Promise.all([
      prisma.blocker.findMany({
        where: { ...(projectId ? { projectId } : {}), ...(status ? { status } : {}) },
        include: { project: { select: { id: true, code: true, name: true } } },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      }),
      getUserMap(),
    ]);
    res.json({
      blockers: blockers.map((b) => ({
        ...b,
        owner: b.ownerId ? userMap.get(b.ownerId) ?? null : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

rdRouter.post(
  '/blockers',
  validate({
    body: z.object({
      projectId: z.string().min(1),
      title: z.string().min(2).max(200),
      category: z.string().default('PROCUREMENT'),
      ownerId: z.string().optional().nullable(),
      dueDate: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const blocker = await prisma.blocker.create({
        data: {
          projectId: req.body.projectId,
          title: req.body.title.trim(),
          category: req.body.category,
          ownerId: req.body.ownerId || req.user!.id,
          dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null,
          notes: req.body.notes?.trim() || null,
        },
      });
      res.status(201).json({ blocker });
    } catch (err) {
      next(err);
    }
  }
);

rdRouter.patch(
  '/blockers/:id',
  validate({ body: z.object({ status: z.enum(['OPEN', 'RESOLVED']) }) }),
  async (req, res, next) => {
    try {
      const blocker = await prisma.blocker.update({
        where: { id: String(req.params.id) },
        data: { status: req.body.status },
      });
      res.json({ blocker });
    } catch (err) {
      next(err);
    }
  }
);

// 6 & 7. Requirements & Tests/Demos (auto MET / NOT_MET)
rdRouter.get('/requirements', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    const requirements = await prisma.requirement.findMany({
      where: { ...(projectId ? { projectId } : {}) },
      include: { project: { select: { id: true, code: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ requirements });
  } catch (err) {
    next(err);
  }
});

rdRouter.post(
  '/requirements',
  validate({
    body: z.object({
      projectId: z.string().min(1),
      code: z.string().min(1).max(32),
      title: z.string().min(2).max(200),
      metric: z.string().min(1),
      targetValue: z.string().min(1),
      unit: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const requirement = await prisma.requirement.create({
        data: {
          projectId: req.body.projectId,
          code: req.body.code.trim().toUpperCase(),
          title: req.body.title.trim(),
          metric: req.body.metric.trim(),
          targetValue: req.body.targetValue.trim(),
          unit: req.body.unit?.trim() || null,
        },
      });
      res.status(201).json({ requirement });
    } catch (err) {
      next(err);
    }
  }
);

rdRouter.get('/tests-demos', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    const records = await prisma.testDemoRecord.findMany({
      where: { ...(projectId ? { projectId } : {}) },
      include: {
        project: { select: { id: true, code: true, name: true } },
        requirement: { select: { id: true, code: true, title: true } },
      },
      orderBy: { conductedAt: 'desc' },
    });
    res.json({ records });
  } catch (err) {
    next(err);
  }
});

rdRouter.post(
  '/tests-demos',
  validate({
    body: z.object({
      projectId: z.string().min(1),
      requirementId: z.string().optional().nullable(),
      recordType: z.enum(['TEST', 'DEMO']),
      prototypeUnit: z.string().optional().nullable(),
      title: z.string().min(2).max(200),
      targetValue: z.string().optional().nullable(),
      actualValue: z.string().optional().nullable(),
      outcome: z.enum(['PLANNED', 'MET', 'NOT_MET', 'PASS', 'FAIL', 'FOLLOW_UP']).optional(),
      followUpNote: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      let targetValue = req.body.targetValue?.trim() || null;
      const actualValue = req.body.actualValue?.trim() || null;
      let outcome = req.body.outcome || 'NOT_MET';

      if (req.body.requirementId) {
        const reqRow = await prisma.requirement.findUnique({ where: { id: req.body.requirementId } });
        if (reqRow) {
          targetValue = targetValue || reqRow.targetValue;
          const tNum = parseFloat(targetValue);
          const aNum = actualValue ? parseFloat(actualValue) : NaN;
          if (!Number.isNaN(tNum) && !Number.isNaN(aNum)) {
            outcome = aNum >= tNum ? 'MET' : 'NOT_MET';
          } else if (actualValue && targetValue) {
            outcome = actualValue.toLowerCase() === targetValue.toLowerCase() ? 'MET' : outcome;
          }

          await prisma.requirement.update({
            where: { id: reqRow.id },
            data: {
              bestActualValue: actualValue || reqRow.bestActualValue,
              status: outcome === 'MET' || outcome === 'PASS' ? 'MET' : 'NOT_MET',
            },
          });
        }
      } else if (req.body.recordType === 'TEST' && targetValue && actualValue) {
        const tNum = parseFloat(targetValue);
        const aNum = parseFloat(actualValue);
        if (!Number.isNaN(tNum) && !Number.isNaN(aNum)) {
          outcome = aNum >= tNum ? 'MET' : 'NOT_MET';
        }
      }

      const record = await prisma.testDemoRecord.create({
        data: {
          projectId: req.body.projectId,
          requirementId: req.body.requirementId || null,
          recordType: req.body.recordType,
          prototypeUnit: req.body.prototypeUnit?.trim() || null,
          title: req.body.title.trim(),
          targetValue,
          actualValue,
          outcome,
          followUpNote: req.body.followUpNote?.trim() || null,
          createdById: req.user!.id,
        },
      });
      res.status(201).json({ record });
    } catch (err) {
      next(err);
    }
  }
);

// 8. Engineering Calculations (Checker != Preparer enforced)
rdRouter.get('/calculations', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    const [calculations, userMap] = await Promise.all([
      prisma.engineeringCalculation.findMany({
        where: { ...(projectId ? { projectId } : {}) },
        include: { project: { select: { id: true, code: true, name: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      getUserMap(),
    ]);
    res.json({
      calculations: calculations.map((c) => ({
        ...c,
        preparer: userMap.get(c.preparerId) ?? null,
        checker: c.checkerId ? userMap.get(c.checkerId) ?? null : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

rdRouter.post(
  '/calculations',
  validate({
    body: z.object({
      projectId: z.string().min(1),
      calcType: z.string().min(2),
      title: z.string().min(2).max(200),
      resultSummary: z.string().optional().nullable(),
      docLink: z.string().optional().nullable(),
      preparerId: z.string().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const calculation = await prisma.engineeringCalculation.create({
        data: {
          projectId: req.body.projectId,
          calcType: req.body.calcType,
          title: req.body.title.trim(),
          resultSummary: req.body.resultSummary?.trim() || null,
          docLink: req.body.docLink?.trim() || null,
          preparerId: req.body.preparerId || req.user!.id,
        },
      });
      res.status(201).json({ calculation });
    } catch (err) {
      next(err);
    }
  }
);

rdRouter.patch(
  '/calculations/:id/check',
  validate({
    body: z.object({
      status: z.enum(['CHECKED', 'APPROVED']),
    }),
  }),
  async (req, res, next) => {
    try {
      const existing = await prisma.engineeringCalculation.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!existing) throw new AppError(404, 'CALC_NOT_FOUND', 'Calculation not found');
      if (existing.preparerId === req.user!.id) {
        throw new AppError(
          400,
          'CHECKER_CANNOT_BE_PREPARER',
          'The checker cannot be the same person who prepared the calculation'
        );
      }

      const calculation = await prisma.engineeringCalculation.update({
        where: { id: existing.id },
        data: {
          checkerId: req.user!.id,
          status: req.body.status,
          checkedAt: new Date(),
        },
      });
      res.json({ calculation });
    } catch (err) {
      next(err);
    }
  }
);

// 9. Weight Budget (Subsystem Estimated vs Actual vs Target AUW)
rdRouter.get('/weight-budget', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    const [items, project] = await Promise.all([
      prisma.weightBudgetItem.findMany({
        where: { ...(projectId ? { projectId } : {}) },
        include: { project: { select: { id: true, code: true, name: true, targetWeightGrams: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      projectId
        ? prisma.project.findUnique({ where: { id: projectId }, select: { targetWeightGrams: true } })
        : Promise.resolve(null),
    ]);

    const totalEstimated = items.reduce((s, i) => s + i.estimatedGrams, 0);
    const totalActual = items.reduce((s, i) => s + i.actualGrams, 0);
    const targetWeightGrams = project?.targetWeightGrams ?? null;

    res.json({
      items,
      summary: {
        totalEstimated,
        totalActual,
        targetWeightGrams,
        marginGrams: targetWeightGrams !== null ? targetWeightGrams - totalActual : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

rdRouter.post(
  '/weight-budget',
  validate({
    body: z.object({
      projectId: z.string().min(1),
      subsystem: z.string().min(2).max(120),
      estimatedGrams: z.number().nonnegative(),
      actualGrams: z.number().nonnegative().default(0),
      notes: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const item = await prisma.weightBudgetItem.create({
        data: {
          projectId: req.body.projectId,
          subsystem: req.body.subsystem.trim(),
          estimatedGrams: req.body.estimatedGrams,
          actualGrams: req.body.actualGrams,
          notes: req.body.notes?.trim() || null,
        },
      });
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  }
);

rdRouter.patch(
  '/weight-budget/:id',
  validate({
    body: z.object({
      estimatedGrams: z.number().nonnegative().optional(),
      actualGrams: z.number().nonnegative().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const item = await prisma.weightBudgetItem.update({
        where: { id: String(req.params.id) },
        data: req.body,
      });
      res.json({ item });
    } catch (err) {
      next(err);
    }
  }
);

// 10. Components Selection & Procurement
rdRouter.get('/components', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    const components = await prisma.componentSelection.findMany({
      where: { ...(projectId ? { projectId } : {}) },
      include: { project: { select: { id: true, code: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ components });
  } catch (err) {
    next(err);
  }
});

rdRouter.post(
  '/components',
  validate({
    body: z.object({
      projectId: z.string().min(1),
      name: z.string().min(2).max(150),
      optionsCompared: z.string().optional().nullable(),
      selectedOption: z.string().optional().nullable(),
      selectionReason: z.string().optional().nullable(),
      vendor: z.string().optional().nullable(),
      cost: z.number().nonnegative().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const component = await prisma.componentSelection.create({
        data: {
          projectId: req.body.projectId,
          name: req.body.name.trim(),
          optionsCompared: req.body.optionsCompared?.trim() || null,
          selectedOption: req.body.selectedOption?.trim() || null,
          selectionReason: req.body.selectionReason?.trim() || null,
          vendor: req.body.vendor?.trim() || null,
          cost: req.body.cost ?? null,
        },
      });
      res.status(201).json({ component });
    } catch (err) {
      next(err);
    }
  }
);

rdRouter.patch(
  '/components/:id',
  validate({
    body: z.object({
      approvalStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
      orderStatus: z.enum(['NOT_ORDERED', 'ORDERED', 'ARRIVED']).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const existing = await prisma.componentSelection.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!existing) throw new AppError(404, 'COMPONENT_NOT_FOUND', 'Component not found');

      if (req.body.orderStatus === 'ORDERED' || req.body.orderStatus === 'ARRIVED') {
        const nextApproval = req.body.approvalStatus ?? existing.approvalStatus;
        const optionsList = (existing.optionsCompared || '')
          .split(/[,;\n/|]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (optionsList.length < 2) {
          throw new AppError(
            400,
            'COMPONENT_OPTIONS_REQUIRED',
            'Component must compare at least 2 options (comma-separated) before ordering'
          );
        }
        if (!(existing.selectionReason || '').trim()) {
          throw new AppError(
            400,
            'COMPONENT_REASON_REQUIRED',
            'Selection reason is required before ordering a component'
          );
        }
        if (nextApproval !== 'APPROVED') {
          throw new AppError(
            400,
            'COMPONENT_APPROVAL_REQUIRED',
            'Component must be APPROVED before ordering'
          );
        }
      }

      const component = await prisma.componentSelection.update({
        where: { id: existing.id },
        data: req.body,
      });
      res.json({ component });
    } catch (err) {
      next(err);
    }
  }
);

// 11. 6 Project Stages
rdRouter.get('/stages', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    if (projectId) {
      const count = await prisma.projectStage.count({ where: { projectId } });
      if (count === 0) {
        await prisma.projectStage.createMany({
          data: SIX_STAGES.map((stageName, idx) => ({
            projectId,
            stageOrder: idx + 1,
            stageName,
            status: 'NOT_STARTED',
          })),
        });
      }
    }

    const [stages, userMap] = await Promise.all([
      prisma.projectStage.findMany({
        where: { ...(projectId ? { projectId } : {}) },
        include: { project: { select: { id: true, code: true, name: true } } },
        orderBy: [{ projectId: 'asc' }, { stageOrder: 'asc' }],
      }),
      getUserMap(),
    ]);

    res.json({
      stages: stages.map((s) => ({
        ...s,
        signedOffBy: s.signedOffById ? userMap.get(s.signedOffById) ?? null : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

rdRouter.patch(
  '/stages/:id',
  validate({
    body: z.object({
      status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'SIGNED_OFF']),
      outputLink: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const existing = await prisma.projectStage.findUnique({
        where: { id: String(req.params.id) },
        include: { project: { select: { managerId: true } } },
      });
      if (!existing) throw new AppError(404, 'STAGE_NOT_FOUND', 'Stage not found');

      const finalLink = (req.body.outputLink ?? existing.outputLink ?? '').trim();
      if (req.body.status === 'SIGNED_OFF') {
        if (!finalLink) {
          throw new AppError(
            400,
            'STAGE_LINK_REQUIRED',
            'An output link (CAD / Doc / Release URL) is required to sign off a stage'
          );
        }
        if (existing.project.managerId === req.user!.id) {
          throw new AppError(
            400,
            'STAGE_SIGNOFF_SELF',
            'Stage sign-off must be performed by someone other than the project owner'
          );
        }
      }

      const stage = await prisma.projectStage.update({
        where: { id: existing.id },
        data: {
          status: req.body.status,
          outputLink: finalLink || null,
          notes: req.body.notes?.trim() || null,
          ...(req.body.status === 'SIGNED_OFF'
            ? { signedOffById: req.user!.id, signedOffAt: new Date() }
            : {}),
        },
      });
      res.json({ stage });
    } catch (err) {
      next(err);
    }
  }
);

// 12. Risks, Faults & Change Requests (Score = L * I >= 15 flagged HIGH)
rdRouter.get('/risks', async (req, res, next) => {
  try {
    const projectId = typeof req.query.projectId === 'string' && req.query.projectId ? req.query.projectId : undefined;
    const [risks, userMap] = await Promise.all([
      prisma.riskIssue.findMany({
        where: { ...(projectId ? { projectId } : {}) },
        include: { project: { select: { id: true, code: true, name: true } } },
        orderBy: [{ score: 'desc' }, { createdAt: 'desc' }],
      }),
      getUserMap(),
    ]);
    res.json({
      risks: risks.map((r) => ({
        ...r,
        owner: r.ownerId ? userMap.get(r.ownerId) ?? null : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

rdRouter.post(
  '/risks',
  validate({
    body: z.object({
      projectId: z.string().min(1),
      entryType: z.enum(['RISK', 'FAULT', 'CHANGE_REQUEST']).default('RISK'),
      title: z.string().min(2).max(200),
      description: z.string().optional().nullable(),
      likelihood: z.number().int().min(1).max(5),
      impact: z.number().int().min(1).max(5),
      mitigation: z.string().optional().nullable(),
      ownerId: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const score = req.body.likelihood * req.body.impact;
      const severity = score >= 15 ? 'HIGH' : score >= 8 ? 'MEDIUM' : 'LOW';
      const risk = await prisma.riskIssue.create({
        data: {
          projectId: req.body.projectId,
          entryType: req.body.entryType,
          title: req.body.title.trim(),
          description: req.body.description?.trim() || null,
          likelihood: req.body.likelihood,
          impact: req.body.impact,
          score,
          severity,
          mitigation: req.body.mitigation?.trim() || null,
          ownerId: req.body.ownerId || req.user!.id,
        },
      });
      res.status(201).json({ risk });
    } catch (err) {
      next(err);
    }
  }
);

rdRouter.patch(
  '/risks/:id',
  validate({ body: z.object({ status: z.enum(['OPEN', 'MITIGATED', 'CLOSED']) }) }),
  async (req, res, next) => {
    try {
      const existing = await prisma.riskIssue.findUnique({ where: { id: String(req.params.id) } });
      if (!existing) throw new AppError(404, 'RISK_NOT_FOUND', 'Risk/Issue not found');

      if (
        existing.entryType === 'FAULT' &&
        req.body.status === 'CLOSED' &&
        existing.ownerId === req.user!.id
      ) {
        throw new AppError(
          400,
          'FAULT_VERIFIER_REQUIRED',
          'A fault can only be closed by a verifier who is not the fault owner'
        );
      }

      const risk = await prisma.riskIssue.update({
        where: { id: existing.id },
        data: { status: req.body.status },
      });
      res.json({ risk });
    } catch (err) {
      next(err);
    }
  }
);

// 13. Automatic Team Summary (Open, Overdue, Due This Week, Days Since Last Daily Update)
rdRouter.get('/team-summary', async (_req, res, next) => {
  try {
    const now = new Date();
    const thresholds = await getThresholds();
    const soonEnd = new Date(now.getTime() + thresholds.dueSoonDays * 24 * 60 * 60 * 1000);

    const users = await prisma.user.findMany({
      where: { ...notDeleted, status: AccountStatus.ACTIVE },
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        department: { select: { id: true, name: true } },
        taskAssignments: {
          include: {
            task: { select: { id: true, status: true, deadline: true, deletedAt: true } },
          },
        },
        workUpdates: {
          orderBy: { workDate: 'desc' },
          take: 1,
          select: { workDate: true, createdAt: true },
        },
      },
      orderBy: { fullName: 'asc' },
    });

    const summary = users.map((u) => {
      const activeTasks = u.taskAssignments
        .map((ta) => ta.task)
        .filter((t) => !t.deletedAt && t.status !== TaskStatus.COMPLETED);
      const overdue = activeTasks.filter((t) => t.deadline && t.deadline < now).length;
      const dueThisWeek = activeTasks.filter(
        (t) => t.deadline && t.deadline >= now && t.deadline <= soonEnd
      ).length;
      const lastUpdate = u.workUpdates[0]?.workDate ?? null;
      const daysSinceLastUpdate = lastUpdate
        ? Math.max(0, Math.floor((now.getTime() - lastUpdate.getTime()) / (1000 * 60 * 60 * 24)))
        : null;

      return {
        id: u.id,
        employeeId: u.employeeId,
        fullName: u.fullName,
        department: u.department?.name || '—',
        openTasks: activeTasks.length,
        overdueTasks: overdue,
        dueThisWeek,
        lastUpdateDate: lastUpdate,
        daysSinceLastUpdate,
      };
    });

    res.json({ summary });
  } catch (err) {
    next(err);
  }
});

// 15a. R&D Requests
rdRouter.get('/requests', async (_req, res, next) => {
  try {
    const [requests, userMap, projects] = await Promise.all([
      prisma.rdRequest.findMany({ orderBy: { createdAt: 'desc' } }),
      getUserMap(),
      prisma.project.findMany({ where: { ...notDeleted }, select: { id: true, code: true, name: true } }),
    ]);
    const projMap = new Map(projects.map((p) => [p.id, p]));

    res.json({
      requests: requests.map((r) => ({
        ...r,
        requester: userMap.get(r.requesterId) ?? null,
        owner: r.ownerId ? userMap.get(r.ownerId) ?? null : null,
        project: r.projectId ? projMap.get(r.projectId) ?? null : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

rdRouter.post(
  '/requests',
  validate({
    body: z.object({
      projectId: z.string().optional().nullable(),
      title: z.string().min(2).max(200),
      description: z.string().min(2),
      priority: z.string().default('MEDIUM'),
      ownerId: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const request = await prisma.rdRequest.create({
        data: {
          requesterId: req.user!.id,
          projectId: req.body.projectId || null,
          title: req.body.title.trim(),
          description: req.body.description.trim(),
          priority: req.body.priority,
          ownerId: req.body.ownerId || null,
        },
      });
      res.status(201).json({ request });
    } catch (err) {
      next(err);
    }
  }
);

rdRouter.patch(
  '/requests/:id',
  validate({
    body: z.object({
      decision: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'DEFERRED']),
      decisionNote: z.string().optional().nullable(),
    }),
  }),
  async (req, res, next) => {
    try {
      const request = await prisma.rdRequest.update({
        where: { id: String(req.params.id) },
        data: {
          decision: req.body.decision,
          decisionNote: req.body.decisionNote?.trim() || null,
          ownerId: req.user!.id,
          decidedAt: new Date(),
        },
      });
      res.json({ request });
    } catch (err) {
      next(err);
    }
  }
);

// 15b. Report Discipline (Missing SOD / EOD per person this week)
rdRouter.get('/report-discipline', async (_req, res, next) => {
  try {
    const now = new Date();
    const dayOfWeek = now.getUTCDay(); // 0=Sun, 1=Mon...
    const daysSinceMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekStart = new Date(now);
    weekStart.setUTCDate(now.getUTCDate() - daysSinceMon);
    weekStart.setUTCHours(0, 0, 0, 0);

    const expectedDays = Math.min(5, daysSinceMon + 1); // Mon..Fri up to today

    const users = await prisma.user.findMany({
      where: { ...notDeleted, status: AccountStatus.ACTIVE },
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        department: { select: { name: true } },
        workUpdates: {
          where: { workDate: { gte: weekStart, lte: now } },
          select: { updateType: true, workDate: true },
        },
      },
      orderBy: { fullName: 'asc' },
    });

    const discipline = users.map((u) => {
      const sodDays = new Set(
        u.workUpdates
          .filter((w) => w.updateType === 'SOD')
          .map((w) => w.workDate.toISOString().slice(0, 10))
      ).size;
      const eodDays = new Set(
        u.workUpdates
          .filter((w) => (w.updateType || 'EOD') === 'EOD')
          .map((w) => w.workDate.toISOString().slice(0, 10))
      ).size;

      const missingSod = Math.max(0, expectedDays - sodDays);
      const missingEod = Math.max(0, expectedDays - eodDays);
      const missedCount = missingSod + missingEod;
      const escalation =
        missedCount >= 3
          ? 'Referred to HR'
          : missedCount === 2
            ? 'Half Day'
            : missedCount === 1
              ? 'Warning'
              : 'OK';

      return {
        id: u.id,
        employeeId: u.employeeId,
        fullName: u.fullName,
        department: u.department?.name || '—',
        expectedDays,
        sodSubmitted: sodDays,
        eodSubmitted: eodDays,
        missingSod,
        missingEod,
        missedCount,
        escalation,
      };
    });

    res.json({ weekStart, expectedDays, discipline });
  } catch (err) {
    next(err);
  }
});

// 14. Lists & Threshold Settings
rdRouter.get('/lists', async (_req, res, next) => {
  try {
    const [thresholds, people, departments] = await Promise.all([
      getThresholds(),
      prisma.user.findMany({
        where: { ...notDeleted, status: AccountStatus.ACTIVE },
        select: {
          id: true,
          employeeId: true,
          fullName: true,
          designation: true,
          department: { select: { name: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.department.findMany({ orderBy: { name: 'asc' } }),
    ]);

    res.json({ thresholds, people, departments });
  } catch (err) {
    next(err);
  }
});

rdRouter.put(
  '/lists',
  validate({
    body: z.object({
      dueSoonDays: z.number().int().min(1).max(30),
      amberOverdueThreshold: z.number().int().min(1).max(20),
      redOverdueThreshold: z.number().int().min(1).max(50),
    }),
  }),
  async (req, res, next) => {
    try {
      if (!isAdminOrSuperAdmin(req.user!.roles)) {
        throw new AppError(403, 'FORBIDDEN', 'Only Admins can update R&D thresholds');
      }
      const current = await getThresholds();
      const updated = {
        ...current,
        dueSoonDays: req.body.dueSoonDays,
        amberOverdueThreshold: req.body.amberOverdueThreshold,
        redOverdueThreshold: req.body.redOverdueThreshold,
      };
      await prisma.systemSetting.upsert({
        where: { key: 'rd_thresholds' },
        update: { value: updated },
        create: { key: 'rd_thresholds', value: updated },
      });
      res.json({ thresholds: updated });
    } catch (err) {
      next(err);
    }
  }
);
