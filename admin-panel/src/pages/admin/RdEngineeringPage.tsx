import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  FlaskConical,
  GitCommit,
  Plus,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button, Card, CardContent, CardHeader, Input, Select, Textarea } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

type TabKey =
  | 'blockers'
  | 'requirements'
  | 'tests'
  | 'calculations'
  | 'weight'
  | 'components'
  | 'stages'
  | 'risks';

export function RdEngineeringPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('blockers');
  const [projectId, setProjectId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: projData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ projects: any[] }>('/projects'),
  });
  const projects = projData?.projects ?? [];
  const activeProjectId = projectId || projects[0]?.id || '';

  // Tab states
  const [blockerTitle, setBlockerTitle] = useState('');
  const [blockerCat, setBlockerCat] = useState('PROCUREMENT');

  const [reqCode, setReqCode] = useState('');
  const [reqTitle, setReqTitle] = useState('');
  const [reqMetric, setReqMetric] = useState('');
  const [reqTarget, setReqTarget] = useState('');
  const [reqUnit, setReqUnit] = useState('');

  const [tdType, setTdType] = useState<'TEST' | 'DEMO'>('TEST');
  const [tdUnit, setTdUnit] = useState('');
  const [tdReqId, setTdReqId] = useState('');
  const [tdTitle, setTdTitle] = useState('');
  const [tdTarget, setTdTarget] = useState('');
  const [tdActual, setTdActual] = useState('');
  const [tdOutcome, setTdOutcome] = useState<'PLANNED' | 'MET' | 'NOT_MET' | 'PASS' | 'FAIL' | 'FOLLOW_UP'>('PLANNED');
  const [tdNote, setTdNote] = useState('');

  const [calcType, setCalcType] = useState('AERODYNAMICS');
  const [calcTitle, setCalcTitle] = useState('');
  const [calcSummary, setCalcSummary] = useState('');
  const [calcLink, setCalcLink] = useState('');

  const [wbSubsystem, setWbSubsystem] = useState('');
  const [wbEst, setWbEst] = useState('');
  const [wbAct, setWbAct] = useState('');

  const [compName, setCompName] = useState('');
  const [compOptions, setCompOptions] = useState('');
  const [compSelected, setCompSelected] = useState('');
  const [compReason, setCompReason] = useState('');
  const [compVendor, setCompVendor] = useState('');

  const [stageLinks, setStageLinks] = useState<Record<string, string>>({});

  const [riskType, setRiskType] = useState<'RISK' | 'FAULT' | 'CHANGE_REQUEST'>('RISK');
  const [riskTitle, setRiskTitle] = useState('');
  const [riskL, setRiskL] = useState('3');
  const [riskI, setRiskI] = useState('3');
  const [riskMitigation, setRiskMitigation] = useState('');

  // Queries
  const { data: blockersData } = useQuery({
    queryKey: ['rd', 'blockers', activeProjectId],
    queryFn: () => api.get<{ blockers: any[] }>(`/rd/blockers?projectId=${activeProjectId}`),
    enabled: tab === 'blockers' && Boolean(activeProjectId),
  });
  const { data: reqsData } = useQuery({
    queryKey: ['rd', 'requirements', activeProjectId],
    queryFn: () => api.get<{ requirements: any[] }>(`/rd/requirements?projectId=${activeProjectId}`),
    enabled: (tab === 'requirements' || tab === 'tests') && Boolean(activeProjectId),
  });
  const { data: tdData } = useQuery({
    queryKey: ['rd', 'tests-demos', activeProjectId],
    queryFn: () => api.get<{ records: any[] }>(`/rd/tests-demos?projectId=${activeProjectId}`),
    enabled: tab === 'tests' && Boolean(activeProjectId),
  });
  const { data: calcData } = useQuery({
    queryKey: ['rd', 'calculations', activeProjectId],
    queryFn: () => api.get<{ calculations: any[] }>(`/rd/calculations?projectId=${activeProjectId}`),
    enabled: tab === 'calculations' && Boolean(activeProjectId),
  });
  const { data: wbData } = useQuery({
    queryKey: ['rd', 'weight-budget', activeProjectId],
    queryFn: () => api.get<{ items: any[]; summary: any }>(`/rd/weight-budget?projectId=${activeProjectId}`),
    enabled: tab === 'weight' && Boolean(activeProjectId),
  });
  const { data: compData } = useQuery({
    queryKey: ['rd', 'components', activeProjectId],
    queryFn: () => api.get<{ components: any[] }>(`/rd/components?projectId=${activeProjectId}`),
    enabled: tab === 'components' && Boolean(activeProjectId),
  });
  const { data: stagesData } = useQuery({
    queryKey: ['rd', 'stages', activeProjectId],
    queryFn: () => api.get<{ stages: any[] }>(`/rd/stages?projectId=${activeProjectId}`),
    enabled: tab === 'stages' && Boolean(activeProjectId),
  });
  const { data: risksData } = useQuery({
    queryKey: ['rd', 'risks', activeProjectId],
    queryFn: () => api.get<{ risks: any[] }>(`/rd/risks?projectId=${activeProjectId}`),
    enabled: tab === 'risks' && Boolean(activeProjectId),
  });

  const invalidateRd = () => {
    setError(null);
    queryClient.invalidateQueries({ queryKey: ['rd'] });
  };

  const addBlocker = useMutation({
    mutationFn: () =>
      api.post('/rd/blockers', { projectId: activeProjectId, title: blockerTitle, category: blockerCat }),
    onSuccess: () => { setBlockerTitle(''); invalidateRd(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed'),
  });
  const toggleBlocker = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.patch(`/rd/blockers/${id}`, { status }),
    onSuccess: invalidateRd,
  });

  const addReq = useMutation({
    mutationFn: () =>
      api.post('/rd/requirements', {
        projectId: activeProjectId,
        code: reqCode,
        title: reqTitle,
        metric: reqMetric,
        targetValue: reqTarget,
        unit: reqUnit || null,
      }),
    onSuccess: () => { setReqCode(''); setReqTitle(''); setReqMetric(''); setReqTarget(''); setReqUnit(''); invalidateRd(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed'),
  });

  const addTestDemo = useMutation({
    mutationFn: () =>
      api.post('/rd/tests-demos', {
        projectId: activeProjectId,
        requirementId: tdReqId || null,
        recordType: tdType,
        prototypeUnit: tdUnit || null,
        title: tdTitle,
        targetValue: tdTarget || null,
        actualValue: tdActual || null,
        outcome: tdOutcome,
        followUpNote: tdNote || null,
      }),
    onSuccess: () => { setTdTitle(''); setTdUnit(''); setTdTarget(''); setTdActual(''); setTdNote(''); invalidateRd(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed'),
  });

  const addCalc = useMutation({
    mutationFn: () =>
      api.post('/rd/calculations', {
        projectId: activeProjectId,
        calcType,
        title: calcTitle,
        resultSummary: calcSummary || null,
        docLink: calcLink || null,
      }),
    onSuccess: () => { setCalcTitle(''); setCalcSummary(''); setCalcLink(''); invalidateRd(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed'),
  });
  const checkCalc = useMutation({
    mutationFn: (id: string) => api.patch(`/rd/calculations/${id}/check`, { status: 'APPROVED' }),
    onSuccess: invalidateRd,
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Check failed'),
  });

  const addWeight = useMutation({
    mutationFn: () =>
      api.post('/rd/weight-budget', {
        projectId: activeProjectId,
        subsystem: wbSubsystem,
        estimatedGrams: Number(wbEst || 0),
        actualGrams: Number(wbAct || 0),
      }),
    onSuccess: () => { setWbSubsystem(''); setWbEst(''); setWbAct(''); invalidateRd(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed'),
  });

  const addComponent = useMutation({
    mutationFn: () =>
      api.post('/rd/components', {
        projectId: activeProjectId,
        name: compName,
        optionsCompared: compOptions || null,
        selectedOption: compSelected || null,
        selectionReason: compReason || null,
        vendor: compVendor || null,
      }),
    onSuccess: () => { setCompName(''); setCompOptions(''); setCompSelected(''); setCompReason(''); setCompVendor(''); invalidateRd(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed'),
  });
  const updateComponent = useMutation({
    mutationFn: ({ id, ...body }: any) => api.patch(`/rd/components/${id}`, body),
    onSuccess: invalidateRd,
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Component check failed'),
  });

  const updateStage = useMutation({
    mutationFn: ({ id, status, outputLink }: { id: string; status: string; outputLink?: string }) =>
      api.patch(`/rd/stages/${id}`, { status, outputLink }),
    onSuccess: invalidateRd,
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Stage sign-off failed'),
  });

  const addRisk = useMutation({
    mutationFn: () =>
      api.post('/rd/risks', {
        projectId: activeProjectId,
        entryType: riskType,
        title: riskTitle,
        likelihood: Number(riskL),
        impact: Number(riskI),
        mitigation: riskMitigation || null,
      }),
    onSuccess: () => { setRiskTitle(''); setRiskMitigation(''); invalidateRd(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Failed'),
  });
  const closeRisk = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/rd/risks/${id}`, { status }),
    onSuccess: invalidateRd,
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Update failed'),
  });

  if (!projData) return <LoadingState label="Loading R&D Control Plane..." />;

  const tabs: Array<{ key: TabKey; label: string; icon: any }> = [
    { key: 'blockers', label: 'Blockers', icon: AlertTriangle },
    { key: 'requirements', label: 'Requirements', icon: ClipboardCheck },
    { key: 'tests', label: 'Tests & Demos', icon: FlaskConical },
    { key: 'calculations', label: 'Calculations', icon: Calculator },
    { key: 'weight', label: 'Weight Budget', icon: Scale },
    { key: 'components', label: 'Components', icon: Cpu },
    { key: 'stages', label: '6 Stages', icon: GitCommit },
    { key: 'risks', label: 'Risks & Issues', icon: ShieldAlert },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">R&amp;D Engineering Control Plane</h1>
          <p className="text-xs text-muted">
            Requirements, Tests &amp; Demos, 6 Key Calculations, Weight Budget, Components, Stages &amp; Risks
          </p>
        </div>
        <Select className="w-64" value={activeProjectId} onChange={(e) => setProjectId(e.target.value)}>
          {projects.map((p: any) => (
            <option key={p.id} value={p.id}>
              {p.code} — {p.name}
            </option>
          ))}
        </Select>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-subtle pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => { setError(null); setTab(t.key); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
                tab === t.key
                  ? 'bg-[#6347F5] text-white'
                  : 'bg-panel border border-subtle text-muted hover:text-main'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {error && <ErrorState message={error} />}

      {!activeProjectId ? (
        <EmptyState title="Create a project first" description="Select or create a project to manage R&D sheets." />
      ) : (
        <>
          {/* 1. BLOCKERS */}
          {tab === 'blockers' && (
            <div className="space-y-4">
              <Card>
                <CardContent className="p-4">
                  <form
                    onSubmit={(e) => { e.preventDefault(); addBlocker.mutate(); }}
                    className="flex flex-wrap gap-2"
                  >
                    <Input className="flex-1 min-w-48" placeholder="Blocker description (procurement, vendor, test permission...)" required value={blockerTitle} onChange={(e) => setBlockerTitle(e.target.value)} />
                    <Select className="w-44" value={blockerCat} onChange={(e) => setBlockerCat(e.target.value)}>
                      <option value="PROCUREMENT">Procurement</option>
                      <option value="APPROVAL">Approval</option>
                      <option value="VENDOR">Vendor</option>
                      <option value="TEST_PERMISSION">Test Permission</option>
                      <option value="TECHNICAL">Technical</option>
                    </Select>
                    <Button type="submit" disabled={addBlocker.isPending}><Plus className="h-4 w-4" /> Add Blocker</Button>
                  </form>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel border-b border-subtle text-muted uppercase">
                    <tr><th className="px-4 py-3">Blocker</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {(blockersData?.blockers ?? []).map((b: any) => (
                      <tr key={b.id}>
                        <td className="px-4 py-3 font-medium">{b.title}</td>
                        <td className="px-4 py-3 text-muted">{b.category}</td>
                        <td className="px-4 py-3"><StatusBadge value={b.status === 'OPEN' ? 'BLOCKED' : 'COMPLETED'} /></td>
                        <td className="px-4 py-3 text-right">
                          <Button size="sm" variant="outline" onClick={() => toggleBlocker.mutate({ id: b.id, status: b.status === 'OPEN' ? 'RESOLVED' : 'OPEN' })}>
                            {b.status === 'OPEN' ? 'Resolve' : 'Reopen'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}

          {/* 2. REQUIREMENTS */}
          {tab === 'requirements' && (
            <div className="space-y-4">
              <Card>
                <CardContent className="p-4">
                  <form onSubmit={(e) => { e.preventDefault(); addReq.mutate(); }} className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                    <Input placeholder="Code (REQ-01)" required value={reqCode} onChange={(e) => setReqCode(e.target.value)} />
                    <Input className="sm:col-span-2" placeholder="Requirement Title" required value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} />
                    <Input placeholder="Metric (Endurance)" required value={reqMetric} onChange={(e) => setReqMetric(e.target.value)} />
                    <Input placeholder="Target (45)" required value={reqTarget} onChange={(e) => setReqTarget(e.target.value)} />
                    <div className="flex gap-2">
                      <Input placeholder="Unit (min)" value={reqUnit} onChange={(e) => setReqUnit(e.target.value)} />
                      <Button type="submit" disabled={addReq.isPending}>Add</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel border-b border-subtle text-muted uppercase">
                    <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Requirement</th><th className="px-4 py-3">Target</th><th className="px-4 py-3">Best Actual</th><th className="px-4 py-3">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {(reqsData?.requirements ?? []).map((r: any) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-mono text-blue-500">{r.code}</td>
                        <td className="px-4 py-3 font-medium">{r.title} <span className="text-muted">({r.metric})</span></td>
                        <td className="px-4 py-3">{r.targetValue} {r.unit}</td>
                        <td className="px-4 py-3 font-semibold">{r.bestActualValue ? `${r.bestActualValue} ${r.unit || ''}` : '—'}</td>
                        <td className="px-4 py-3"><StatusBadge value={r.status === 'MET' ? 'COMPLETED' : 'BLOCKED'} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}

          {/* 3. TESTS & DEMOS */}
          {tab === 'tests' && (
            <div className="space-y-4">
              <Card>
                <CardContent className="p-4">
                  <form onSubmit={(e) => { e.preventDefault(); addTestDemo.mutate(); }} className="grid grid-cols-1 sm:grid-cols-7 gap-2">
                    <Select value={tdType} onChange={(e) => setTdType(e.target.value as any)}>
                      <option value="TEST">Test</option>
                      <option value="DEMO">Demo</option>
                    </Select>
                    <Select value={tdReqId} onChange={(e) => setTdReqId(e.target.value)}>
                      <option value="">Link Req</option>
                      {(reqsData?.requirements ?? []).map((r: any) => (
                        <option key={r.id} value={r.id}>{r.code}</option>
                      ))}
                    </Select>
                    <Input placeholder="Prototype / Unit" value={tdUnit} onChange={(e) => setTdUnit(e.target.value)} />
                    <Input placeholder="Test / Demo Title" required value={tdTitle} onChange={(e) => setTdTitle(e.target.value)} />
                    <Input placeholder="Target" value={tdTarget} onChange={(e) => setTdTarget(e.target.value)} />
                    <Input placeholder="Actual" value={tdActual} onChange={(e) => setTdActual(e.target.value)} />
                    <div className="flex gap-1.5">
                      <Select value={tdOutcome} onChange={(e) => setTdOutcome(e.target.value as any)}>
                        <option value="PLANNED">Planned</option>
                        <option value="MET">Met</option>
                        <option value="NOT_MET">Not Met</option>
                        <option value="PASS">Pass</option>
                        <option value="FAIL">Fail</option>
                        <option value="FOLLOW_UP">Follow-up</option>
                      </Select>
                      <Button type="submit" disabled={addTestDemo.isPending}>Add</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel border-b border-subtle text-muted uppercase">
                    <tr><th className="px-4 py-3">Type</th><th className="px-4 py-3">Title</th><th className="px-4 py-3">Target vs Actual</th><th className="px-4 py-3">Outcome</th><th className="px-4 py-3">Date</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {(tdData?.records ?? []).map((r: any) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-mono">{r.recordType}</td>
                        <td className="px-4 py-3 font-medium">{r.title} {r.requirement && <span className="text-blue-500 font-mono">({r.requirement.code})</span>}</td>
                        <td className="px-4 py-3">{r.targetValue || '—'} vs <strong>{r.actualValue || '—'}</strong></td>
                        <td className="px-4 py-3"><StatusBadge value={r.outcome === 'MET' || r.outcome === 'PASS' ? 'COMPLETED' : 'BLOCKED'} /></td>
                        <td className="px-4 py-3 text-muted">{formatDate(r.conductedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}

          {/* 4. CALCULATIONS */}
          {tab === 'calculations' && (
            <div className="space-y-4">
              <Card>
                <CardContent className="p-4">
                  <form onSubmit={(e) => { e.preventDefault(); addCalc.mutate(); }} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <Select value={calcType} onChange={(e) => setCalcType(e.target.value)}>
                      <option value="AERODYNAMICS">Aerodynamics</option>
                      <option value="PROPULSION">Propulsion</option>
                      <option value="STRUCTURES">Structures</option>
                      <option value="BATTERY_ENDURANCE">Battery &amp; Endurance</option>
                      <option value="CG_STABILITY">CG &amp; Stability</option>
                      <option value="THERMAL_AVIONICS">Thermal &amp; Avionics</option>
                    </Select>
                    <Input placeholder="Calculation Title" required value={calcTitle} onChange={(e) => setCalcTitle(e.target.value)} />
                    <Input placeholder="Result Summary" value={calcSummary} onChange={(e) => setCalcSummary(e.target.value)} />
                    <Input placeholder="Doc / Sheet Link" value={calcLink} onChange={(e) => setCalcLink(e.target.value)} />
                    <Button type="submit" disabled={addCalc.isPending}>Add Calculation</Button>
                  </form>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel border-b border-subtle text-muted uppercase">
                    <tr><th className="px-4 py-3">Type</th><th className="px-4 py-3">Title</th><th className="px-4 py-3">Preparer</th><th className="px-4 py-3">Checker</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Sign-off</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {(calcData?.calculations ?? []).map((c: any) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-mono">{c.calcType}</td>
                        <td className="px-4 py-3 font-medium">{c.title} {c.resultSummary && <span className="block text-muted">{c.resultSummary}</span>}</td>
                        <td className="px-4 py-3">{c.preparer?.fullName || '—'}</td>
                        <td className="px-4 py-3">{c.checker?.fullName || 'Pending'}</td>
                        <td className="px-4 py-3"><StatusBadge value={c.status === 'APPROVED' ? 'COMPLETED' : 'UNDER_REVIEW'} /></td>
                        <td className="px-4 py-3 text-right">
                          {c.status !== 'APPROVED' && (
                            <Button size="sm" variant="outline" onClick={() => checkCalc.mutate(c.id)}>
                              Check &amp; Approve
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}

          {/* 5. WEIGHT BUDGET */}
          {tab === 'weight' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card><CardContent className="p-4"><p className="text-xs text-muted">Total Estimated</p><p className="text-xl font-bold">{wbData?.summary?.totalEstimated ?? 0} g</p></CardContent></Card>
                <Card><CardContent className="p-4"><p className="text-xs text-muted">Total Actual</p><p className="text-xl font-bold text-blue-500">{wbData?.summary?.totalActual ?? 0} g</p></CardContent></Card>
                <Card><CardContent className="p-4"><p className="text-xs text-muted">Target AUW</p><p className="text-xl font-bold">{wbData?.summary?.targetWeightGrams ?? 'Not set'} {wbData?.summary?.targetWeightGrams ? 'g' : ''}</p></CardContent></Card>
                <Card><CardContent className="p-4"><p className="text-xs text-muted">Weight Margin</p><p className={`text-xl font-bold ${(wbData?.summary?.marginGrams ?? 0) < 0 ? 'text-rose-500' : 'text-emerald-500'}`}>{wbData?.summary?.marginGrams ?? '—'} {wbData?.summary?.marginGrams !== null ? 'g' : ''}</p></CardContent></Card>
              </div>
              <Card>
                <CardContent className="p-4">
                  <form onSubmit={(e) => { e.preventDefault(); addWeight.mutate(); }} className="flex flex-wrap gap-2">
                    <Input className="flex-1" placeholder="Subsystem (e.g. Airframe, Battery, Payload)" required value={wbSubsystem} onChange={(e) => setWbSubsystem(e.target.value)} />
                    <Input className="w-40" type="number" placeholder="Est. Grams" required value={wbEst} onChange={(e) => setWbEst(e.target.value)} />
                    <Input className="w-40" type="number" placeholder="Actual Grams" value={wbAct} onChange={(e) => setWbAct(e.target.value)} />
                    <Button type="submit" disabled={addWeight.isPending}>Add Subsystem</Button>
                  </form>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel border-b border-subtle text-muted uppercase">
                    <tr><th className="px-4 py-3">Subsystem</th><th className="px-4 py-3">Estimated (g)</th><th className="px-4 py-3">Actual (g)</th><th className="px-4 py-3">Delta</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {(wbData?.items ?? []).map((w: any) => (
                      <tr key={w.id}>
                        <td className="px-4 py-3 font-medium">{w.subsystem}</td>
                        <td className="px-4 py-3">{w.estimatedGrams} g</td>
                        <td className="px-4 py-3 font-semibold">{w.actualGrams} g</td>
                        <td className={`px-4 py-3 font-mono ${w.actualGrams > w.estimatedGrams ? 'text-rose-500' : 'text-emerald-500'}`}>
                          {w.actualGrams - w.estimatedGrams > 0 ? '+' : ''}{w.actualGrams - w.estimatedGrams} g
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}

          {/* 6. COMPONENTS */}
          {tab === 'components' && (
            <div className="space-y-4">
              <Card>
                <CardContent className="p-4">
                  <form onSubmit={(e) => { e.preventDefault(); addComponent.mutate(); }} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <Input placeholder="Component (e.g. ESC 60A)" required value={compName} onChange={(e) => setCompName(e.target.value)} />
                    <Input placeholder="Options Compared" value={compOptions} onChange={(e) => setCompOptions(e.target.value)} />
                    <Input placeholder="Selected Option" value={compSelected} onChange={(e) => setCompSelected(e.target.value)} />
                    <Input placeholder="Reason / Vendor" value={compReason} onChange={(e) => setCompReason(e.target.value)} />
                    <Button type="submit" disabled={addComponent.isPending}>Add Component</Button>
                  </form>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel border-b border-subtle text-muted uppercase">
                    <tr><th className="px-4 py-3">Component</th><th className="px-4 py-3">Selected &amp; Reason</th><th className="px-4 py-3">Approval</th><th className="px-4 py-3">Order Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {(compData?.components ?? []).map((c: any) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-medium">{c.name}</td>
                        <td className="px-4 py-3 text-muted">{c.selectedOption || '—'} {c.selectionReason && `(${c.selectionReason})`}</td>
                        <td className="px-4 py-3">
                          <Select className="w-32 text-xs" value={c.approvalStatus} onChange={(e) => updateComponent.mutate({ id: c.id, approvalStatus: e.target.value })}>
                            <option value="PENDING">Pending</option>
                            <option value="APPROVED">Approved</option>
                            <option value="REJECTED">Rejected</option>
                          </Select>
                        </td>
                        <td className="px-4 py-3">
                          <Select className="w-36 text-xs" value={c.orderStatus} onChange={(e) => updateComponent.mutate({ id: c.id, orderStatus: e.target.value })}>
                            <option value="NOT_ORDERED">Not Ordered</option>
                            <option value="ORDERED">Ordered</option>
                            <option value="ARRIVED">Arrived</option>
                          </Select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}

          {/* 7. 6 STAGES */}
          {tab === 'stages' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(stagesData?.stages ?? []).map((s: any) => (
                <Card key={s.id}>
                  <CardHeader className="flex items-center justify-between py-3">
                    <span className="text-sm font-semibold">
                      Stage {s.stageOrder}: {s.stageName}
                    </span>
                    <StatusBadge value={s.status === 'SIGNED_OFF' ? 'COMPLETED' : s.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'BACKLOG'} />
                  </CardHeader>
                  <CardContent className="space-y-2.5 text-xs">
                    <Input
                      placeholder="Output Link (CAD / Doc / Release URL)"
                      value={stageLinks[s.id] ?? s.outputLink ?? ''}
                      onChange={(e) => setStageLinks((prev) => ({ ...prev, [s.id]: e.target.value }))}
                    />
                    {s.signedOffBy && (
                      <p className="text-emerald-500 inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Signed off by {s.signedOffBy.fullName}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => updateStage.mutate({ id: s.id, status: 'IN_PROGRESS', outputLink: stageLinks[s.id] ?? s.outputLink })}>
                        In Progress
                      </Button>
                      <Button size="sm" variant="success" onClick={() => updateStage.mutate({ id: s.id, status: 'SIGNED_OFF', outputLink: stageLinks[s.id] ?? s.outputLink })}>
                        Sign Off
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* 8. RISKS & ISSUES */}
          {tab === 'risks' && (
            <div className="space-y-4">
              <Card>
                <CardContent className="p-4">
                  <form onSubmit={(e) => { e.preventDefault(); addRisk.mutate(); }} className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                    <Select value={riskType} onChange={(e) => setRiskType(e.target.value as any)}>
                      <option value="RISK">Risk</option>
                      <option value="FAULT">Fault</option>
                      <option value="CHANGE_REQUEST">Change Request</option>
                    </Select>
                    <Input className="sm:col-span-2" placeholder="Title" required value={riskTitle} onChange={(e) => setRiskTitle(e.target.value)} />
                    <Select value={riskL} onChange={(e) => setRiskL(e.target.value)}>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Likelihood: {n}</option>)}
                    </Select>
                    <Select value={riskI} onChange={(e) => setRiskI(e.target.value)}>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Impact: {n}</option>)}
                    </Select>
                    <Button type="submit" disabled={addRisk.isPending}>Log Entry</Button>
                  </form>
                </CardContent>
              </Card>
              <Card className="overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel border-b border-subtle text-muted uppercase">
                    <tr><th className="px-4 py-3">Type</th><th className="px-4 py-3">Title</th><th className="px-4 py-3">L × I = Score</th><th className="px-4 py-3">Severity</th><th className="px-4 py-3 text-right">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {(risksData?.risks ?? []).map((r: any) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-mono">{r.entryType}</td>
                        <td className="px-4 py-3 font-medium">{r.title}</td>
                        <td className="px-4 py-3 font-mono">{r.likelihood} × {r.impact} = <strong>{r.score}</strong></td>
                        <td className="px-4 py-3"><StatusBadge value={r.severity === 'HIGH' ? 'CRITICAL' : r.severity} /></td>
                        <td className="px-4 py-3 text-right">
                          <Button size="sm" variant="outline" onClick={() => closeRisk.mutate({ id: r.id, status: r.status === 'OPEN' ? 'CLOSED' : 'OPEN' })}>
                            {r.status === 'OPEN' ? 'Close' : 'Reopen'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
