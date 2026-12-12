import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, GitBranch } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime } from '@/lib/utils';
import { Button, Card, CardContent, CardHeader, Input } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function GitHubActivityPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['git-activities'],
    queryFn: () => api.get<{ activities: any[] }>('/git-activities'),
  });

  if (isLoading) return <LoadingState label="Loading GitHub activity..." />;
  if (error || !data) return <ErrorState message="Failed to load GitHub activities." />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-2">
          <GitBranch className="h-5 w-5 text-blue-400" /> GitHub Activity Stream
        </h1>
        <p className="text-xs text-muted">
          Commits, branches, and pull requests linked automatically via task IDs (e.g., GCS-104)
        </p>
      </div>

      {data.activities.length === 0 ? (
        <EmptyState
          title="No GitHub events recorded yet"
          description="Configure your repository webhook to POST to /api/webhooks/github."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="divide-y divide-slate-800/60">
            {data.activities.map((a) => (
              <div key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge value={a.eventType} />
                    <span className="font-mono text-xs text-muted">{a.repository}</span>
                    {a.branch && <span className="font-mono text-xs text-blue-400">{a.branch}</span>}
                    {a.task && (
                      <span className="font-mono text-xs bg-blue-500/10 text-blue-400 px-1.5 py-0.5 rounded">
                        {a.task.code}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium">{a.commitMessage || a.pullRequestTitle || 'Branch event'}</p>
                  <p className="text-xs text-muted">Author: {a.authorName}</p>
                </div>
                <span className="text-xs text-muted shrink-0">{formatDateTime(a.eventTimestamp)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<{ notifications: any[]; unreadCount: number }>('/notifications'),
  });

  const markRead = useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (isLoading) return <LoadingState label="Loading notifications..." />;
  const notifications = data?.notifications ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Bell className="h-5 w-5 text-blue-400" /> Notification Centre
          </h1>
          <p className="text-xs text-muted">{data?.unreadCount ?? 0} unread notifications</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => markAll.mutate()}>
          <CheckCheck className="h-4 w-4" /> Mark All Read
        </Button>
      </div>

      {notifications.length === 0 ? (
        <EmptyState title="You're all caught up" description="New task assignments and proof review updates will appear here." />
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <Card key={n.id} className={n.isRead ? 'opacity-70' : 'border-blue-500/40'}>
              <CardContent className="p-4 flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={n.type} />
                    <span className="text-sm font-semibold">{n.title}</span>
                  </div>
                  <p className="text-xs text-muted mt-1">{n.message}</p>
                  <span className="text-[11px] text-muted mt-1 block">{formatDateTime(n.createdAt)}</span>
                </div>
                {!n.isRead && (
                  <Button size="sm" variant="ghost" onClick={() => markRead.mutate(n.id)}>
                    Mark read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileSettingsPage() {
  const { user, refetchUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [designation, setDesignation] = useState(user?.designation || '');
  const [emailNotify, setEmailNotify] = useState(user?.emailNotify ?? true);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (avatarFile) {
        const fd = new FormData();
        fd.append('fullName', fullName);
        fd.append('designation', designation);
        fd.append('emailNotify', String(emailNotify));
        fd.append('avatar', avatarFile);
        await api.patch('/users/me/profile', fd);
      }
      return api.patch('/auth/me', {
        fullName,
        designation,
        emailNotify,
        ...(newPassword ? { currentPassword, newPassword } : {}),
      });
    },
    onSuccess: async () => {
      setErr(null);
      setMsg('Profile updated successfully.');
      setAvatarFile(null);
      setCurrentPassword('');
      setNewPassword('');
      await refetchUser();
    },
    onError: (e) => {
      setMsg(null);
      setErr(e instanceof ApiError ? e.message : 'Update failed');
    },
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold">Profile &amp; Security Settings</h1>
        <p className="text-xs text-muted">Manage your profile, email preferences, and password</p>
      </div>

      {err && <ErrorState message={err} />}
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-sm">
          {msg}
        </div>
      )}

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Account Details</h2>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-muted block mb-1">Employee ID</span>
                <Input value={user?.employeeId || ''} disabled />
              </div>
              <div>
                <span className="text-muted block mb-1">Email</span>
                <Input value={user?.email || ''} disabled />
              </div>
            </div>
            <div>
              <label className="text-xs text-muted">Full Name</label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div>
              <label className="text-xs text-muted">Designation</label>
              <Input value={designation} onChange={(e) => setDesignation(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-muted block mb-1">Profile Photo (optional)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setAvatarFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#6347F5] file:text-white file:cursor-pointer"
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={emailNotify}
                onChange={(e) => setEmailNotify(e.target.checked)}
                className="accent-blue-500"
              />
              <span>Receive email notifications for task assignments &amp; proof reviews</span>
            </label>

            <div className="pt-4 border-t border-subtle space-y-3">
              <h3 className="text-xs font-semibold uppercase text-muted">Change Password (optional)</h3>
              <Input
                type="password"
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <Input
                type="password"
                placeholder="New password (min 10 characters)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>

            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Changes'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
