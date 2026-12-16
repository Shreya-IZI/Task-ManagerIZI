import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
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
  const [priority, setPriority] = useState('MEDIUM');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [repositoryFullName, setRepositoryFullName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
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

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/projects', {
        code: code.toUpperCase(),
        name,
        description,
        category,
        managerId,
        priority,
        status: 'ACTIVE',
        startDate,
        repositoryFullName: repositoryFullName || undefined,
      }),
    onSuccess: () => {
      setOpen(false);
      setCode('');
      setName('');
      setDescription('');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to create project'),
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

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-panel border-b border-subtle text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Project Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Lead</th>
                <th className="px-4 py-3">Progress</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Start</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-slate-800/20">
                  <td className="px-4 py-3 font-mono text-xs text-blue-400">
                    <Link to={`/projects/${p.id}`} className="hover:underline">{p.code}</Link>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/projects/${p.id}`} className="hover:text-blue-400">{p.name}</Link>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{p.category}</td>
                  <td className="px-4 py-3 text-xs">{p.manager.fullName}</td>
                  <td className="px-4 py-3 text-xs font-medium">{p.progressPercent}%</td>
                  <td className="px-4 py-3"><StatusBadge value={p.status} /></td>
                  <td className="px-4 py-3 text-xs text-muted">{formatDate(p.startDate)}</td>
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
            <Input placeholder="Code (e.g. GCS)" required value={code} onChange={(e) => setCode(e.target.value)} />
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
              <option value="">Select Project Lead</option>
              {users.map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}{u.department ? ` (${u.department.name})` : ''}
                </option>
              ))}
            </Select>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          </div>
          <Input placeholder="GitHub Repo (org/repo) optional" value={repositoryFullName} onChange={(e) => setRepositoryFullName(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Create Project</Button>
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
  const [error, setError] = useState<string | null>(null);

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
        acceptanceCriteria: criteriaText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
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
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {tasks.map((t) => (
                <tr key={t.id} className="hover:bg-slate-800/20">
                  <td className="px-4 py-3 font-mono text-xs text-blue-400">
                    <Link to={`/tasks/${t.id}`} className="hover:underline">{t.code}</Link>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/tasks/${t.id}`} className="hover:text-blue-400">{t.title}</Link>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{t.project.name}</td>
                  <td className="px-4 py-3 text-xs">
                    {t.assignments.map((a: any) => a.user.fullName).join(', ') || 'Unassigned'}
                  </td>
                  <td className="px-4 py-3"><StatusBadge value={t.priority} /></td>
                  <td className="px-4 py-3"><StatusBadge value={t.status} /></td>
                  <td className="px-4 py-3 text-xs text-muted">{formatDate(t.deadline)}</td>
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
          <Input placeholder="Task Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <Textarea rows={3} placeholder="Task Description" required value={description} onChange={(e) => setDescription(e.target.value)} />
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
    </div>
  );
}
