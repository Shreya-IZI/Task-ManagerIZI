import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Inbox, ListChecks, Sliders } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button, Card, CardContent, CardHeader, Input, Select, Textarea } from '@/components/ui/primitives';
import { ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

type SubTab = 'summary' | 'discipline' | 'requests' | 'lists';

export function TeamSummaryDisciplinePage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<SubTab>('summary');
  const [reqTitle, setReqTitle] = useState('');
  const [reqDesc, setReqDesc] = useState('');
  const [reqPriority, setReqPriority] = useState('MEDIUM');
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});

  const [dueSoonDays, setDueSoonDays] = useState('3');
  const [amberThresh, setAmberThresh] = useState('1');
  const [redThresh, setRedThresh] = useState('3');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: summaryData, isLoading: sumLoading } = useQuery({
    queryKey: ['rd', 'team-summary'],
    queryFn: () => api.get<{ summary: any[] }>('/rd/team-summary'),
    enabled: tab === 'summary',
  });

  const { data: discData, isLoading: discLoading } = useQuery({
    queryKey: ['rd', 'report-discipline'],
    queryFn: () => api.get<{ expectedDays: number; discipline: any[] }>('/rd/report-discipline'),
    enabled: tab === 'discipline',
  });

  const { data: reqsData, isLoading: reqsLoading } = useQuery({
    queryKey: ['rd', 'requests'],
    queryFn: () => api.get<{ requests: any[] }>('/rd/requests'),
    enabled: tab === 'requests',
  });

  const { data: listsData } = useQuery({
    queryKey: ['rd', 'lists'],
    queryFn: () => api.get<{ thresholds: any; people: any[]; departments: any[] }>('/rd/lists'),
    enabled: tab === 'lists',
  });

  useEffect(() => {
    if (listsData?.thresholds) {
      setDueSoonDays(String(listsData.thresholds.dueSoonDays ?? 3));
      setAmberThresh(String(listsData.thresholds.amberOverdueThreshold ?? 1));
      setRedThresh(String(listsData.thresholds.redOverdueThreshold ?? 3));
    }
  }, [listsData]);

  const createReqMutation = useMutation({
    mutationFn: () =>
      api.post('/rd/requests', { title: reqTitle, description: reqDesc, priority: reqPriority }),
    onSuccess: () => {
      setReqTitle('');
      setReqDesc('');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['rd', 'requests'] });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed to submit request'),
  });

  const decideReqMutation = useMutation({
    mutationFn: ({ id, decision, decisionNote }: { id: string; decision: string; decisionNote?: string }) =>
      api.patch(`/rd/requests/${id}`, { decision, decisionNote }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rd', 'requests'] }),
  });

  const saveListsMutation = useMutation({
    mutationFn: () =>
      api.put('/rd/lists', {
        dueSoonDays: Number(dueSoonDays),
        amberOverdueThreshold: Number(amberThresh),
        redOverdueThreshold: Number(redThresh),
      }),
    onSuccess: () => {
      setSavedMsg('Thresholds updated.');
      queryClient.invalidateQueries({ queryKey: ['rd'] });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed to update settings'),
  });

  const tabs: Array<{ key: SubTab; label: string; icon: any }> = [
    { key: 'summary', label: 'Team Summary', icon: ListChecks },
    { key: 'discipline', label: 'Report Discipline', icon: CalendarCheck },
    { key: 'requests', label: 'R&D Requests', icon: Inbox },
    { key: 'lists', label: 'Lists & Thresholds', icon: Sliders },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Team Summary, Discipline &amp; R&amp;D Requests</h1>
        <p className="text-xs text-muted">
          Automatic per-person workload summary, weekly SOD/EOD discipline, R&amp;D requests, and threshold settings
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-subtle pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => { setError(null); setSavedMsg(null); setTab(t.key); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
                tab === t.key ? 'bg-[#6347F5] text-white' : 'bg-panel border border-subtle text-muted hover:text-main'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {error && <ErrorState message={error} />}
      {savedMsg && <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-xs">{savedMsg}</div>}

      {/* 1. TEAM SUMMARY */}
      {tab === 'summary' && (
        sumLoading ? <LoadingState label="Computing team summary..." /> : (
          <Card className="overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-panel border-b border-subtle text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Person</th>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3">Open Tasks</th>
                  <th className="px-4 py-3">Overdue</th>
                  <th className="px-4 py-3">Due This Week</th>
                  <th className="px-4 py-3">Last Daily Update</th>
                  <th className="px-4 py-3">Days Since Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(summaryData?.summary ?? []).map((u: any) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium">{u.fullName} <span className="font-mono text-muted">({u.employeeId})</span></td>
                    <td className="px-4 py-3 text-muted">{u.department}</td>
                    <td className="px-4 py-3 font-semibold">{u.openTasks}</td>
                    <td className={`px-4 py-3 font-semibold ${u.overdueTasks > 0 ? 'text-rose-500' : ''}`}>{u.overdueTasks}</td>
                    <td className="px-4 py-3">{u.dueThisWeek}</td>
                    <td className="px-4 py-3 text-muted">{u.lastUpdateDate ? formatDate(u.lastUpdateDate) : 'Never'}</td>
                    <td className={`px-4 py-3 font-mono ${u.daysSinceLastUpdate === null || u.daysSinceLastUpdate > 2 ? 'text-amber-500 font-bold' : 'text-emerald-500'}`}>
                      {u.daysSinceLastUpdate === null ? '—' : `${u.daysSinceLastUpdate}d`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}

      {/* 2. REPORT DISCIPLINE */}
      {tab === 'discipline' && (
        discLoading ? <LoadingState label="Checking weekly SOD/EOD discipline..." /> : (
          <Card className="overflow-hidden">
            <CardHeader className="py-3">
              <p className="text-xs text-muted">Expected working days this week so far: <strong>{discData?.expectedDays ?? 0}</strong></p>
            </CardHeader>
            <table className="w-full text-left text-xs">
              <thead className="bg-panel border-b border-subtle text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Person</th>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3">SOD Submitted</th>
                  <th className="px-4 py-3">Missing SOD</th>
                  <th className="px-4 py-3">EOD Submitted</th>
                  <th className="px-4 py-3">Missing EOD</th>
                  <th className="px-4 py-3">Escalation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(discData?.discipline ?? []).map((d: any) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-medium">{d.fullName} <span className="font-mono text-muted">({d.employeeId})</span></td>
                    <td className="px-4 py-3 text-muted">{d.department}</td>
                    <td className="px-4 py-3 text-emerald-500 font-semibold">{d.sodSubmitted} / {d.expectedDays}</td>
                    <td className={`px-4 py-3 font-bold ${d.missingSod > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>{d.missingSod}</td>
                    <td className="px-4 py-3 text-blue-500 font-semibold">{d.eodSubmitted} / {d.expectedDays}</td>
                    <td className={`px-4 py-3 font-bold ${d.missingEod > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>{d.missingEod}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          d.escalation === 'Referred to HR'
                            ? 'bg-rose-500/15 text-rose-500'
                            : d.escalation === 'Half Day' || d.escalation === 'Warning'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-emerald-500/15 text-emerald-500'
                        }`}
                      >
                        {d.escalation || 'OK'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      )}

      {/* 3. R&D REQUESTS */}
      {tab === 'requests' && (
        <div className="space-y-4">
          <Card>
            <CardContent className="p-4">
              <form onSubmit={(e) => { e.preventDefault(); createReqMutation.mutate(); }} className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <Input className="sm:col-span-3" placeholder="New R&D Request Title" required value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} />
                  <Select value={reqPriority} onChange={(e) => setReqPriority(e.target.value)}>
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </Select>
                </div>
                <div className="flex gap-2">
                  <Textarea rows={2} className="flex-1" placeholder="Details of the ask to R&D..." required value={reqDesc} onChange={(e) => setReqDesc(e.target.value)} />
                  <Button type="submit" disabled={createReqMutation.isPending}>Submit Request</Button>
                </div>
              </form>
            </CardContent>
          </Card>
          {reqsLoading ? <LoadingState label="Loading R&D requests..." /> : (
            <div className="space-y-3">
              {(reqsData?.requests ?? []).map((r: any) => (
                <Card key={r.id}>
                  <CardContent className="p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-sm text-main">{r.title}</strong>
                        <span className="text-muted ml-2">by {r.requester?.fullName || 'User'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge value={r.priority} />
                        <StatusBadge value={r.decision === 'APPROVED' ? 'COMPLETED' : r.decision === 'REJECTED' ? 'BLOCKED' : 'UNDER_REVIEW'} />
                      </div>
                    </div>
                    <p className="text-main">{r.description}</p>
                    {r.decisionNote && <p className="text-muted">Decision Note: <span className="text-main">{r.decisionNote}</span></p>}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Input
                        className="flex-1 text-xs"
                        placeholder="Decision note..."
                        value={decisionNotes[r.id] ?? ''}
                        onChange={(e) => setDecisionNotes((p) => ({ ...p, [r.id]: e.target.value }))}
                      />
                      <Button size="sm" variant="success" onClick={() => decideReqMutation.mutate({ id: r.id, decision: 'APPROVED', decisionNote: decisionNotes[r.id] })}>Approve</Button>
                      <Button size="sm" variant="outline" onClick={() => decideReqMutation.mutate({ id: r.id, decision: 'DEFERRED', decisionNote: decisionNotes[r.id] })}>Defer</Button>
                      <Button size="sm" variant="danger" onClick={() => decideReqMutation.mutate({ id: r.id, decision: 'REJECTED', decisionNote: decisionNotes[r.id] })}>Reject</Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. LISTS & THRESHOLDS */}
      {tab === 'lists' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader><h2 className="text-sm font-semibold">Health &amp; Due-Soon Thresholds</h2></CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <label className="text-muted block mb-1">Due-Soon Window (days)</label>
                <Input type="number" min={1} max={30} value={dueSoonDays} onChange={(e) => setDueSoonDays(e.target.value)} />
              </div>
              <div>
                <label className="text-muted block mb-1">AMBER Health Threshold (overdue tasks ≥)</label>
                <Input type="number" min={1} max={20} value={amberThresh} onChange={(e) => setAmberThresh(e.target.value)} />
              </div>
              <div>
                <label className="text-muted block mb-1">RED Health Threshold (overdue tasks ≥)</label>
                <Input type="number" min={1} max={50} value={redThresh} onChange={(e) => setRedThresh(e.target.value)} />
              </div>
              <Button onClick={() => saveListsMutation.mutate()} disabled={saveListsMutation.isPending}>Save Thresholds</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><h2 className="text-sm font-semibold">People &amp; Teams Directory</h2></CardHeader>
            <CardContent className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {(listsData?.people ?? []).map((p: any) => (
                <div key={p.id} className="flex justify-between p-2 rounded bg-panel border border-subtle">
                  <span className="font-medium">{p.fullName} ({p.employeeId})</span>
                  <span className="text-muted">{p.department?.name || 'No Team'}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
