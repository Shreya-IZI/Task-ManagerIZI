import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardHeader, Input, Select } from '@/components/ui/primitives';
import { EmptyState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function DailySodEodPage() {
  const [typeFilter, setTypeFilter] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [userId, setUserId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => api.get<{ departments: any[] }>('/users/meta/departments'),
  });

  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ projects: any[] }>('/projects'),
  });

  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<{ users: any[] }>('/users'),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['work-updates', 'admin', typeFilter, departmentId, projectId, userId, dateFrom, dateTo],
    queryFn: () => {
      const p = new URLSearchParams();
      if (typeFilter) p.set('type', typeFilter);
      if (departmentId) p.set('departmentId', departmentId);
      if (projectId) p.set('projectId', projectId);
      if (userId) p.set('userId', userId);
      if (dateFrom) p.set('from', dateFrom);
      if (dateTo) p.set('to', dateTo);
      return api.get<{ updates: any[] }>(`/work-updates?${p.toString()}`);
    },
  });

  const updates = data?.updates ?? [];
  const departments = deptData?.departments ?? [];
  const projects = projectsData?.projects ?? [];
  const users = usersData?.users ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Daily SOD &amp; EOD Attendance</h1>
        <p className="text-xs text-muted">
          Track employee Start of Day (office entry) and End of Day (office exit) updates across teams and projects
        </p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All (SOD &amp; EOD)</option>
            <option value="SOD">SOD (Enter Office)</option>
            <option value="EOD">EOD (Leave Office)</option>
          </Select>

          <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">All Teams</option>
            {departments.map((d: any) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>

          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">All Projects</option>
            {projects.map((p: any) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </Select>

          <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">All Employees</option>
            {users.map((u: any) => (
              <option key={u.id} value={u.id}>
                {u.fullName} ({u.employeeId})
              </option>
            ))}
          </Select>

          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="From Date"
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="To Date"
          />
        </CardContent>
      </Card>

      {isLoading ? (
        <LoadingState label="Loading daily SOD & EOD logs..." />
      ) : updates.length === 0 ? (
        <EmptyState
          title="No SOD or EOD updates found"
          description="Try clearing the filters or wait for team members to submit their daily SOD/EOD."
        />
      ) : (
        <div className="space-y-3">
          {updates.map((u: any) => {
            const type = u.updateType || 'EOD';
            return (
              <Card key={u.id}>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <StatusBadge value={type === 'SOD' ? 'ACTIVE' : 'UNDER_REVIEW'} />
                    <span className="font-mono text-xs font-bold">{type}</span>
                    <strong className="text-main">{u.user.fullName}</strong>
                    <span className="text-xs text-muted font-mono">({u.user.employeeId})</span>
                    {u.user.department && (
                      <span className="text-xs px-2 py-0.5 rounded bg-panel border border-subtle text-muted">
                        {u.user.department.name}
                      </span>
                    )}
                    {u.project && (
                      <span className="text-xs px-2 py-0.5 rounded bg-panel border border-subtle text-blue-400 font-mono">
                        {u.project.code} — {u.project.name}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted">
                    {u.hoursLogged !== null && u.hoursLogged !== undefined && (
                      <span className="font-medium text-main">{u.hoursLogged}h</span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {u.checkInAt
                        ? `In: ${formatDateTime(u.checkInAt)}`
                        : u.checkOutAt
                          ? `Out: ${formatDateTime(u.checkOutAt)}`
                          : formatDate(u.workDate)}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {u.sodPlan && (
                    <div className="md:col-span-2">
                      <span className="text-muted font-semibold uppercase block mb-1">
                        Start of Day Plan
                      </span>
                      <p className="text-main whitespace-pre-wrap">{u.sodPlan}</p>
                    </div>
                  )}
                  {u.workCompleted && (
                    <div>
                      <span className="text-muted font-semibold uppercase block mb-1">
                        Work Completed
                      </span>
                      <p className="text-main whitespace-pre-wrap">{u.workCompleted}</p>
                    </div>
                  )}
                  {u.changesImplemented && (
                    <div>
                      <span className="text-muted font-semibold uppercase block mb-1">
                        Changes Implemented
                      </span>
                      <p className="text-main whitespace-pre-wrap">{u.changesImplemented}</p>
                    </div>
                  )}
                  {u.blockers && (
                    <div className="text-amber-400">
                      <span className="font-semibold uppercase block mb-1">Blockers</span>
                      <p>{u.blockers}</p>
                    </div>
                  )}
                  {u.nextDayPlan && (
                    <div>
                      <span className="text-muted font-semibold uppercase block mb-1">
                        Next Day Plan
                      </span>
                      <p className="text-main">{u.nextDayPlan}</p>
                    </div>
                  )}
                  {u.taskIds?.length > 0 && (
                    <div className="md:col-span-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-muted font-semibold uppercase">Tasks:</span>
                      {u.taskIds.map((tid: string) => (
                        <span
                          key={tid}
                          className="px-2 py-0.5 rounded bg-panel border border-subtle font-mono text-blue-400"
                        >
                          {tid}
                        </span>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
