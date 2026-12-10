import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { AccountStatus, ProjectStatus, ProofReviewStatus, TaskStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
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

    const [myTasks, myProofs, recentLogs, myProjects] = await Promise.all([
      prisma.task.findMany({
        where: { deletedAt: null, assignments: { some: { userId } } },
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
          deletedAt: null,
          status: ProjectStatus.ACTIVE,
          OR: [{ managerId: userId }, { members: { some: { userId } } }],
        },
      }),
    ]);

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
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.user.count({ where: { deletedAt: null, status: AccountStatus.ACTIVE } }),
      prisma.user.count({ where: { deletedAt: null, status: { not: AccountStatus.ACTIVE } } }),
      prisma.project.count({ where: { deletedAt: null } }),
      prisma.project.count({ where: { deletedAt: null, status: ProjectStatus.ACTIVE } }),
      prisma.task.findMany({
        where: { deletedAt: null },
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
    where: { deletedAt: null, status: AccountStatus.ACTIVE },
    select: {
      id: true,
      employeeId: true,
      fullName: true,
      designation: true,
      department: { select: { name: true } },
      taskAssignments: {
        where: { task: { deletedAt: null } },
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
