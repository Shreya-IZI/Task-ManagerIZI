import { useQuery } from '@tanstack/react-query';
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
    </div>
  );
}
