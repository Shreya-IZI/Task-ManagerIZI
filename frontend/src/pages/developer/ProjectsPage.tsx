import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { Flag, FolderGit2, Plus, Users } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/utils';
import { Button, Card, CardContent, CardHeader, Input, Modal, Select, Textarea } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function ProjectsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ projects: any[] }>('/projects'),
  });

  if (isLoading) return <LoadingState label="Loading projects..." />;
  if (error || !data) return <ErrorState message="Failed to load projects." />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Project Workspaces</h1>
        <p className="text-xs text-muted">Active engineering initiatives and team allocations</p>
      </div>

      {data.projects.length === 0 ? (
        <EmptyState title="No projects assigned" description="Projects you are added to will appear here." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.projects.map((p) => (
            <Link key={p.id} to={`/projects/${p.id}`}>
              <Card className="h-full hover:border-blue-500/40 transition-colors">
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs text-blue-400">{p.code}</span>
                      <h3 className="text-base font-semibold mt-0.5">{p.name}</h3>
                    </div>
                    <StatusBadge value={p.status} />
                  </div>

                  <p className="text-xs text-muted line-clamp-2">{p.description}</p>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted">Progress</span>
                      <span className="font-medium">{p.progressPercent}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-panel rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full"
                        style={{ width: `${p.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted pt-2 border-t border-subtle">
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" /> {p.members.length} members
                    </span>
                    <span className="flex items-center gap-1">
                      <FolderGit2 className="h-3.5 w-3.5" /> {p.taskStats.completed}/{p.taskStats.total} tasks
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, isLeadOrAbove } = useAuth();
  const queryClient = useQueryClient();
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState('MEDIUM');
  const [assigneeId, setAssigneeId] = useState('');
  const [taskDeadline, setTaskDeadline] = useState('');
  const [taskTemplate, setTaskTemplate] = useState('');
  const [taskError, setTaskError] = useState<string | null>(null);
  const [milestoneOpen, setMilestoneOpen] = useState(false);
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [milestoneDue, setMilestoneDue] = useState('');

  const TASK_TEMPLATES: Record<string, { subtasks: string[]; acceptanceCriteria: string[] }> = {
    API: {
      subtasks: ['Design schema & validation', 'Implement endpoint & error handling', 'Write integration tests'],
      acceptanceCriteria: ['Returns expected status codes', 'Validated with Zod schema', 'Tests pass'],
    },
    UI: {
      subtasks: ['Build responsive layout', 'Connect API & loading/error states', 'Verify light & dark mode'],
      acceptanceCriteria: ['Matches design system', 'No TypeScript or console errors'],
    },
    BUG: {
      subtasks: ['Reproduce root cause', 'Implement fix', 'Add regression check'],
      acceptanceCriteria: ['Issue no longer reproduces', 'Existing tests still pass'],
    },
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['project', id],
    queryFn: () => api.get<{ project: any }>(`/projects/${id}`),
    enabled: Boolean(id),
  });

  const { data: usersData } = useQuery({
    queryKey: ['users', 'availability'],
    queryFn: () => api.get<{ users: any[] }>('/users/availability'),
    enabled: Boolean(isLeadOrAbove),
  });

  const createTaskMutation = useMutation({
    mutationFn: () => {
      const tpl = taskTemplate ? TASK_TEMPLATES[taskTemplate] : undefined;
      return api.post('/tasks', {
        projectId: id,
        title: taskTitle,
        description: taskDesc,
        priority: taskPriority,
        assigneeIds: assigneeId ? [assigneeId] : [],
        deadline: taskDeadline || null,
        ...(tpl ? { subtasks: tpl.subtasks, acceptanceCriteria: tpl.acceptanceCriteria } : {}),
      });
    },
    onSuccess: () => {
      setTaskModalOpen(false);
      setTaskTitle('');
      setTaskDesc('');
      setAssigneeId('');
      setTaskDeadline('');
      setTaskTemplate('');
      setTaskError(null);
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => setTaskError(err instanceof ApiError ? err.message : 'Failed to create task'),
  });

  const createMilestoneMutation = useMutation({
    mutationFn: () =>
      api.post(`/projects/${id}/milestones`, {
        title: milestoneTitle,
        dueDate: milestoneDue || null,
      }),
    onSuccess: () => {
      setMilestoneOpen(false);
      setMilestoneTitle('');
      setMilestoneDue('');
      queryClient.invalidateQueries({ queryKey: ['project', id] });
    },
  });

  const toggleMilestoneMutation = useMutation({
    mutationFn: ({ milestoneId, status }: { milestoneId: string; status: 'ACTIVE' | 'COMPLETED' }) =>
      api.patch(`/projects/${id}/milestones/${milestoneId}`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['project', id] }),
  });

  if (isLoading) return <LoadingState label="Loading project workspace..." />;
  if (error || !data) return <ErrorState message="Unable to load project workspace." />;

  const p = data.project;
  const canManageTasks = isLeadOrAbove || p.managerId === user?.id;
  const teamUsers = p.members?.length > 0 ? p.members.map((m: any) => m.user) : usersData?.users ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm text-blue-400">{p.code}</span>
            <StatusBadge value={p.status} />
            <StatusBadge value={p.priority} />
          </div>
          <h1 className="text-2xl font-bold mt-1">{p.name}</h1>
          <p className="text-xs text-muted">
            {p.category} · Lead: {p.manager.fullName} · Target: {formatDate(p.expectedCompletionDate)}
          </p>
        </div>
        <div className="text-right">
          <span className="text-xs text-muted block">Overall Progress</span>
          <span className="text-2xl font-bold text-blue-400">{p.progressPercent}%</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Project Tasks ({p.tasks.length})</h2>
            {canManageTasks && (
              <Button size="sm" onClick={() => setTaskModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Assign Task
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {p.tasks.length === 0 ? (
              <EmptyState title="No tasks yet" />
            ) : (
              <div className="divide-y divide-slate-800/60">
                {p.tasks.map((t: any) => (
                  <Link
                    key={t.id}
                    to={`/tasks/${t.id}`}
                    className="py-3 flex items-center justify-between hover:bg-slate-800/20 px-2 rounded-lg"
                  >
                    <div>
                      <span className="font-mono text-xs text-blue-400 mr-2">{t.code}</span>
                      <span className="text-sm font-medium">{t.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={t.priority} />
                      <StatusBadge value={t.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Team Members ({p.members.length})</h2>
          </CardHeader>
          <CardContent className="space-y-3">
            {p.members.map((m: any) => (
              <div key={m.id} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-panel border border-subtle">
                <div>
                  <p className="font-semibold text-main">{m.user.fullName}</p>
                  <p className="text-muted">{m.user.designation || m.user.employeeId}</p>
                </div>
                <span className="text-blue-400 font-medium">{m.roleLabel}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Milestones / Sprints */}
      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Flag className="h-4 w-4 text-[#6347F5]" /> Project Milestones ({p.milestones?.length ?? 0})
          </h2>
          {canManageTasks && (
            <Button size="sm" variant="outline" onClick={() => setMilestoneOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Milestone
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {!p.milestones || p.milestones.length === 0 ? (
            <p className="text-xs text-muted text-center py-4">No milestones added yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {p.milestones.map((ms: any) => (
                <div key={ms.id} className="p-3 rounded-xl bg-panel border border-subtle flex items-start justify-between gap-2">
                  <div className="text-xs space-y-1">
                    <p className="font-semibold text-main">{ms.title}</p>
                    <p className="text-muted">Due: {formatDate(ms.dueDate)}</p>
                    <StatusBadge value={ms.status} />
                  </div>
                  {canManageTasks && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        toggleMilestoneMutation.mutate({
                          milestoneId: ms.id,
                          status: ms.status === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED',
                        })
                      }
                    >
                      {ms.status === 'COMPLETED' ? 'Reopen' : 'Done'}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Modal open={milestoneOpen} onClose={() => setMilestoneOpen(false)} title={`Add Milestone — ${p.code}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMilestoneMutation.mutate();
          }}
          className="space-y-3"
        >
          <Input placeholder="Milestone / Sprint Title" required value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} />
          <div>
            <label className="text-xs text-muted">Target Date (optional)</label>
            <Input type="date" value={milestoneDue} onChange={(e) => setMilestoneDue(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setMilestoneOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMilestoneMutation.isPending}>Create Milestone</Button>
          </div>
        </form>
      </Modal>

      <Modal open={taskModalOpen} onClose={() => setTaskModalOpen(false)} title={`Assign Task — ${p.code}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTaskMutation.mutate();
          }}
          className="space-y-3"
        >
          {taskError && <ErrorState message={taskError} />}
          <Select value={taskTemplate} onChange={(e) => setTaskTemplate(e.target.value)}>
            <option value="">Task Template (optional checklist)</option>
            <option value="API">API Endpoint Template (3 subtasks + criteria)</option>
            <option value="UI">UI Feature Template (3 subtasks + criteria)</option>
            <option value="BUG">Bug Fix Template (3 subtasks + criteria)</option>
          </Select>
          <Input placeholder="Task Title" required value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
          <Textarea rows={3} placeholder="Task Description" required value={taskDesc} onChange={(e) => setTaskDesc(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Assign Team Member</option>
              {teamUsers.map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.employeeId})
                </option>
              ))}
            </Select>
            <Select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted">Deadline (optional)</label>
            <Input type="date" value={taskDeadline} onChange={(e) => setTaskDeadline(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setTaskModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createTaskMutation.isPending}>Create &amp; Assign Task</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
