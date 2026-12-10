import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightCircle, Lightbulb, Plus, ThumbsUp } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Card, CardContent, CardHeader, Input, Modal, Select, Textarea } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

const CATEGORIES = [
  'PRODUCT_IDEA',
  'NEW_FEATURE',
  'TECHNICAL_IMPROVEMENT',
  'AUTOMATION',
  'ARCHITECTURE',
  'PERFORMANCE',
  'BUG_PREVENTION',
];

export function IdeasPage() {
  const { isLeadOrAbove } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('TECHNICAL_IMPROVEMENT');
  const [problemStatement, setProblemStatement] = useState('');
  const [proposedSolution, setProposedSolution] = useState('');
  const [expectedBenefit, setExpectedBenefit] = useState('');
  const [technicalFeasibility, setTechnicalFeasibility] = useState('High');
  const [estimatedEffort, setEstimatedEffort] = useState('3 days');
  const [error, setError] = useState<string | null>(null);

  const [convertIdea, setConvertIdea] = useState<any | null>(null);
  const [targetProjectId, setTargetProjectId] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['ideas'],
    queryFn: () => api.get<{ ideas: any[] }>('/ideas'),
  });

  const { data: projData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ projects: any[] }>('/projects'),
    enabled: isLeadOrAbove,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['ideas'] });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/ideas', {
        title,
        category,
        problemStatement,
        proposedSolution,
        expectedBenefit,
        technicalFeasibility,
        estimatedEffort,
      }),
    onSuccess: () => {
      setOpen(false);
      setTitle('');
      setProblemStatement('');
      setProposedSolution('');
      setExpectedBenefit('');
      setError(null);
      invalidate();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Failed to submit idea'),
  });

  const voteMutation = useMutation({
    mutationFn: (id: string) => api.post(`/ideas/${id}/vote`),
    onSuccess: invalidate,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/ideas/${id}`, { status }),
    onSuccess: invalidate,
  });

  const convertMutation = useMutation({
    mutationFn: () =>
      api.post(`/ideas/${convertIdea.id}/convert-to-task`, { projectId: targetProjectId }),
    onSuccess: () => {
      setConvertIdea(null);
      setTargetProjectId('');
      invalidate();
    },
  });

  if (isLoading) return <LoadingState label="Loading innovation workspace..." />;

  const ideas = data?.ideas ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-amber-400" /> Ideas &amp; Innovation
          </h1>
          <p className="text-xs text-muted">
            Propose technical improvements, automation, and new features
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Propose Idea
        </Button>
      </div>

      {ideas.length === 0 ? (
        <EmptyState
          title="No technical ideas proposed yet"
          description="Share an architecture improvement, automation, or product feature."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {ideas.map((idea) => (
            <Card key={idea.id}>
              <CardHeader className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-blue-400">{idea.ideaCode}</span>
                    <StatusBadge value={idea.category} />
                    <StatusBadge value={idea.status} />
                  </div>
                  <h3 className="text-base font-semibold mt-1">{idea.title}</h3>
                  <p className="text-xs text-muted">by {idea.submittedBy.fullName}</p>
                </div>
                <Button
                  size="sm"
                  variant={idea.hasVoted ? 'primary' : 'outline'}
                  onClick={() => voteMutation.mutate(idea.id)}
                >
                  <ThumbsUp className="h-3.5 w-3.5" /> {idea.voteCount}
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div>
                  <span className="text-muted font-semibold uppercase">Problem</span>
                  <p className="text-main mt-0.5">{idea.problemStatement}</p>
                </div>
                <div>
                  <span className="text-muted font-semibold uppercase">Proposed Solution</span>
                  <p className="text-main mt-0.5">{idea.proposedSolution}</p>
                </div>
                <div className="flex flex-wrap gap-4 pt-2 border-t border-subtle text-muted">
                  <span>Benefit: <strong className="text-main">{idea.expectedBenefit}</strong></span>
                  <span>Effort: <strong className="text-main">{idea.estimatedEffort}</strong></span>
                </div>

                {isLeadOrAbove && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-subtle">
                    <Select
                      className="w-40 h-8 text-xs"
                      value={idea.status}
                      onChange={(e) => statusMutation.mutate({ id: idea.id, status: e.target.value })}
                    >
                      <option value="PROPOSED">Proposed</option>
                      <option value="UNDER_REVIEW">Under Review</option>
                      <option value="APPROVED">Approved</option>
                      <option value="REJECTED">Rejected</option>
                      <option value="IN_DEVELOPMENT">In Development</option>
                      <option value="IMPLEMENTED">Implemented</option>
                    </Select>
                    {idea.status === 'APPROVED' && !idea.convertedTaskId && (
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => {
                          setConvertIdea(idea);
                          setTargetProjectId(projData?.projects[0]?.id || '');
                        }}
                      >
                        <ArrowRightCircle className="h-3.5 w-3.5" /> Convert to Task
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Propose Technical Idea">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          {error && <ErrorState message={error} />}
          <Input placeholder="Idea Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
            ))}
          </Select>
          <Textarea rows={2} placeholder="Problem Statement" required value={problemStatement} onChange={(e) => setProblemStatement(e.target.value)} />
          <Textarea rows={2} placeholder="Proposed Solution" required value={proposedSolution} onChange={(e) => setProposedSolution(e.target.value)} />
          <Input placeholder="Expected Benefit" required value={expectedBenefit} onChange={(e) => setExpectedBenefit(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Feasibility (High/Med)" required value={technicalFeasibility} onChange={(e) => setTechnicalFeasibility(e.target.value)} />
            <Input placeholder="Estimated Effort" required value={estimatedEffort} onChange={(e) => setEstimatedEffort(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Submit Idea</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(convertIdea)}
        onClose={() => setConvertIdea(null)}
        title={`Convert ${convertIdea?.ideaCode} to Task`}
      >
        <div className="space-y-4">
          <p className="text-xs text-muted">Select the target project for this task:</p>
          <Select value={targetProjectId} onChange={(e) => setTargetProjectId(e.target.value)}>
            {(projData?.projects ?? []).map((p: any) => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConvertIdea(null)}>Cancel</Button>
            <Button onClick={() => convertMutation.mutate()} disabled={!targetProjectId}>
              Create Task
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
