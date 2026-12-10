import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { FolderGit2, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/primitives';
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
  const { data, isLoading, error } = useQuery({
    queryKey: ['project', id],
    queryFn: () => api.get<{ project: any }>(`/projects/${id}`),
    enabled: Boolean(id),
  });

  if (isLoading) return <LoadingState label="Loading project workspace..." />;
  if (error || !data) return <ErrorState message="Unable to load project workspace." />;

  const p = data.project;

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
          <CardHeader>
            <h2 className="text-sm font-semibold">Project Tasks ({p.tasks.length})</h2>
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
    </div>
  );
}
