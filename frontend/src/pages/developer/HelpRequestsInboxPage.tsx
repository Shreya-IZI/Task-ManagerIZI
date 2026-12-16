import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { HelpCircle } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Button, Card, CardContent, CardHeader, Input, Select } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function HelpRequestsInboxPage() {
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [myAvailability, setMyAvailability] = useState('AVAILABLE');
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['help-requests', 'inbox'],
    queryFn: () => api.get<{ requests: any[] }>('/tasks/help-requests/inbox'),
  });

  const availabilityMutation = useMutation({
    mutationFn: (availabilityStatus: string) =>
      api.patch('/users/me/availability', { availabilityStatus }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users', 'availability'] }),
  });

  const respondMutation = useMutation({
    mutationFn: ({
      requestId,
      status,
      availabilityNote,
    }: {
      requestId: string;
      status: 'ACCEPTED' | 'BUSY' | 'RESOLVED';
      availabilityNote?: string;
    }) => api.patch(`/tasks/help-requests/${requestId}`, { status, availabilityNote }),
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['help-requests', 'inbox'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to respond'),
  });

  if (isLoading) return <LoadingState label="Loading help requests..." />;

  const requests = data?.requests ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Help Requests Inbox</h1>
          <p className="text-xs text-muted">
            Check teammate help requests, update your availability, and respond
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">My Availability:</span>
          <Select
            className="w-40 text-xs"
            value={myAvailability}
            onChange={(e) => {
              setMyAvailability(e.target.value);
              availabilityMutation.mutate(e.target.value);
            }}
          >
            <option value="AVAILABLE">Available</option>
            <option value="BUSY">Busy</option>
            <option value="IN_MEETING">In Meeting</option>
            <option value="AWAY">Away</option>
          </Select>
        </div>
      </div>

      {error && <ErrorState message={error} />}

      {requests.length === 0 ? (
        <EmptyState
          title="No help requests right now"
          description="When a teammate asks for help on a task, it will appear here."
        />
      ) : (
        <div className="space-y-3">
          {requests.map((hr: any) => (
            <Card key={hr.id}>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <HelpCircle className="h-4 w-4 text-amber-400" />
                  <Link to={`/tasks/${hr.task.id}`} className="font-mono font-semibold text-blue-400 hover:underline">
                    {hr.task.code}
                  </Link>
                  <span className="text-muted">· {hr.task.title}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <StatusBadge value={hr.status} />
                  <span className="text-muted">{formatDateTime(hr.createdAt)}</span>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="text-xs text-muted">
                  <strong className="text-main">{hr.requester.fullName}</strong> ({hr.requester.employeeId}) asked{' '}
                  <strong className="text-main">{hr.helper ? hr.helper.fullName : 'Anyone in Team'}</strong>
                </div>
                <p className="text-main">{hr.message}</p>
                {hr.availabilityNote && (
                  <div className="text-xs p-2.5 rounded-lg bg-panel border border-subtle">
                    <span className="text-muted">Response from {hr.respondedBy?.fullName || 'Teammate'}: </span>
                    <span className="text-main">{hr.availabilityNote}</span>
                  </div>
                )}
                {hr.status !== 'RESOLVED' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Input
                      className="flex-1 text-xs"
                      placeholder="Availability note (e.g. Free now to pair)..."
                      value={notes[hr.id] ?? ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [hr.id]: e.target.value }))}
                    />
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() =>
                        respondMutation.mutate({
                          requestId: hr.id,
                          status: 'ACCEPTED',
                          availabilityNote: notes[hr.id],
                        })
                      }
                    >
                      I&apos;m Available
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        respondMutation.mutate({
                          requestId: hr.id,
                          status: 'BUSY',
                          availabilityNote: notes[hr.id],
                        })
                      }
                    >
                      Busy
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        respondMutation.mutate({
                          requestId: hr.id,
                          status: 'RESOLVED',
                          availabilityNote: notes[hr.id],
                        })
                      }
                    >
                      Resolve
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
