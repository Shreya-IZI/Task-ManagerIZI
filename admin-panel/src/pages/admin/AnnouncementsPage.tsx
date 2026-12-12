import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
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

export function AnnouncementsPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<'NORMAL' | 'IMPORTANT' | 'URGENT'>('NORMAL');
  const [departmentId, setDepartmentId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => api.get<{ departments: any[] }>('/users/meta/departments'),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['announcements'],
    queryFn: () => api.get<{ announcements: any[] }>('/announcements'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post<{ notifiedCount: number }>('/announcements', {
        title,
        message,
        priority,
        departmentId: departmentId || null,
      }),
    onSuccess: (res) => {
      setOpen(false);
      setTitle('');
      setMessage('');
      setPriority('NORMAL');
      setDepartmentId('');
      setError(null);
      setNotice(`Announcement broadcast to ${res.notifiedCount} team member(s).`);
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to post announcement'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/announcements/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['announcements'] }),
  });

  const announcements = data?.announcements ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-violet-500" /> Announcements &amp; Broadcasts
          </h1>
          <p className="text-xs text-muted">
            Post company-wide or team-specific notices that appear on user dashboards and notifications
          </p>
        </div>
        <Button onClick={() => { setError(null); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New Announcement
        </Button>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs flex items-center justify-between gap-2">
          <span className="text-blue-700 dark:text-blue-300 font-medium">{notice}</span>
          <button onClick={() => setNotice(null)} className="text-muted hover:text-main">✕</button>
        </div>
      )}

      {isLoading ? (
        <LoadingState label="Loading announcements..." />
      ) : announcements.length === 0 ? (
        <EmptyState
          title="No announcements posted yet"
          description="Broadcast updates, deadlines, or policy reminders to your teams."
        />
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <Card key={a.id}>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge value={a.priority === 'URGENT' ? 'CRITICAL' : a.priority === 'IMPORTANT' ? 'HIGH' : 'MEDIUM'} />
                  <h2 className="text-sm font-semibold text-main">{a.title}</h2>
                  <span className="text-xs px-2 py-0.5 rounded bg-panel border border-subtle text-muted">
                    {a.department ? a.department.name : 'All Teams'}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted">
                  <span>By {a.createdBy?.fullName} · {formatDateTime(a.createdAt)}</span>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(a.id)}
                    className="text-rose-500 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-main whitespace-pre-wrap">{a.message}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Broadcast Announcement">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <Input placeholder="Announcement Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as any)}>
              <option value="NORMAL">Normal</option>
              <option value="IMPORTANT">Important</option>
              <option value="URGENT">Urgent</option>
            </Select>
            <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">Company-wide (All Teams)</option>
              {(deptData?.departments ?? []).map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          </div>
          <Textarea rows={4} placeholder="Write announcement message..." required value={message} onChange={(e) => setMessage(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Broadcast</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
