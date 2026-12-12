import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Columns3, List, Search } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Card, Input, Select } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

const TASK_COLUMNS = [
  'BACKLOG',
  'ASSIGNED',
  'IN_PROGRESS',
  'UNDER_REVIEW',
  'CHANGES_REQUESTED',
  'BLOCKED',
  'COMPLETED',
] as const;

interface TaskItem {
  id: string;
  code: string;
  title: string;
  status: string;
  priority: string;
  workstream: string | null;
  deadline: string | null;
  project: { id: string; code: string; name: string };
  assignments: Array<{ user: { id: string; fullName: string; employeeId: string } }>;
  _count: { proofSubmissions: number; comments: number; subtasks: number };
}

export function TasksPage({ scope = 'mine' }: { scope?: 'mine' | 'all' }) {
  const queryClient = useQueryClient();
  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [dragError, setDragError] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['tasks', scope, search, priorityFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (scope === 'mine') params.set('mine', 'true');
      if (search) params.set('search', search);
      if (priorityFilter) params.set('priority', priorityFilter);
      return api.get<{ tasks: TaskItem[] }>(`/tasks?${params.toString()}`);
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.patch(`/tasks/${id}`, { status }),
    onSuccess: () => {
      setDragError(null);
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => {
      setDragError(err instanceof ApiError ? err.message : 'Status update not permitted');
    },
  });

  if (error) return <ErrorState message="Failed to load tasks." />;

  const tasks = data?.tasks ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {scope === 'mine' ? 'My Assigned Tasks' : 'All Organisation Tasks'}
          </h1>
          <p className="text-xs text-muted">
            Drag cards across columns or open any task to submit Proof of Work.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="h-4 w-4 text-muted absolute left-3 top-2.5" />
            <Input
              placeholder="Search code or title..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            className="w-36"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </Select>

          <div className="flex rounded-lg border border-subtle bg-panel p-0.5">
            <button
              onClick={() => setView('kanban')}
              className={`px-2.5 py-1.5 rounded-md text-xs flex items-center gap-1.5 cursor-pointer ${
                view === 'kanban' ? 'bg-blue-600 text-white' : 'text-muted hover:text-main'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" /> Kanban
            </button>
            <button
              onClick={() => setView('table')}
              className={`px-2.5 py-1.5 rounded-md text-xs flex items-center gap-1.5 cursor-pointer ${
                view === 'table' ? 'bg-blue-600 text-white' : 'text-muted hover:text-main'
              }`}
            >
              <List className="h-3.5 w-3.5" /> Table
            </button>
          </div>
        </div>
      </div>

      {dragError && <ErrorState message={dragError} />}

      {isLoading ? (
        <LoadingState label="Loading tasks..." />
      ) : tasks.length === 0 ? (
        <EmptyState title="No tasks match your filters" description="Try clearing the search or priority filter." />
      ) : view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-3 items-stretch">
          {TASK_COLUMNS.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col);
            return (
              <div
                key={col}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggingId) {
                    statusMutation.mutate({ id: draggingId, status: col });
                    setDraggingId(null);
                  }
                }}
                className="w-[260px] shrink-0 bg-panel/70 border border-subtle rounded-xl p-3 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {col.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-surface border border-subtle text-muted">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-2.5 min-h-[120px]">
                  {colTasks.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => setDraggingId(t.id)}
                      className="p-3 rounded-lg bg-surface border border-subtle hover:border-blue-500/40 cursor-grab active:cursor-grabbing space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/tasks/${t.id}`}
                          className="font-mono text-xs font-semibold text-blue-400 hover:underline"
                        >
                          {t.code}
                        </Link>
                        <StatusBadge value={t.priority} />
                      </div>
                      <Link to={`/tasks/${t.id}`} className="block text-xs font-medium text-main hover:text-blue-400">
                        {t.title}
                      </Link>
                      <div className="flex items-center justify-between text-[11px] text-muted pt-1 border-t border-subtle/60">
                        <span>
                          {t.status === 'COMPLETED' && t._count.proofSubmissions === 0 ? (
                            <span className="text-rose-500 font-semibold">Done - proof missing</span>
                          ) : (
                            `${t._count.proofSubmissions} proofs`
                          )}
                        </span>
                        <span>
                          {t.deadline ? (
                            formatDate(t.deadline)
                          ) : (
                            <span className="text-amber-500 font-semibold">No due date</span>
                          )}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-panel border-b border-subtle text-xs text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Deadline</th>
                  <th className="px-4 py-3">Proofs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-800/20">
                    <td className="px-4 py-3 font-mono text-xs text-blue-400">
                      <Link to={`/tasks/${t.id}`} className="hover:underline">
                        {t.code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-medium">
                      <Link to={`/tasks/${t.id}`} className="hover:text-blue-400">
                        {t.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">{t.project.name}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={t.priority} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={t.status} />
                      {t.status === 'COMPLETED' && t._count.proofSubmissions === 0 && (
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
                    <td className="px-4 py-3 text-xs text-muted">{t._count.proofSubmissions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
