import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, LogIn, LogOut } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/utils';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function WorkLogsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [openType, setOpenType] = useState<'SOD' | 'EOD' | null>(null);
  const [workDate, setWorkDate] = useState(todayStr);
  const [projectId, setProjectId] = useState('');
  const [taskIdsText, setTaskIdsText] = useState('');
  const [sodPlan, setSodPlan] = useState('');
  const [workCompleted, setWorkCompleted] = useState('');
  const [changesImplemented, setChangesImplemented] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextDayPlan, setNextDayPlan] = useState('');
  const [hoursLogged, setHoursLogged] = useState('8');
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [typeFilter, setTypeFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Unfiltered today's check to determine SOD -> EOD gating
  const { data: todayData } = useQuery({
    queryKey: ['work-updates', 'today', user?.id, todayStr],
    queryFn: () =>
      api.get<{ updates: any[] }>(
        `/work-updates?userId=${user?.id ?? ''}&from=${todayStr}&to=${todayStr}`
      ),
    enabled: Boolean(user?.id),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['work-updates', typeFilter, projectFilter, dateFrom, dateTo],
    queryFn: () => {
      const p = new URLSearchParams();
      if (typeFilter) p.set('type', typeFilter);
      if (projectFilter) p.set('projectId', projectFilter);
      if (dateFrom) p.set('from', dateFrom);
      if (dateTo) p.set('to', dateTo);
      return api.get<{ updates: any[] }>(`/work-updates?${p.toString()}`);
    },
  });

  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ projects: any[] }>('/projects'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/work-updates', {
        updateType: openType || 'EOD',
        workDate,
        projectId: projectId || null,
        taskIds: taskIdsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        ...(openType === 'SOD'
          ? { sodPlan }
          : {
              workCompleted,
              changesImplemented: changesImplemented || null,
              blockers: blockers || null,
              nextDayPlan: nextDayPlan || null,
              hoursLogged: hoursLogged ? Number(hoursLogged) : null,
            }),
      }),
    onSuccess: () => {
      setOpenType(null);
      setSodPlan('');
      setWorkCompleted('');
      setChangesImplemented('');
      setBlockers('');
      setNextDayPlan('');
      setTaskIdsText('');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['work-updates'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to submit update'),
  });

  const updates = data?.updates ?? [];
  const projects = projectsData?.projects ?? [];

  const todayMine = (todayData?.updates ?? []).filter((u: any) => u.userId === user?.id);
  const hasTodaySod = todayMine.some((u: any) => u.updateType === 'SOD');
  const hasTodayEod = todayMine.some((u: any) => u.updateType === 'EOD');

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Daily SOD &amp; EOD Attendance Logs</h1>
          <p className="text-xs text-muted">
            Submit Start of Day (SOD) when entering office; End of Day (EOD) unlocks after SOD is submitted
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!hasTodaySod ? (
            <Button
              variant="success"
              onClick={() => {
                setError(null);
                setWorkDate(todayStr);
                setOpenType('SOD');
              }}
            >
              <LogIn className="h-4 w-4" /> Enter Office (SOD)
            </Button>
          ) : !hasTodayEod ? (
            <>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-medium text-emerald-600 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Today&apos;s SOD Submitted
              </span>
              <Button
                onClick={() => {
                  setError(null);
                  setWorkDate(todayStr);
                  setOpenType('EOD');
                }}
              >
                <LogOut className="h-4 w-4" /> Leave Office (EOD)
              </Button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs font-medium text-blue-600 dark:text-blue-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> Today&apos;s SOD &amp; EOD Completed
            </span>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All (SOD &amp; EOD)</option>
            <option value="SOD">SOD (Enter Office)</option>
            <option value="EOD">EOD (Leave Office)</option>
          </Select>

          <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
            <option value="">All Projects</option>
            {projects.map((p: any) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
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
          title="No SOD or EOD updates logged yet"
          description="Submit your Start of Day (SOD) when you enter office; End of Day (EOD) will appear once SOD is submitted."
        />
      ) : (
        <div className="space-y-4">
          {updates.map((u) => {
            const type = u.updateType || 'EOD';
            return (
              <Card key={u.id}>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <StatusBadge value={type === 'SOD' ? 'ACTIVE' : 'UNDER_REVIEW'} />
                    <span className="font-mono text-xs font-bold">{type}</span>
                    <strong className="text-main">{u.user.fullName}</strong>
                    <span className="text-xs text-muted">({u.user.employeeId})</span>
                    {u.project && (
                      <span className="text-xs px-2 py-0.5 rounded bg-panel border border-subtle text-blue-400 font-mono">
                        {u.project.code} — {u.project.name}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted">
                    {u.hoursLogged !== null && u.hoursLogged !== undefined && (
                      <span>{u.hoursLogged}h logged</span>
                    )}
                    <span>
                      {u.checkInAt
                        ? `Check-in: ${formatDateTime(u.checkInAt)}`
                        : u.checkOutAt
                          ? `Check-out: ${formatDateTime(u.checkOutAt)}`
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
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(openType)}
        onClose={() => setOpenType(null)}
        title={openType === 'SOD' ? 'Enter Office — Start of Day (SOD)' : 'Leave Office — End of Day (EOD)'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted">Date</label>
              <Input type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} required />
            </div>
            <div>
              <label className="text-xs text-muted">Project (optional)</label>
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">General / All Projects</option>
                {projects.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <label className="text-xs text-muted">Task IDs (comma-separated, optional)</label>
            <Input
              placeholder="e.g. PRJ-001-101, SASD-101"
              value={taskIdsText}
              onChange={(e) => setTaskIdsText(e.target.value)}
            />
          </div>

          {openType === 'SOD' ? (
            <div>
              <label className="text-xs text-muted">Today&apos;s Plan / Goals (SOD)</label>
              <Textarea
                rows={3}
                required
                placeholder="What tasks and goals are you working on today?"
                value={sodPlan}
                onChange={(e) => setSodPlan(e.target.value)}
              />
            </div>
          ) : (
            <>
              <div>
                <label className="text-xs text-muted">Hours Logged</label>
                <Input
                  type="number"
                  step="0.5"
                  value={hoursLogged}
                  onChange={(e) => setHoursLogged(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-muted">Work Completed</label>
                <Textarea
                  rows={2}
                  required
                  value={workCompleted}
                  onChange={(e) => setWorkCompleted(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-muted">Changes Implemented (optional)</label>
                <Textarea
                  rows={2}
                  value={changesImplemented}
                  onChange={(e) => setChangesImplemented(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-muted">Blockers (optional)</label>
                <Input value={blockers} onChange={(e) => setBlockers(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted">Next Working Day Plan (optional)</label>
                <Textarea
                  rows={2}
                  value={nextDayPlan}
                  onChange={(e) => setNextDayPlan(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpenType(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {openType === 'SOD' ? 'Submit SOD Check-In' : 'Submit EOD Check-Out'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
