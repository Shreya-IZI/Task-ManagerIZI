import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, Select } from '@/components/ui/primitives';
import { EmptyState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function TeamWorkloadPage() {
  const [deptFilter, setDeptFilter] = useState('');

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => api.get<{ departments: any[] }>('/users/meta/departments'),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'workload'],
    queryFn: () => api.get<{ workload: any[] }>('/analytics/workload'),
  });

  const rows = (data?.workload ?? []).filter(
    (u) => !deptFilter || u.department?.id === deptFilter
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-500" /> Team Workload &amp; Capacity
          </h1>
          <p className="text-xs text-muted">
            Monitor active, in-progress, and overdue tasks per team member to balance capacity
          </p>
        </div>
        <Select className="w-48" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
          <option value="">All Teams</option>
          {(deptData?.departments ?? []).map((d: any) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <LoadingState label="Calculating team workload..." />
      ) : rows.length === 0 ? (
        <EmptyState title="No team members found" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rows.map((u) => {
            const loadPct = Math.min(100, Math.round((u.activeCount / 5) * 100));
            const loadColor =
              u.activeCount >= 5
                ? 'bg-rose-500'
                : u.activeCount >= 3
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
            return (
              <Card key={u.id}>
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-main">{u.fullName}</p>
                      <p className="text-xs text-muted font-mono">
                        {u.employeeId}
                        {u.department ? ` · ${u.department.name}` : ''}
                      </p>
                    </div>
                    <StatusBadge value={u.availabilityStatus || 'AVAILABLE'} />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted">Active Capacity</span>
                      <span className="font-semibold text-main">
                        {u.activeCount} active ({u.estimatedHours}h est.)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-panel overflow-hidden border border-subtle">
                      <div className={`h-full ${loadColor} transition-all`} style={{ width: `${loadPct}%` }} />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
                    <div className="p-2 rounded-lg bg-panel border border-subtle">
                      <span className="block font-bold text-main text-sm">{u.inProgressCount}</span>
                      <span className="text-muted">In Progress</span>
                    </div>
                    <div className="p-2 rounded-lg bg-panel border border-subtle">
                      <span
                        className={`block font-bold text-sm ${
                          u.overdueCount > 0 ? 'text-rose-500' : 'text-main'
                        }`}
                      >
                        {u.overdueCount}
                      </span>
                      <span className="text-muted">Overdue</span>
                    </div>
                    <div className="p-2 rounded-lg bg-panel border border-subtle">
                      <span className="block font-bold text-emerald-500 text-sm">{u.completedCount}</span>
                      <span className="text-muted">Completed</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
