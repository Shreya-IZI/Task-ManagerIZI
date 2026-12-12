import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ExternalLink, FileText, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Button, Card, CardContent, CardHeader, Input } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

export function ProofReviewQueuePage() {
  const queryClient = useQueryClient();
  const [commentsById, setCommentsById] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['proofs', 'queue'],
    queryFn: () => api.get<{ proofs: any[] }>('/proofs/queue'),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision, comments }: { id: string; decision: string; comments: string }) =>
      api.post(`/proofs/${id}/review`, { decision, comments }),
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['proofs', 'queue'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Review failed'),
  });

  if (isLoading) return <LoadingState label="Loading proof review queue..." />;

  const proofs = data?.proofs ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-400" /> Proof of Work Review Queue
        </h1>
        <p className="text-xs text-muted">
          Inspect developer evidence, test results, and GitHub links before approving completion
        </p>
      </div>

      {error && <ErrorState message={error} />}

      {proofs.length === 0 ? (
        <EmptyState
          title="No proofs awaiting review"
          description="Submitted proof of work items from developers will appear here."
        />
      ) : (
        <div className="space-y-4">
          {proofs.map((p) => {
            const comment = commentsById[p.id] || '';
            return (
              <Card key={p.id}>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-blue-400">
                      {p.submissionCode}
                    </span>
                    <Link to={`/tasks/${p.task.id}`} className="text-sm font-semibold hover:text-blue-400">
                      {p.task.code}: {p.task.title}
                    </Link>
                    <StatusBadge value={p.evidenceCategory} />
                  </div>
                  <span className="text-xs text-muted">
                    {p.submittedBy.fullName} · {formatDateTime(p.submittedAt)}
                  </span>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-main whitespace-pre-wrap">{p.workDescription}</p>

                  {p.attachments?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {p.attachments.map((att: any) => (
                        <a
                          key={att.id}
                          href={att.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-panel border border-subtle text-xs text-blue-400 hover:underline"
                        >
                          <FileText className="h-3.5 w-3.5" /> {att.originalName}
                        </a>
                      ))}
                    </div>
                  )}

                  {p.links?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {p.links.map((lnk: any) => (
                        <a
                          key={lnk.id}
                          href={lnk.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-panel border border-subtle text-xs text-emerald-400 hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> {lnk.label}
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="pt-3 border-t border-subtle flex flex-col sm:flex-row gap-2">
                    <Input
                      placeholder="Review comments (required)..."
                      value={comment}
                      onChange={(e) => setCommentsById({ ...commentsById, [p.id]: e.target.value })}
                    />
                    <div className="flex gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="success"
                        disabled={!comment.trim()}
                        onClick={() => reviewMutation.mutate({ id: p.id, decision: 'APPROVED', comments: comment })}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!comment.trim()}
                        onClick={() =>
                          reviewMutation.mutate({ id: p.id, decision: 'CHANGES_REQUESTED', comments: comment })
                        }
                      >
                        Request Changes
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={!comment.trim()}
                        onClick={() => reviewMutation.mutate({ id: p.id, decision: 'REJECTED', comments: comment })}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
