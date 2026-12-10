import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Settings2 } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/primitives';
import { ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function AuditLogsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => api.get<{ logs: any[] }>('/audit-logs'),
  });

  if (isLoading) return <LoadingState label="Loading append-only audit trail..." />;
  if (error || !data) return <ErrorState message="Unable to load audit logs." />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Activity className="h-5 w-5 text-emerald-400" /> System Audit Trail
        </h1>
        <p className="text-xs text-muted">Immutable append-only log of security, task, and proof events</p>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-panel border-b border-subtle text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {data.logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/20">
                  <td className="px-4 py-3 text-muted whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                  <td className="px-4 py-3 font-medium">
                    {log.user ? `${log.user.fullName} (${log.user.employeeId})` : 'System / Webhook'}
                  </td>
                  <td className="px-4 py-3"><StatusBadge value={log.action} /></td>
                  <td className="px-4 py-3 font-mono text-blue-400">{log.entityType}</td>
                  <td className="px-4 py-3 font-mono text-muted max-w-md truncate">
                    {log.newValue ? JSON.stringify(log.newValue) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function SystemConfigPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['system-settings'],
    queryFn: () => api.get<{ settings: Array<{ key: string; value: any }> }>('/system-settings'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: Record<string, unknown> }) =>
      api.put(`/system-settings/${key}`, { value }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['system-settings'] }),
  });

  if (isLoading) return <LoadingState label="Loading system configuration..." />;
  if (error || !data) return <ErrorState message="Failed to load system settings." />;

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Settings2 className="h-5 w-5 text-blue-400" /> System Configuration
        </h1>
        <p className="text-xs text-muted">Super Admin integration and notification controls</p>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Feature &amp; Integration Flags</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.settings.map((s) => (
            <div key={s.key} className="flex items-center justify-between p-3 rounded-lg bg-panel border border-subtle">
              <div>
                <p className="font-mono text-xs font-semibold text-main">{s.key}</p>
                <p className="text-xs text-muted">{JSON.stringify(s.value)}</p>
              </div>
              {'enabled' in s.value && (
                <input
                  type="checkbox"
                  checked={Boolean(s.value.enabled)}
                  onChange={(e) =>
                    updateMutation.mutate({
                      key: s.key,
                      value: { ...s.value, enabled: e.target.checked },
                    })
                  }
                  className="h-4 w-4 accent-blue-500 cursor-pointer"
                />
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
