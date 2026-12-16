import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BellRing, Plus } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button, Card, Input, Modal, Select, Textarea } from '@/components/ui/primitives';
import { ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function AdminProjectsPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Software Development');
  const [managerId, setManagerId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [priority, setPriority] = useState('MEDIUM');
  const [trl, setTrl] = useState('3');
  const [targetWeightGrams, setTargetWeightGrams] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [repositoryFullName, setRepositoryFullName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [reviewProject, setReviewProject] = useState<any | null>(null);
  const [reviewStatus, setReviewStatus] = useState<'COMPLETED' | 'ACTIVE' | 'ON_HOLD'>('COMPLETED');
  const [alertMessage, setAlertMessage] = useState('');
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  const [editProject, setEditProject] = useState<any | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editManagerId, setEditManagerId] = useState('');
  const [editPriority, setEditPriority] = useState('MEDIUM');

  const { data, isLoading } = useQuery({
    queryKey: ['rd', 'projects'],
    queryFn: () => api.get<{ projects: any[] }>('/rd/projects'),
  });

  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<{ users: any[] }>('/users'),
  });

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => api.get<{ departments: any[] }>('/users/meta/departments'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/projects', {
        ...(code.trim() ? { code: code.trim().toUpperCase() } : {}),
        name,
        description,
        category,
        managerId,
        departmentId: departmentId || null,
        memberIds,
        priority,
        trl: Number(trl || 1),
        targetWeightGrams: targetWeightGrams ? Number(targetWeightGrams) : null,
        status: 'ACTIVE',
        startDate,
        repositoryFullName: repositoryFullName || undefined,
      }),
    onSuccess: () => {
      setOpen(false);
      setCode('');
      setName('');
      setDescription('');
      setDepartmentId('');
      setMemberIds([]);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['rd', 'projects'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create project'),
  });

  const reviewMutation = useMutation({
    mutationFn: () =>
      api.post<{ notifiedCount: number }>(`/projects/${reviewProject.id}/review`, {
        status: reviewStatus,
        alertMessage: alertMessage.trim() || null,
      }),
    onSuccess: (res) => {
      setReviewNotice(
        `Project "${reviewProject.name}" updated to ${reviewStatus}. Notified ${res.notifiedCount} team member(s) & manager.`
      );
      setReviewProject(null);
      setAlertMessage('');
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['rd', 'projects'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to review project'),
  });

  const editProjectMutation = useMutation({
    mutationFn: () =>
      api.patch(`/projects/${editProject.id}`, {
        name: editName,
        description: editDesc,
        managerId: editManagerId,
        priority: editPriority,
      }),
    onSuccess: () => {
      setReviewNotice(`Updated project "${editName}".`);
      setEditProject(null);
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['rd', 'projects'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to update project'),
  });

  const archiveProjectMutation = useMutation({
    mutationFn: (projectId: string) => api.delete(`/projects/${projectId}`),
    onSuccess: () => {
      setReviewNotice('Project archived.');
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['rd', 'projects'] });
    },
  });

  if (isLoading) return <LoadingState label="Loading projects..." />;

  const projects = data?.projects ?? [];
  const users = usersData?.users ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Project Management</h1>
          <p className="text-xs text-muted">Create workspaces, assign leads, and monitor delivery</p>
        </div>
        <Button onClick={() => { setOpen(true); if (!managerId && users[0]) setManagerId(users[0].id); }}>
          <Plus className="h-4 w-4" /> New Project
        </Button>
      </div>

      {reviewNotice && (
        <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs flex items-center justify-between gap-2">
          <span className="text-blue-700 dark:text-blue-300 font-medium">{reviewNotice}</span>
          <button onClick={() => setReviewNotice(null)} className="text-muted hover:text-main">✕</button>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-panel border-b border-subtle text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Project Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Lead</th>
                <th className="px-4 py-3">TRL</th>
                <th className="px-4 py-3">Progress</th>
                <th className="px-4 py-3">Overdue</th>
                <th className="px-4 py-3">Gate (4 Checks)</th>
                <th className="px-4 py-3">Health</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Start</th>
                <th className="px-4 py-3 text-right">Admin Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-slate-800/20">
                  <td className="px-4 py-3 font-mono text-xs text-blue-400">
                    <Link to={`/admin/projects/${p.id}`} className="hover:underline">{p.code}</Link>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/admin/projects/${p.id}`} className="hover:text-blue-400">{p.name}</Link>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{p.category}</td>
                  <td className="px-4 py-3 text-xs">{p.manager.fullName}</td>
                  <td className="px-4 py-3 font-mono text-xs">TRL {p.trl ?? 1}</td>
                  <td className="px-4 py-3 text-xs font-medium">{p.progressPercent}%</td>
                  <td className="px-4 py-3 text-xs font-semibold text-rose-500">{p.overdueCount ?? 0}</td>
                  <td className="px-4 py-3 text-[11px]">
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                        p.gateReady ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'
                      }`}
                    >
                      {p.gateReady ? 'READY' : 'NOT READY'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                        p.health === 'RED'
                          ? 'bg-rose-500/15 text-rose-500'
                          : p.health === 'AMBER'
                            ? 'bg-amber-500/15 text-amber-500'
                            : 'bg-emerald-500/15 text-emerald-500'
                      }`}
                    >
                      {p.health || 'GREEN'}
                    </span>
                  </td>
                  <td className="px-4 py-3"><StatusBadge value={p.status} /></td>
                  <td className="px-4 py-3 text-xs text-muted">{formatDate(p.startDate)}</td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditProject(p);
                        setEditName(p.name);
                        setEditDesc(p.description || '');
                        setEditManagerId(p.manager?.id || '');
                        setEditPriority(p.priority || 'MEDIUM');
                        setError(null);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setReviewProject(p);
                        setReviewStatus(p.status === 'COMPLETED' ? 'COMPLETED' : 'COMPLETED');
                        setAlertMessage('');
                        setError(null);
                      }}
                    >
                      <BellRing className="h-3.5 w-3.5" /> Review / Alert
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(`Archive project "${p.name}"?`)) {
                          archiveProjectMutation.mutate(p.id);
                        }
                      }}
                    >
                      Archive
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Project Workspace">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <div className="grid grid-cols-3 gap-3">
            <Input placeholder="Project ID (auto if blank)" value={code} onChange={(e) => setCode(e.target.value)} />
            <Input className="col-span-2" placeholder="Project Name" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Textarea rows={3} placeholder="Project Description" required value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Software Development">Software Development</option>
              <option value="AI/ML Development">AI/ML Development</option>
              <option value="Ground Control Software">Ground Control Software</option>
              <option value="Drone Integration">Drone Integration</option>
              <option value="Backend Development">Backend Development</option>
              <option value="R&D Projects">R&amp;D Projects</option>
              {(deptData?.departments ?? []).map((d: any) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </Select>
            <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select value={managerId} onChange={(e) => setManagerId(e.target.value)} required>
              <option value="">Select Manager / Lead</option>
              {users.map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}{u.department ? ` (${u.department.name})` : ''}
                </option>
              ))}
            </Select>
            <Select
              value={departmentId}
              onChange={(e) => {
                const did = e.target.value;
                setDepartmentId(did);
                if (did) {
                  const deptUsers = users.filter((u: any) => u.department?.id === did).map((u: any) => u.id);
                  setMemberIds((prev) => Array.from(new Set([...prev, ...deptUsers])));
                }
              }}
            >
              <option value="">Assign Team (optional)</option>
              {(deptData?.departments ?? []).map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Assign Team Members</label>
            <div className="max-h-28 overflow-y-auto rounded-lg border border-subtle bg-panel p-2 grid grid-cols-2 gap-1.5 text-xs">
              {users.map((u: any) => (
                <label key={u.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={memberIds.includes(u.id) || u.id === managerId}
                    disabled={u.id === managerId}
                    onChange={(e) => {
                      if (e.target.checked) setMemberIds((prev) => [...prev, u.id]);
                      else setMemberIds((prev) => prev.filter((id) => id !== u.id));
                    }}
                  />
                  <span className="truncate">
                    {u.fullName}{u.department ? ` (${u.department.code})` : ''}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            <Select value={trl} onChange={(e) => setTrl(e.target.value)}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <option key={n} value={n}>TRL {n}</option>
              ))}
            </Select>
            <Input type="number" placeholder="Target AUW (g)" value={targetWeightGrams} onChange={(e) => setTargetWeightGrams(e.target.value)} />
          </div>
          <Input placeholder="GitHub Repo (org/repo) optional" value={repositoryFullName} onChange={(e) => setRepositoryFullName(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Create Project</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(reviewProject)}
        onClose={() => setReviewProject(null)}
        title={`Review / Alert Project — ${reviewProject?.code ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reviewMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Project Status Decision</label>
            <Select value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value as any)}>
              <option value="COMPLETED">Mark Project Completed (100%)</option>
              <option value="ACTIVE">Keep Active (Send Update / Changes)</option>
              <option value="ON_HOLD">Put On Hold (Alert Team)</option>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">
              Alert / Review Message (notifies Manager &amp; all Team Members)
            </label>
            <Textarea
              rows={3}
              placeholder="e.g. Great work, project approved and completed! OR Please update API security before final sign-off."
              value={alertMessage}
              onChange={(e) => setAlertMessage(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setReviewProject(null)}>Cancel</Button>
            <Button type="submit" disabled={reviewMutation.isPending}>
              {reviewStatus === 'COMPLETED' ? 'Complete & Notify Team' : 'Send Alert to Team'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editProject)}
        onClose={() => setEditProject(null)}
        title={`Edit Project — ${editProject?.code ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            editProjectMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <Input placeholder="Project Name" required value={editName} onChange={(e) => setEditName(e.target.value)} />
          <Textarea rows={3} placeholder="Description" required value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Select value={editManagerId} onChange={(e) => setEditManagerId(e.target.value)} required>
              <option value="">Select Manager</option>
              {users.map((u: any) => (
                <option key={u.id} value={u.id}>{u.fullName}</option>
              ))}
            </Select>
            <Select value={editPriority} onChange={(e) => setEditPriority(e.target.value)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditProject(null)}>Cancel</Button>
            <Button type="submit" disabled={editProjectMutation.isPending}>Save Changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminTaskAssignmentPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [workstream, setWorkstream] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [assigneeId, setAssigneeId] = useState('');
  const [deadline, setDeadline] = useState('');
  const [estimatedHours, setEstimatedHours] = useState('8');
  const [criteriaText, setCriteriaText] = useState('');
  const [taskTemplate, setTaskTemplate] = useState('');
  const [stageName, setStageName] = useState('Design');
  const [requirementRef, setRequirementRef] = useState('');
  const [activityType, setActivityType] = useState<'GENERAL' | 'PURCHASE' | 'BUILD' | 'FLIGHT'>('GENERAL');
  const [error, setError] = useState<string | null>(null);
  const [editTask, setEditTask] = useState<any | null>(null);
  const [editTaskAssignee, setEditTaskAssignee] = useState('');
  const [editTaskPriority, setEditTaskPriority] = useState('MEDIUM');
  const [editTaskDeadline, setEditTaskDeadline] = useState('');

  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ projects: any[] }>('/projects'),
  });
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<{ users: any[] }>('/users'),
  });

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => api.get<{ departments: any[] }>('/users/meta/departments'),
  });
  const { data: tasksData, isLoading } = useQuery({
    queryKey: ['tasks', 'all'],
    queryFn: () => api.get<{ tasks: any[] }>('/tasks'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/tasks', {
        projectId,
        title,
        description,
        workstream: workstream || undefined,
        priority,
        assigneeIds: assigneeId ? [assigneeId] : [],
        deadline: deadline || null,
        estimatedHours: estimatedHours ? Number(estimatedHours) : null,
        stageName: stageName || null,
        requirementRef: requirementRef || null,
        activityType,
        acceptanceCriteria: criteriaText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        ...(taskTemplate === 'API'
          ? { subtasks: ['Design schema & validation', 'Implement endpoint', 'Write integration tests'] }
          : taskTemplate === 'UI'
            ? { subtasks: ['Build responsive layout', 'Connect API & states', 'Verify light & dark mode'] }
            : taskTemplate === 'BUG'
              ? { subtasks: ['Reproduce root cause', 'Implement fix', 'Add regression check'] }
              : {}),
      }),
    onSuccess: () => {
      setOpen(false);
      setTitle('');
      setDescription('');
      setCriteriaText('');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create task'),
  });

  const reassignTaskMutation = useMutation({
    mutationFn: () =>
      api.patch(`/tasks/${editTask.id}`, {
        assigneeIds: editTaskAssignee ? [editTaskAssignee] : [],
        priority: editTaskPriority,
        deadline: editTaskDeadline || null,
      }),
    onSuccess: () => {
      setEditTask(null);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to update task'),
  });

  if (isLoading) return <LoadingState label="Loading tasks..." />;

  const projects = projectsData?.projects ?? [];
  const users = usersData?.users ?? [];
  const tasks = tasksData?.tasks ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Task Assignment &amp; Tracking</h1>
          <p className="text-xs text-muted">Assign workstreams, acceptance criteria, and deadlines</p>
        </div>
        <Button onClick={() => { setOpen(true); if (!projectId && projects[0]) setProjectId(projects[0].id); }}>
          <Plus className="h-4 w-4" /> Create &amp; Assign Task
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-panel border-b border-subtle text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Assignees</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Deadline</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {tasks.map((t) => (
                <tr key={t.id} className="hover:bg-slate-800/20">
                  <td className="px-4 py-3 font-mono text-xs text-blue-400">
                    <Link to={`/admin/tasks/${t.id}`} className="hover:underline">{t.code}</Link>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/admin/tasks/${t.id}`} className="hover:text-blue-400">{t.title}</Link>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{t.project.name}</td>
                  <td className="px-4 py-3 text-xs">
                    {t.assignments.map((a: any) => a.user.fullName).join(', ') || 'Unassigned'}
                  </td>
                  <td className="px-4 py-3"><StatusBadge value={t.priority} /></td>
                  <td className="px-4 py-3">
                    <StatusBadge value={t.status} />
                    {t.status === 'COMPLETED' && (t._count?.proofSubmissions ?? 0) === 0 && (
                      <span className="block text-[10px] text-rose-500 font-semibold mt-0.5">
                        Done - proof missing
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    {t.deadline ? (
                      formatDate(t.deadline)
                    ) : (
                      <span className="text-amber-500 font-semibold">No due date</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditTask(t);
                        setEditTaskAssignee(t.assignments?.[0]?.user?.id || '');
                        setEditTaskPriority(t.priority || 'MEDIUM');
                        setEditTaskDeadline(t.deadline ? String(t.deadline).slice(0, 10) : '');
                        setError(null);
                      }}
                    >
                      Reassign / Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Create & Assign Task">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
            <option value="">Select Project</option>
            {projects.map((p: any) => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </Select>
          <Select
            value={taskTemplate}
            onChange={(e) => {
              const v = e.target.value;
              setTaskTemplate(v);
              if (v === 'API' && !criteriaText) {
                setCriteriaText('Returns expected status codes\nValidated with Zod schema\nTests pass');
              } else if (v === 'UI' && !criteriaText) {
                setCriteriaText('Matches design system\nNo TypeScript or console errors');
              } else if (v === 'BUG' && !criteriaText) {
                setCriteriaText('Issue no longer reproduces\nExisting tests still pass');
              }
            }}
          >
            <option value="">Task Template (optional checklist)</option>
            <option value="API">API Endpoint Template</option>
            <option value="UI">UI Feature Template</option>
            <option value="BUG">Bug Fix Template</option>
          </Select>
          <Input placeholder="Task Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <Textarea rows={3} placeholder="Task Description" required value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="grid grid-cols-3 gap-2">
            <Select value={stageName} onChange={(e) => setStageName(e.target.value)}>
              <option value="Requirements">Stage: Requirements</option>
              <option value="Calculations & Components">Stage: Calcs &amp; Components</option>
              <option value="Design">Stage: Design</option>
              <option value="Prototype">Stage: Prototype</option>
              <option value="Testing">Stage: Testing</option>
              <option value="Release">Stage: Release</option>
            </Select>
            <Input placeholder="Requirement ID / Text" value={requirementRef} onChange={(e) => setRequirementRef(e.target.value)} />
            <Select value={activityType} onChange={(e) => setActivityType(e.target.value as any)}>
              <option value="GENERAL">Activity: General</option>
              <option value="PURCHASE">Activity: Purchase (Gate)</option>
              <option value="BUILD">Activity: Build (Gate)</option>
              <option value="FLIGHT">Activity: Flight (Gate)</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Workstream (e.g. Telemetry)" value={workstream} onChange={(e) => setWorkstream(e.target.value)} />
            <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Assign Developer</option>
              {users.map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}{u.department ? ` (${u.department.name})` : ''}
                </option>
              ))}
            </Select>
            <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            <Input type="number" placeholder="Est. Hours" value={estimatedHours} onChange={(e) => setEstimatedHours(e.target.value)} />
          </div>
          <Textarea
            rows={2}
            placeholder="Acceptance Criteria (one per line)"
            value={criteriaText}
            onChange={(e) => setCriteriaText(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Create Task</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editTask)}
        onClose={() => setEditTask(null)}
        title={`Reassign / Edit Task — ${editTask?.code ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reassignTaskMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Assigned Developer</label>
            <Select value={editTaskAssignee} onChange={(e) => setEditTaskAssignee(e.target.value)}>
              <option value="">Unassigned</option>
              {users.map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}{u.department ? ` (${u.department.name})` : ''}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted">Priority</label>
              <Select value={editTaskPriority} onChange={(e) => setEditTaskPriority(e.target.value)}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted">Deadline</label>
              <Input type="date" value={editTaskDeadline} onChange={(e) => setEditTaskDeadline(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditTask(null)}>Cancel</Button>
            <Button type="submit" disabled={reassignTaskMutation.isPending}>Save Changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
