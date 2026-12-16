import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { AccountStatus, ProjectStatus, ProofReviewStatus, TaskStatus } from '@prisma/client';
import { prisma, notDeleted } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { isAdminOrSuperAdmin, isLeadOrAbove, requirePermission } from '../../middleware/rbac.js';

export const analyticsRouter = Router();

analyticsRouter.use(authenticate);

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

// Developer personal dashboard metrics
analyticsRouter.get('/dashboard/developer', async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const isAdmin = isAdminOrSuperAdmin(req.user!.roles);

    const [personalTasks, myProofs, recentLogs, myProjects] = await Promise.all([
      prisma.task.findMany({
        where: { ...notDeleted, assignments: { some: { userId } } },
        include: { project: { select: { id: true, code: true, name: true } } },
      }),
      prisma.proofSubmission.findMany({
        where: { submittedById: userId },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      prisma.workUpdate.findMany({
        where: { userId },
        orderBy: { workDate: 'desc' },
        take: 7,
      }),
      prisma.project.count({
        where: {
          ...notDeleted,
          ...(isAdmin ? {} : { OR: [{ managerId: userId }, { members: { some: { userId } } }] }),
        },
      }),
    ]);

    const myTasks =
      personalTasks.length > 0 || !isAdmin
        ? personalTasks
        : await prisma.task.findMany({
            where: { ...notDeleted },
            include: { project: { select: { id: true, code: true, name: true } } },
            take: 50,
          });

    const assignedCount = myTasks.length;
    const completedCount = myTasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const inProgressCount = myTasks.filter((t) => t.status === TaskStatus.IN_PROGRESS).length;
    const underReviewCount = myTasks.filter((t) => t.status === TaskStatus.UNDER_REVIEW).length;
    const blockedCount = myTasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
    const overdueCount = myTasks.filter(
      (t) => t.status !== TaskStatus.COMPLETED && t.deadline && t.deadline < now
    ).length;

    const approvedProofs = myProofs.filter((p) => p.reviewStatus === ProofReviewStatus.APPROVED).length;
    const changesRequestedProofs = myProofs.filter(
      (p) => p.reviewStatus === ProofReviewStatus.CHANGES_REQUESTED
    ).length;

    res.json({
      stats: {
        activeProjects: myProjects,
        assignedTasks: assignedCount,
        completedTasks: completedCount,
        inProgressTasks: inProgressCount,
        awaitingReview: underReviewCount,
        blockedTasks: blockedCount,
        overdueTasks: overdueCount,
        proofSubmissions: myProofs.length,
        approvedProofs,
        changesRequestedProofs,
      },
      upcomingTasks: myTasks
        .filter((t) => t.status !== TaskStatus.COMPLETED)
        .sort((a, b) => (a.deadline?.getTime() ?? Infinity) - (b.deadline?.getTime() ?? Infinity))
        .slice(0, 8),
      recentWorkLogs: recentLogs,
    });
  } catch (err) {
    next(err);
  }
});

// Admin / Lead dashboard stats
analyticsRouter.get('/dashboard/admin', requirePermission('reports:view_team'), async (req, res, next) => {
  try {
    const now = new Date();
    const [
      totalEmployees,
      activeUsers,
      inactiveUsers,
      totalProjects,
      activeProjects,
      tasks,
      proofsAwaitingReview,
      recentActivities,
    ] = await Promise.all([
      prisma.user.count({ where: { ...notDeleted } }),
      prisma.user.count({ where: { ...notDeleted, status: AccountStatus.ACTIVE } }),
      prisma.user.count({ where: { ...notDeleted, status: { not: AccountStatus.ACTIVE } } }),
      prisma.project.count({ where: { ...notDeleted } }),
      prisma.project.count({ where: { ...notDeleted, status: ProjectStatus.ACTIVE } }),
      prisma.task.findMany({
        where: { ...notDeleted },
        select: { status: true, deadline: true, createdAt: true, completedAt: true, complexity: true },
      }),
      prisma.proofSubmission.count({
        where: { reviewStatus: { in: [ProofReviewStatus.SUBMITTED, ProofReviewStatus.UNDER_REVIEW] } },
      }),
      prisma.activityLog.findMany({
        include: { user: { select: { id: true, fullName: true, employeeId: true } } },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const pendingTasks = tasks.filter((t) => t.status !== TaskStatus.COMPLETED).length;
    const overdueTasks = tasks.filter(
      (t) => t.status !== TaskStatus.COMPLETED && t.deadline && t.deadline < now
    ).length;

    const statusBreakdown = Object.values(TaskStatus).map((status) => ({
      status,
      count: tasks.filter((t) => t.status === status).length,
    }));

    res.json({
      stats: {
        totalEmployees,
        activeUsers,
        inactiveUsers,
        totalProjects,
        activeProjects,
        totalTasks,
        completedTasks,
        pendingTasks,
        overdueTasks,
        proofsAwaitingReview,
      },
      statusBreakdown,
      recentActivities,
    });
  } catch (err) {
    next(err);
  }
});

async function buildPerformanceReport(since: Date) {
  const users = await prisma.user.findMany({
    where: { ...notDeleted, status: AccountStatus.ACTIVE },
    select: {
      id: true,
      employeeId: true,
      fullName: true,
      designation: true,
      department: { select: { name: true } },
      taskAssignments: {
        where: { task: { ...notDeleted } },
        include: {
          task: {
            select: {
              id: true,
              status: true,
              complexity: true,
              deadline: true,
              createdAt: true,
              completedAt: true,
            },
          },
        },
      },
      proofSubmissions: {
        where: { createdAt: { gte: since } },
        include: { reviews: true },
      },
      workUpdates: {
        where: { workDate: { gte: since } },
        select: { id: true, hoursLogged: true },
      },
      submittedIdeas: {
        where: { createdAt: { gte: since } },
        select: { id: true },
      },
    },
  });

  const now = new Date();
  const rows = users.map((u) => {
    const tasks = u.taskAssignments.map((ta) => ta.task);
    const completed = tasks.filter((t) => t.status === TaskStatus.COMPLETED && t.completedAt && t.completedAt >= since);
    const pending = tasks.filter((t) => t.status !== TaskStatus.COMPLETED);
    const overdue = pending.filter((t) => t.deadline && t.deadline < now);
    const awaitingReview = tasks.filter((t) => t.status === TaskStatus.UNDER_REVIEW);

    const avgCompletionHours =
      completed.length > 0
        ? Math.round(
            completed.reduce(
              (acc, t) => acc + (t.completedAt!.getTime() - t.createdAt.getTime()) / (1000 * 60 * 60),
              0
            ) / completed.length
          )
        : 0;

    const totalProofs = u.proofSubmissions.length;
    const approvedProofs = u.proofSubmissions.filter((p) => p.reviewStatus === ProofReviewStatus.APPROVED).length;
    const reopenedCount = u.proofSubmissions.filter(
      (p) => p.reviewStatus === ProofReviewStatus.CHANGES_REQUESTED
    ).length;

    const complexityWeightedDelivery = completed.reduce((sum, t) => sum + t.complexity * 10, 0);
    const approvalRate = totalProofs > 0 ? Math.round((approvedProofs / totalProofs) * 100) : 100;
    const collaborationScore = Math.min(100, u.workUpdates.length * 10 + u.submittedIdeas.length * 15);

    // Holistic performance index combining complexity, proof quality, collaboration, and on-time delivery
    const qualityIndex = Math.round(
      Math.min(
        100,
        complexityWeightedDelivery * 0.4 + approvalRate * 0.35 + collaborationScore * 0.25 - overdue.length * 5
      )
    );

    return {
      userId: u.id,
      employeeId: u.employeeId,
      fullName: u.fullName,
      designation: u.designation || 'Engineer',
      department: u.department?.name || 'Unassigned',
      assignedTasks: tasks.length,
      completedTasks: completed.length,
      pendingTasks: pending.length,
      overdueTasks: overdue.length,
      awaitingReview: awaitingReview.length,
      avgCompletionHours,
      proofSubmissions: totalProofs,
      approvedSubmissions: approvedProofs,
      reopenedTasks: reopenedCount,
      workLogsSubmitted: u.workUpdates.length,
      ideasSubmitted: u.submittedIdeas.length,
      qualityIndex: Math.max(0, qualityIndex),
    };
  });

  return rows;
}

function sendCsv(res: any, filename: string, rows: Array<Record<string, unknown>>) {
  if (rows.length === 0) {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send('No data available\n');
  }
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = String(row[h] ?? '');
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(',')
    ),
  ];
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csvLines.join('\n'));
}

function sendPdf(res: any, filename: string, title: string, rows: Array<Record<string, unknown>>) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  doc.pipe(res);

  doc.fontSize(18).text(`DevTrack — ${title}`, { align: 'left' });
  doc.fontSize(10).fillColor('#64748b').text(`Generated at ${new Date().toISOString()}`);
  doc.moveDown();

  doc.fillColor('#0f172a').fontSize(10);
  for (const row of rows) {
    doc
      .font('Helvetica-Bold')
      .text(`${row.employeeId} — ${row.fullName} (${row.department})`)
      .font('Helvetica')
      .text(
        `Assigned: ${row.assignedTasks} | Completed: ${row.completedTasks} | Pending: ${row.pendingTasks} | Overdue: ${row.overdueTasks} | Proofs Approved: ${row.approvedSubmissions}/${row.proofSubmissions} | Quality Index: ${row.qualityIndex}`
      );
    doc.moveDown(0.5);
  }

  doc.end();
}

async function handlePeriodReport(req: any, res: any, next: any, days: number, label: string) {
  try {
    const since = daysAgo(days);
    const rows = await buildPerformanceReport(since);
    const format = typeof req.query.format === 'string' ? req.query.format.toLowerCase() : 'json';

    if (format === 'csv') {
      return sendCsv(res, `devtrack-${label.toLowerCase()}-report.csv`, rows);
    }
    if (format === 'pdf') {
      return sendPdf(res, `devtrack-${label.toLowerCase()}-report.pdf`, `${label} Performance Report`, rows);
    }

    res.json({ period: label, since, rows });
  } catch (err) {
    next(err);
  }
}

analyticsRouter.get('/reports/daily', requirePermission('reports:view_team'), (req, res, next) =>
  handlePeriodReport(req, res, next, 1, 'Daily')
);

analyticsRouter.get('/reports/weekly', requirePermission('reports:view_team'), (req, res, next) =>
  handlePeriodReport(req, res, next, 7, 'Weekly')
);

analyticsRouter.get('/reports/monthly', requirePermission('reports:view_team'), (req, res, next) =>
  handlePeriodReport(req, res, next, 30, 'Monthly')
);

// Team Workload & Capacity View
analyticsRouter.get('/analytics/workload', requirePermission('reports:view_team'), async (_req, res, next) => {
  try {
    const now = new Date();
    const users = await prisma.user.findMany({
      where: { ...notDeleted, status: AccountStatus.ACTIVE },
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        designation: true,
        availabilityStatus: true,
        department: { select: { id: true, name: true, code: true } },
        taskAssignments: {
          include: {
            task: {
              select: {
                id: true,
                status: true,
                priority: true,
                deadline: true,
                estimatedHours: true,
                deletedAt: true,
              },
            },
          },
        },
      },
      orderBy: { fullName: 'asc' },
    });

    const workload = users.map((u) => {
      const tasks = u.taskAssignments.map((ta) => ta.task).filter((t) => !t.deletedAt);
      const activeTasks = tasks.filter((t) => t.status !== TaskStatus.COMPLETED);
      const inProgressTasks = tasks.filter((t) => t.status === TaskStatus.IN_PROGRESS);
      const overdueTasks = activeTasks.filter((t) => t.deadline && t.deadline < now);
      const completedTasks = tasks.filter((t) => t.status === TaskStatus.COMPLETED);
      const estimatedHours = activeTasks.reduce((sum, t) => sum + (t.estimatedHours ?? 0), 0);

      return {
        id: u.id,
        employeeId: u.employeeId,
        fullName: u.fullName,
        designation: u.designation,
        availabilityStatus: u.availabilityStatus,
        department: u.department,
        activeCount: activeTasks.length,
        inProgressCount: inProgressTasks.length,
        overdueCount: overdueTasks.length,
        completedCount: completedTasks.length,
        estimatedHours,
      };
    });

    res.json({ workload });
  } catch (err) {
    next(err);
  }
});

// Recognition Leaderboard
analyticsRouter.get('/analytics/leaderboard', async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { ...notDeleted, status: AccountStatus.ACTIVE },
      select: {
        id: true,
        employeeId: true,
        fullName: true,
        department: { select: { name: true } },
        taskAssignments: {
          include: {
            task: { select: { status: true, deadline: true, completedAt: true, deletedAt: true } },
          },
        },
        proofSubmissions: {
          select: { reviewStatus: true },
        },
      },
    });

    const leaderboard = users
      .map((u) => {
        const tasks = u.taskAssignments.map((ta) => ta.task).filter((t) => !t.deletedAt);
        const completed = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
        const onTime = tasks.filter(
          (t) =>
            t.status === TaskStatus.COMPLETED &&
            (!t.deadline || !t.completedAt || t.completedAt <= t.deadline)
        ).length;
        const approvedProofs = u.proofSubmissions.filter(
          (p) => p.reviewStatus === ProofReviewStatus.APPROVED
        ).length;
        const score = completed * 10 + approvedProofs * 5 + onTime * 3;
        const badges: string[] = [];
        if (completed >= 1) badges.push('Finisher');
        if (approvedProofs >= 1) badges.push('Proof Pro');
        if (onTime >= 2) badges.push('On-Time Star');

        return {
          id: u.id,
          employeeId: u.employeeId,
          fullName: u.fullName,
          department: u.department?.name || 'General',
          completedTasks: completed,
          approvedProofs,
          score,
          badges,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    res.json({ leaderboard });
  } catch (err) {
    next(err);
  }
});

// Global Quick Search (Ctrl+K)
analyticsRouter.get('/search', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 1) {
      res.json({ projects: [], tasks: [], users: [] });
      return;
    }

    const [projects, tasks, users] = await Promise.all([
      prisma.project.findMany({
        where: {
          ...notDeleted,
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, code: true, name: true, status: true },
        take: 6,
      }),
      prisma.task.findMany({
        where: {
          ...notDeleted,
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { title: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, code: true, title: true, status: true },
        take: 8,
      }),
      prisma.user.findMany({
        where: {
          ...notDeleted,
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { employeeId: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, employeeId: true, fullName: true, designation: true },
        take: 6,
      }),
    ]);

    res.json({ projects, tasks, users });
  } catch (err) {
    next(err);
  }
});
