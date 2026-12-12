import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  FolderKanban,
  ListTodo,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/primitives';
import { ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function AdminDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: () => api.get<any>('/dashboard/admin'),
  });

  const { data: rdDash } = useQuery({
    queryKey: ['rd', 'dashboard'],
    queryFn: () => api.get<any>('/rd/dashboard'),
  });

  if (isLoading) return <LoadingState label="Loading admin control plane..." />;
  if (error || !data) return <ErrorState message="Failed to load admin statistics." />;

  const { stats, statusBreakdown, recentActivities } = data;

  const cards = [
    { label: 'Total Employees', value: stats.totalEmployees, icon: Users, color: 'text-blue-400' },
    { label: 'Active Users', value: stats.activeUsers, icon: UserCheck, color: 'text-emerald-400' },
    { label: 'Inactive Users', value: stats.inactiveUsers, icon: UserX, color: 'text-slate-400' },
    { label: 'Total Projects', value: stats.totalProjects, icon: FolderKanban, color: 'text-indigo-400' },
    { label: 'Active Projects', value: stats.activeProjects, icon: FolderKanban, color: 'text-blue-400' },
    { label: 'Total Tasks', value: stats.totalTasks, icon: ListTodo, color: 'text-slate-200' },
    { label: 'Completed Tasks', value: stats.completedTasks, icon: CheckCircle2, color: 'text-emerald-400' },
    { label: 'Pending Tasks', value: stats.pendingTasks, icon: ListTodo, color: 'text-amber-400' },
    { label: 'Overdue Tasks', value: stats.overdueTasks, icon: AlertTriangle, color: 'text-red-400' },
    { label: 'Proofs Awaiting Review', value: stats.proofsAwaitingReview, icon: ShieldCheck, color: 'text-amber-400' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Admin Control Plane</h1>
        <p className="text-xs text-muted">Organisation-wide engineering metrics, proof reviews, and accountability</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Card key={c.label}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted">{c.label}</span>
                  <Icon className={`h-4 w-4 ${c.color}`} />
                </div>
                <p className="text-2xl font-bold mt-2">{c.value}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <h2 className="text-sm font-semibold">Task Distribution by Status</h2>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusBreakdown}>
                <XAxis
                  dataKey="status"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  tickFormatter={(v) => v.replace(/_/g, ' ')}
                />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#17212C',
                    borderColor: '#1e293b',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" fill="#3B82F6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Recent Audit Events</h2>
          </CardHeader>
          <CardContent className="space-y-3 max-h-72 overflow-y-auto">
            {recentActivities.map((a: any) => (
              <div key={a.id} className="text-xs p-2.5 rounded-lg bg-panel border border-subtle">
                <div className="flex items-center justify-between">
                  <StatusBadge value={a.action} />
                  <span className="text-muted">{formatDateTime(a.createdAt)}</span>
                </div>
                <p className="text-muted mt-1">
                  {a.user?.fullName || 'System'} · {a.entityType}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Automatic R&D Management Dashboard: Projects Health, Overdue, Blockers & Demos */}
      {rdDash && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Projects Health (Auto)</h2>
              <Link to="/admin/projects" className="text-xs text-blue-500 hover:underline">View Projects →</Link>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {(rdDash.projects ?? []).length === 0 ? (
                <p className="text-muted">No projects yet.</p>
              ) : (
                rdDash.projects.map((p: any) => (
                  <Link
                    key={p.id}
                    to={`/admin/projects/${p.id}`}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-panel border border-subtle hover:border-blue-500/40"
                  >
                    <div>
                      <span className="font-mono text-blue-500 mr-2">{p.code}</span>
                      <span className="font-semibold text-main">{p.name}</span>
                      <span className="text-muted ml-2">TRL {p.trl} · {p.progressPercent}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {p.overdueCount > 0 && <span className="text-rose-500 font-semibold">{p.overdueCount} overdue</span>}
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          p.health === 'RED'
                            ? 'bg-rose-500/15 text-rose-500'
                            : p.health === 'AMBER'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-emerald-500/15 text-emerald-500'
                        }`}
                      >
                        {p.health}
                      </span>
                    </div>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Open Blockers &amp; Overdue Work</h2>
              <Link to="/admin/engineering" className="text-xs text-blue-500 hover:underline">R&amp;D Sheets →</Link>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <p className="font-semibold text-muted uppercase text-[10px] mb-1">
                  Open Blockers ({rdDash.openBlockers?.length ?? 0})
                </p>
                {(rdDash.openBlockers ?? []).slice(0, 4).map((b: any) => (
                  <div key={b.id} className="p-2 rounded bg-panel border border-subtle mb-1 flex justify-between">
                    <span className="font-medium text-main">{b.title}</span>
                    <span className="text-amber-500 font-mono">{b.category}</span>
                  </div>
                ))}
                {(rdDash.openBlockers ?? []).length === 0 && <p className="text-muted">No open blockers.</p>}
              </div>

              <div>
                <p className="font-semibold text-muted uppercase text-[10px] mb-1">
                  Overdue Tasks ({rdDash.overdueTasks?.length ?? 0})
                </p>
                {(rdDash.overdueTasks ?? []).slice(0, 4).map((t: any) => (
                  <Link key={t.id} to={`/admin/tasks/${t.id}`} className="p-2 rounded bg-panel border border-subtle mb-1 flex justify-between hover:border-rose-500/40">
                    <span className="font-medium text-main"><span className="font-mono text-blue-500 mr-1">{t.code}</span> {t.title}</span>
                    <span className="text-rose-500">Overdue</span>
                  </Link>
                ))}
                {(rdDash.overdueTasks ?? []).length === 0 && <p className="text-muted">No overdue tasks.</p>}
              </div>

              <div>
                <p className="font-semibold text-muted uppercase text-[10px] mb-1">
                  Recent Demos ({rdDash.demoFollowUps?.length ?? 0})
                </p>
                {(rdDash.demoFollowUps ?? []).slice(0, 3).map((d: any) => (
                  <div key={d.id} className="p-2 rounded bg-panel border border-subtle mb-1 flex justify-between">
                    <span className="font-medium text-main">{d.title}</span>
                    <StatusBadge value={d.outcome === 'MET' || d.outcome === 'PASS' ? 'COMPLETED' : 'UNDER_REVIEW'} />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
