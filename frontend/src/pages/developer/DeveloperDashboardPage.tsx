import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  Sparkles,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/utils';
import { Button, Card, CardContent } from '@/components/ui/primitives';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PriorityDot,
  StatusBadge,
} from '@/components/shared/StateViews';

interface DevDashboardResponse {
  stats: {
    activeProjects: number;
    assignedTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    awaitingReview: number;
    blockedTasks: number;
    overdueTasks: number;
    proofSubmissions: number;
    approvedProofs: number;
    changesRequestedProofs: number;
  };
  upcomingTasks: Array<{
    id: string;
    code: string;
    title: string;
    status: string;
    priority: string;
    deadline: string | null;
    project: { id: string; code: string; name: string };
  }>;
  recentWorkLogs: Array<{
    id: string;
    workDate: string;
    workCompleted: string;
    hoursLogged: number | null;
  }>;
}

type TaskFilterTab = 'ALL' | 'TODO' | 'IN_PROGRESS' | 'COMPLETED';

export function DeveloperDashboardPage() {
  const { user, isLeadOrAbove } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TaskFilterTab>('ALL');

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', 'developer'],
    queryFn: () => api.get<DevDashboardResponse>('/dashboard/developer'),
  });

  const { data: tasksData } = useQuery({
    queryKey: ['tasks', 'overview'],
    queryFn: () =>
      api.get<{
        tasks: Array<{
          id: string;
          code: string;
          title: string;
          status: string;
          priority: string;
          deadline: string | null;
          project: { id: string; code: string; name: string };
        }>;
      }>('/tasks?mine=true'),
  });

  if (isLoading) return <LoadingState label="Loading your engineering workspace..." />;
  if (error || !data) return <ErrorState message="Failed to load dashboard metrics." />;

  const { stats, upcomingTasks } = data;
  const allTasks = tasksData?.tasks ?? upcomingTasks;
  const firstName = (user?.fullName || 'Engineer').split(' ')[0];

  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const totalTasks = stats.assignedTasks;
  const completedCount = stats.completedTasks;
  const inProgressCount = stats.inProgressTasks + stats.awaitingReview;
  const todoCount = Math.max(0, totalTasks - completedCount - inProgressCount);
  const completionPct = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;

  const filteredTasks = allTasks.filter((t) => {
    if (tab === 'ALL') return true;
    if (tab === 'TODO') return t.status === 'BACKLOG' || t.status === 'ASSIGNED';
    if (tab === 'IN_PROGRESS')
      return t.status === 'IN_PROGRESS' || t.status === 'UNDER_REVIEW' || t.status === 'CHANGES_REQUESTED';
    if (tab === 'COMPLETED') return t.status === 'COMPLETED';
    return true;
  });

  const donutData =
    totalTasks > 0
      ? [
          { name: 'Completed', value: completedCount, color: '#6347F5' },
          { name: 'In progress', value: inProgressCount, color: '#9E8CFC' },
          { name: 'To do', value: todoCount, color: '#E4E7EC' },
        ]
      : [{ name: 'Empty', value: 1, color: '#E4E7EC' }];

  const statCards = [
    {
      label: 'Total tasks',
      value: totalTasks,
      sub: `Across ${stats.activeProjects} active projects`,
      icon: Layers,
      iconBg: 'bg-[#F4F3FF] text-[#6347F5] dark:bg-violet-500/20 dark:text-violet-300',
    },
    {
      label: 'In progress',
      value: inProgressCount,
      sub: `${stats.awaitingReview} awaiting proof review`,
      icon: Clock,
      iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300',
    },
    {
      label: 'Completed',
      value: completedCount,
      sub: `${completionPct}% of all tasks`,
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300',
    },
    {
      label: 'Due / Blocked',
      value: stats.overdueTasks + stats.blockedTasks,
      sub:
        stats.overdueTasks + stats.blockedTasks > 0
          ? 'Needs your attention'
          : 'All tasks on track',
      icon: Clock,
      iconBg: 'bg-rose-50 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Greeting Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-subtle bg-gradient-to-r from-[#F4F1FF] via-[#EFEAFF] to-[#E6E9FF] dark:from-[#1B1830] dark:via-[#171A2E] dark:to-[#131B2E] p-6 sm:p-8 flex items-center justify-between">
        <div className="space-y-3 relative z-10">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6347F5] dark:text-violet-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{todayLabel}</span>
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-main">
              Welcome back, {firstName}.
            </h1>
            <p className="text-sm text-muted mt-1">
              Here&apos;s what&apos;s happening with your projects today.
            </p>
          </div>
          <div className="pt-1 flex flex-wrap gap-2.5">
            {isLeadOrAbove ? (
              <Button onClick={() => navigate('/admin/tasks')}>
                <Plus className="h-4 w-4" /> New task
              </Button>
            ) : (
              <Button onClick={() => navigate('/work-logs')}>
                <Plus className="h-4 w-4" /> Log daily update
              </Button>
            )}
            <Button variant="outline" onClick={() => navigate('/tasks')}>
              Open board
            </Button>
          </div>
        </div>

        {/* Decorative SVG Checklist */}
        <div className="hidden md:block shrink-0 opacity-90 pr-2">
          <svg width="160" height="120" viewBox="0 0 160 120" fill="none" xmlns="http://www.w3.org/2000/svg">
            <ellipse cx="82" cy="62" rx="68" ry="38" stroke="#C4B5FD" strokeOpacity="0.45" strokeDasharray="4 4" />
            <rect x="34" y="16" width="84" height="90" rx="14" transform="rotate(-6 34 16)" fill="white" fillOpacity="0.92" />
            <circle cx="54" cy="40" r="6" fill="#DDD6FE" />
            <rect x="66" y="36" width="40" height="7" rx="3.5" fill="#E5E7EB" />
            <circle cx="56" cy="60" r="6" fill="#DDD6FE" />
            <rect x="68" y="56" width="34" height="7" rx="3.5" fill="#E5E7EB" />
            <circle cx="58" cy="80" r="6" fill="#DDD6FE" />
            <rect x="70" y="76" width="28" height="7" rx="3.5" fill="#E5E7EB" />
            <rect x="104" y="58" width="34" height="34" rx="10" fill="#6347F5" />
            <path d="M114 75L119 80L129 70" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <Card key={c.label}>
              <CardContent className="p-5 flex items-start gap-4">
                <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${c.iconBg}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted">{c.label}</p>
                  <p className="text-2xl font-bold text-main mt-0.5">{c.value}</p>
                  <p className="text-[11px] text-muted mt-0.5 truncate">{c.sub}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Main 2-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Tasks Card */}
        <Card className="lg:col-span-2 overflow-hidden">
          <div className="p-5 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-main">Tasks</h2>
              <p className="text-xs text-muted">Keep track of what needs to get done.</p>
            </div>
            <Link
              to="/tasks"
              className="text-xs font-medium text-[#6347F5] hover:underline inline-flex items-center gap-1"
            >
              View Kanban <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="px-5 flex items-center gap-5 border-b border-subtle text-xs font-medium">
            {(
              [
                { key: 'ALL', label: 'All tasks' },
                { key: 'TODO', label: 'To do' },
                { key: 'IN_PROGRESS', label: 'In progress' },
                { key: 'COMPLETED', label: 'Completed' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={`pb-3 border-b-2 transition-colors cursor-pointer ${
                  tab === item.key
                    ? 'border-[#6347F5] text-main'
                    : 'border-transparent text-muted hover:text-main'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="p-2 sm:p-4">
            {filteredTasks.length === 0 ? (
              <EmptyState
                title="No tasks in this view"
                description="Assigned tasks and proof-of-work items will appear here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-[11px] text-muted border-b border-subtle">
                      <th className="py-2.5 px-3 font-medium">Task name</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium">Priority</th>
                      <th className="py-2.5 px-3 font-medium">Due date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredTasks.slice(0, 8).map((t) => (
                      <tr key={t.id} className="hover:bg-muted-surface/50 transition-colors">
                        <td className="py-3 px-3">
                          <Link to={`/tasks/${t.id}`} className="block group">
                            <p className="text-sm font-medium text-main group-hover:text-[#6347F5]">
                              {t.title}
                            </p>
                            <div className="mt-1 flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F4F3FF] text-[#6347F5] dark:bg-violet-500/15 dark:text-violet-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#6347F5]" />
                                {t.project.name}
                              </span>
                              <span className="font-mono text-[11px] text-muted">{t.code}</span>
                            </div>
                          </Link>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <StatusBadge value={t.status} />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <PriorityDot priority={t.priority} />
                        </td>
                        <td className="py-3 px-3 text-xs text-muted whitespace-nowrap">
                          {formatDate(t.deadline)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>

        {/* Right: Task Progress Donut + Upcoming */}
        <div className="space-y-6">
          <Card>
            <CardContent className="p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-main">Task progress</h2>
                <p className="text-xs text-muted">Across all your projects</p>
              </div>

              <div className="relative h-44 flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      innerRadius={54}
                      outerRadius={72}
                      strokeWidth={0}
                      startAngle={90}
                      endAngle={-270}
                    >
                      {donutData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-bold text-main">{completionPct}%</span>
                  <span className="text-[11px] text-muted">Completed</span>
                </div>
              </div>

              <div className="space-y-2 text-xs pt-1">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-muted">
                    <span className="h-2 w-2 rounded-full bg-[#6347F5]" /> Completed
                  </span>
                  <span className="font-semibold text-main">{completedCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-muted">
                    <span className="h-2 w-2 rounded-full bg-[#9E8CFC]" /> In progress
                  </span>
                  <span className="font-semibold text-main">{inProgressCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-muted">
                    <span className="h-2 w-2 rounded-full bg-[#E4E7EC]" /> To do
                  </span>
                  <span className="font-semibold text-main">{todoCount}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-main">Upcoming</h2>
                <Link to="/tasks" className="text-xs font-medium text-[#6347F5] hover:underline">
                  View all →
                </Link>
              </div>

              {upcomingTasks.length === 0 ? (
                <p className="text-xs text-muted py-4 text-center">No upcoming deadlines.</p>
              ) : (
                <div className="space-y-2.5">
                  {upcomingTasks.slice(0, 4).map((t) => (
                    <Link
                      key={t.id}
                      to={`/tasks/${t.id}`}
                      className="flex items-start gap-3 p-2.5 rounded-xl bg-app border border-subtle hover:border-[#6347F5]/40 transition-colors"
                    >
                      <div className="h-7 w-7 rounded-lg bg-[#F4F3FF] text-[#6347F5] dark:bg-violet-500/15 dark:text-violet-300 flex items-center justify-center shrink-0 mt-0.5">
                        <Layers className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-main truncate">{t.title}</p>
                        <p className="text-[11px] text-muted mt-0.5">
                          {t.deadline ? formatDate(t.deadline) : 'No deadline'} · {t.code}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
