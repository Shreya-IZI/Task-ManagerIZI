import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { api } from '@/lib/api';
import { Button, Card, CardContent, CardHeader } from '@/components/ui/primitives';
import { ErrorState, LoadingState } from '@/components/shared/StateViews';

export function ReportsAnalyticsPage() {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');

  const { data, isLoading, error } = useQuery({
    queryKey: ['reports', period],
    queryFn: () => api.get<{ period: string; rows: any[] }>(`/reports/${period}`),
  });

  if (isLoading) return <LoadingState label="Generating performance analytics..." />;
  if (error || !data) return <ErrorState message="Failed to load analytics report." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Performance Reports &amp; Analytics</h1>
          <p className="text-xs text-muted">
            Holistic quality index combining task complexity, proof approval rate, and collaboration
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-subtle bg-panel p-0.5">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-md text-xs capitalize cursor-pointer ${
                  period === p ? 'bg-blue-600 text-white' : 'text-muted hover:text-main'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <a href={api.downloadUrl(`/reports/${period}?format=csv`)}>
            <Button size="sm" variant="outline">
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </a>
          <a href={api.downloadUrl(`/reports/${period}?format=pdf`)}>
            <Button size="sm" variant="outline">
              <Download className="h-3.5 w-3.5" /> PDF
            </Button>
          </a>
        </div>
      </div>

      {data.rows.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Team Quality &amp; Delivery Index</h2>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.rows}>
                <XAxis dataKey="fullName" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#17212C',
                    borderColor: '#1e293b',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="qualityIndex" name="Quality Index" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-panel border-b border-subtle text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Assigned</th>
                <th className="px-4 py-3">Completed</th>
                <th className="px-4 py-3">Overdue</th>
                <th className="px-4 py-3">Proofs Approved</th>
                <th className="px-4 py-3">Work Logs</th>
                <th className="px-4 py-3">Quality Index</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {data.rows.map((r) => (
                <tr key={r.userId} className="hover:bg-slate-800/20">
                  <td className="px-4 py-3">
                    <p className="font-medium">{r.fullName}</p>
                    <p className="text-xs text-muted font-mono">{r.employeeId}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">{r.department}</td>
                  <td className="px-4 py-3 text-xs">{r.assignedTasks}</td>
                  <td className="px-4 py-3 text-xs text-emerald-400 font-semibold">{r.completedTasks}</td>
                  <td className="px-4 py-3 text-xs text-red-400">{r.overdueTasks}</td>
                  <td className="px-4 py-3 text-xs">
                    {r.approvedSubmissions} / {r.proofSubmissions}
                  </td>
                  <td className="px-4 py-3 text-xs">{r.workLogsSubmitted}</td>
                  <td className="px-4 py-3 text-xs font-bold text-blue-400">{r.qualityIndex}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
