import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button, Card, CardContent, CardHeader, Input, Modal, Textarea } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/StateViews';

export function WorkLogsPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [workDate, setWorkDate] = useState(new Date().toISOString().slice(0, 10));
  const [taskIdsText, setTaskIdsText] = useState('');
  const [workCompleted, setWorkCompleted] = useState('');
  const [changesImplemented, setChangesImplemented] = useState('');
  const [problemsEncountered, setProblemsEncountered] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextDayPlan, setNextDayPlan] = useState('');
  const [hoursLogged, setHoursLogged] = useState('8');
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['work-updates'],
    queryFn: () => api.get<{ updates: any[] }>('/work-updates'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/work-updates', {
        workDate,
        taskIds: taskIdsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        workCompleted,
        changesImplemented,
        problemsEncountered: problemsEncountered || null,
        blockers: blockers || null,
        nextDayPlan,
        hoursLogged: hoursLogged ? Number(hoursLogged) : null,
      }),
    onSuccess: () => {
      setOpen(false);
      setWorkCompleted('');
      setChangesImplemented('');
      setProblemsEncountered('');
      setBlockers('');
      setNextDayPlan('');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['work-updates'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to submit work log'),
  });

  if (isLoading) return <LoadingState label="Loading daily work logs..." />;

  const updates = data?.updates ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Daily Work Logs</h1>
          <p className="text-xs text-muted">Document completed work, blockers, and next-day plans</p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Submit Daily Update
        </Button>
      </div>

      {updates.length === 0 ? (
        <EmptyState
          title="No work updates logged yet"
          description="Submit your end-of-day engineering summary."
        />
      ) : (
        <div className="space-y-4">
          {updates.map((u) => (
            <Card key={u.id}>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="flex items-center gap-2 text-sm">
                  <strong className="text-main">{u.user.fullName}</strong>
                  <span className="text-xs text-muted">({u.user.employeeId})</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted">
                  {u.hoursLogged !== null && <span>{u.hoursLogged}h logged</span>}
                  <span>{formatDate(u.workDate)}</span>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-muted font-semibold uppercase block mb-1">Work Completed</span>
                  <p className="text-main whitespace-pre-wrap">{u.workCompleted}</p>
                </div>
                <div>
                  <span className="text-muted font-semibold uppercase block mb-1">Changes Implemented</span>
                  <p className="text-main whitespace-pre-wrap">{u.changesImplemented}</p>
                </div>
                {u.blockers && (
                  <div className="text-amber-400">
                    <span className="font-semibold uppercase block mb-1">Blockers</span>
                    <p>{u.blockers}</p>
                  </div>
                )}
                <div>
                  <span className="text-muted font-semibold uppercase block mb-1">Next Day Plan</span>
                  <p className="text-main">{u.nextDayPlan}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Submit Daily Work Update">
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
              <label className="text-xs text-muted">Hours Logged</label>
              <Input type="number" step="0.5" value={hoursLogged} onChange={(e) => setHoursLogged(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted">Task Codes (comma-separated)</label>
            <Input placeholder="GCS-101, GCS-104" value={taskIdsText} onChange={(e) => setTaskIdsText(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-muted">Work Completed</label>
            <Textarea rows={2} required value={workCompleted} onChange={(e) => setWorkCompleted(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-muted">Changes Implemented</label>
            <Textarea rows={2} required value={changesImplemented} onChange={(e) => setChangesImplemented(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-muted">Blockers (optional)</label>
            <Input value={blockers} onChange={(e) => setBlockers(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-muted">Next Working Day Plan</label>
            <Textarea rows={2} required value={nextDayPlan} onChange={(e) => setNextDayPlan(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Submit Update</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
