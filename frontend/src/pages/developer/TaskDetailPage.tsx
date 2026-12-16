import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  CheckSquare,
  Clock,
  ExternalLink,
  FileText,
  GitBranch,
  HelpCircle,
  Link2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Square,
  Upload,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/utils';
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
import { ErrorState, LoadingState, StatusBadge } from '@/components/shared/StateViews';

const PROOF_CATEGORIES = [
  'SCREENSHOT',
  'SCREEN_RECORDING',
  'VIDEO',
  'PDF_REPORT',
  'TECHNICAL_DOC',
  'TEST_RESULTS',
  'GITHUB_COMMIT',
  'PULL_REQUEST',
  'BRANCH',
  'EXTERNAL_DOC',
];

export function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { isLeadOrAbove } = useAuth();
  const queryClient = useQueryClient();

  const [commentText, setCommentText] = useState('');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [proofModalOpen, setProofModalOpen] = useState(false);
  const [workDescription, setWorkDescription] = useState('');
  const [evidenceCategory, setEvidenceCategory] = useState('PULL_REQUEST');
  const [testingPerformed, setTestingPerformed] = useState('');
  const [testingResult, setTestingResult] = useState('');
  const [linkLabel, setLinkLabel] = useState('GitHub Pull Request');
  const [linkUrl, setLinkUrl] = useState('');
  const [files, setFiles] = useState<FileList | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [reviewComment, setReviewComment] = useState('');
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [helperId, setHelperId] = useState('');
  const [helpMessage, setHelpMessage] = useState('');
  const [helpResponseNotes, setHelpResponseNotes] = useState<Record<string, string>>({});
  const [myAvailability, setMyAvailability] = useState('AVAILABLE');
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [timerRunning]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['task', id],
    queryFn: () => api.get<{ task: any }>(`/tasks/${id}`),
    enabled: Boolean(id),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['task', id] });

  const statusMutation = useMutation({
    mutationFn: (status: string) => api.patch(`/tasks/${id}`, { status }),
    onSuccess: () => {
      setActionError(null);
      invalidate();
    },
    onError: (err) => setActionError(err instanceof ApiError ? err.message : 'Status update failed'),
  });

  const commentMutation = useMutation({
    mutationFn: (content: string) => api.post(`/tasks/${id}/comments`, { content }),
    onSuccess: () => {
      setCommentText('');
      invalidate();
    },
  });

  const subtaskMutation = useMutation({
    mutationFn: ({ subtaskId, isCompleted }: { subtaskId: string; isCompleted: boolean }) =>
      api.patch(`/tasks/${id}/subtasks/${subtaskId}`, { isCompleted }),
    onSuccess: invalidate,
  });

  const addSubtaskMutation = useMutation({
    mutationFn: (title: string) => api.post(`/tasks/${id}/subtasks`, { title }),
    onSuccess: () => {
      setNewSubtaskTitle('');
      invalidate();
    },
  });

  const criteriaMutation = useMutation({
    mutationFn: ({ criteriaId, isMet }: { criteriaId: string; isMet: boolean }) =>
      api.patch(`/tasks/${id}/criteria/${criteriaId}`, { isMet }),
    onSuccess: invalidate,
  });

  const submitProofMutation = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('workDescription', workDescription);
      fd.append('evidenceCategory', evidenceCategory);
      fd.append('testingPerformed', testingPerformed);
      fd.append('testingResult', testingResult);
      fd.append('submitNow', 'true');
      if (linkUrl.trim()) {
        fd.append(
          'links',
          JSON.stringify([{ label: linkLabel || 'Reference Link', url: linkUrl.trim(), linkType: evidenceCategory }])
        );
      }
      if (files) {
        Array.from(files).forEach((f) => fd.append('files', f));
      }
      return api.post(`/tasks/${id}/proofs`, fd);
    },
    onSuccess: () => {
      setProofModalOpen(false);
      setWorkDescription('');
      setTestingPerformed('');
      setTestingResult('');
      setLinkUrl('');
      setFiles(null);
      setProofError(null);
      setActionError(null);
      invalidate();
    },
    onError: (err) => setProofError(err instanceof ApiError ? err.message : 'Proof submission failed'),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ proofId, decision, comments }: { proofId: string; decision: string; comments: string }) =>
      api.post(`/proofs/${proofId}/review`, { decision, comments }),
    onSuccess: () => {
      setReviewComment('');
      setActionError(null);
      invalidate();
    },
    onError: (err) => setActionError(err instanceof ApiError ? err.message : 'Review failed'),
  });

  const { data: availabilityData } = useQuery({
    queryKey: ['users', 'availability'],
    queryFn: () => api.get<{ users: any[] }>('/users/availability'),
  });

  const { data: allTasksData } = useQuery({
    queryKey: ['tasks', 'dependency-options'],
    queryFn: () => api.get<{ tasks: any[] }>('/tasks'),
  });

  const dependencyMutation = useMutation({
    mutationFn: (blockedByTaskId: string | null) =>
      api.patch(`/tasks/${id}`, { blockedByTaskId }),
    onSuccess: invalidate,
  });

  const saveTimerMutation = useMutation({
    mutationFn: (addedHours: number) =>
      api.patch(`/tasks/${id}`, { actualHours: Number(addedHours.toFixed(2)) }),
    onSuccess: () => {
      setTimerRunning(false);
      setElapsedSec(0);
      invalidate();
    },
  });

  const availabilityMutation = useMutation({
    mutationFn: (availabilityStatus: string) =>
      api.patch('/users/me/availability', { availabilityStatus }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users', 'availability'] }),
  });

  const helpRequestMutation = useMutation({
    mutationFn: () =>
      api.post(`/tasks/${id}/help-requests`, {
        message: helpMessage,
        helperId: helperId || null,
      }),
    onSuccess: () => {
      setHelpModalOpen(false);
      setHelpMessage('');
      setHelperId('');
      setActionError(null);
      invalidate();
    },
    onError: (err) => setActionError(err instanceof ApiError ? err.message : 'Failed to request help'),
  });

  const helpRespondMutation = useMutation({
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
      setActionError(null);
      invalidate();
    },
    onError: (err) => setActionError(err instanceof ApiError ? err.message : 'Failed to respond'),
  });

  if (isLoading) return <LoadingState label="Loading task workspace..." />;
  if (error || !data) return <ErrorState message="Unable to load task details." />;

  const task = data.task;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-sm font-semibold text-blue-400">{task.code}</span>
            <span className="text-xs text-muted">· {task.project.name}</span>
            <StatusBadge value={task.priority} />
            <StatusBadge value={task.status} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{task.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-44"
            value={task.status}
            onChange={(e) => statusMutation.mutate(e.target.value)}
          >
            <option value="BACKLOG">Backlog</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="CHANGES_REQUESTED">Changes Requested</option>
            <option value="BLOCKED">Blocked</option>
            {isLeadOrAbove && <option value="COMPLETED">Completed</option>}
          </Select>

          <Button variant="outline" onClick={() => setHelpModalOpen(true)}>
            <HelpCircle className="h-4 w-4" /> Ask for Help
          </Button>
          <Button onClick={() => setProofModalOpen(true)}>
            <Upload className="h-4 w-4" /> Submit Proof of Work
          </Button>
        </div>
      </div>

      {actionError && <ErrorState message={actionError} />}

      {task.status === 'BLOCKED' && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="text-amber-600 dark:text-amber-300 font-medium">
            This task is Blocked — log a row on <strong>Blockers</strong> saying who must decide or deliver.
          </span>
          <Link to="/rd-engineering" className="text-blue-500 font-semibold hover:underline">
            Open Blockers →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Description &amp; Scope</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-main whitespace-pre-wrap">{task.description}</p>

              {task.acceptanceCriteria?.length > 0 && (
                <div className="pt-4 border-t border-subtle space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Acceptance Criteria
                  </h3>
                  {task.acceptanceCriteria.map((ac: any) => (
                    <label
                      key={ac.id}
                      className="flex items-start gap-2.5 text-sm p-2 rounded-lg bg-panel border border-subtle"
                    >
                      <input
                        type="checkbox"
                        checked={ac.isMet}
                        disabled={!isLeadOrAbove}
                        onChange={(e) =>
                          criteriaMutation.mutate({ criteriaId: ac.id, isMet: e.target.checked })
                        }
                        className="mt-1 accent-emerald-500"
                      />
                      <span className={ac.isMet ? 'line-through text-muted' : 'text-main'}>
                        {ac.description}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-subtle space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <CheckSquare className="h-3.5 w-3.5" /> Subtasks ({task.subtasks?.length ?? 0})
                </h3>
                {(task.subtasks ?? []).map((st: any) => (
                  <label
                    key={st.id}
                    className="flex items-center gap-2.5 text-sm p-2 rounded-lg bg-panel border border-subtle cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={st.isCompleted}
                      onChange={(e) =>
                        subtaskMutation.mutate({ subtaskId: st.id, isCompleted: e.target.checked })
                      }
                      className="accent-blue-500"
                    />
                    <span className={st.isCompleted ? 'line-through text-muted' : 'text-main'}>
                      {st.title}
                    </span>
                  </label>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newSubtaskTitle.trim().length >= 2) {
                      addSubtaskMutation.mutate(newSubtaskTitle.trim());
                    }
                  }}
                  className="flex gap-2 pt-1"
                >
                  <Input
                    placeholder="Add a subtask..."
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="outline" disabled={addSubtaskMutation.isPending}>
                    Add
                  </Button>
                </form>
              </div>
            </CardContent>
          </Card>

          {/* Proof of Work Section */}
          <Card>
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold">Proof of Work &amp; Revision History</h2>
              </div>
              <Button size="sm" variant="outline" onClick={() => setProofModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> New Submission
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {task.proofSubmissions.length === 0 ? (
                <p className="text-sm text-muted py-4 text-center">
                  No proof submissions yet. Upload screenshots, videos, reports, or GitHub PR links.
                </p>
              ) : (
                task.proofSubmissions.map((proof: any) => (
                  <div
                    key={proof.id}
                    className="p-4 rounded-xl bg-panel border border-subtle space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-400">
                          {proof.submissionCode}
                        </span>
                        <StatusBadge value={proof.evidenceCategory} />
                        <StatusBadge value={proof.reviewStatus} />
                      </div>
                      <span className="text-xs text-muted">
                        By {proof.submittedBy.fullName} · {formatDateTime(proof.submittedAt || proof.createdAt)}
                      </span>
                    </div>

                    <p className="text-sm text-main whitespace-pre-wrap">{proof.workDescription}</p>

                    {(proof.testingPerformed || proof.testingResult) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-surface p-3 rounded-lg border border-subtle">
                        <div>
                          <span className="text-muted block">Testing Performed</span>
                          <span className="text-main">{proof.testingPerformed || '—'}</span>
                        </div>
                        <div>
                          <span className="text-muted block">Testing Result</span>
                          <span className="text-main">{proof.testingResult || '—'}</span>
                        </div>
                      </div>
                    )}

                    {proof.attachments?.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {proof.attachments.map((att: any) => (
                          <a
                            key={att.id}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface border border-subtle text-xs text-blue-400 hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            {att.originalName}
                          </a>
                        ))}
                      </div>
                    )}

                    {proof.links?.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {proof.links.map((lnk: any) => (
                          <a
                            key={lnk.id}
                            href={lnk.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface border border-subtle text-xs text-emerald-400 hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {lnk.label}
                          </a>
                        ))}
                      </div>
                    )}

                    {proof.reviews?.length > 0 && (
                      <div className="pt-2 border-t border-subtle space-y-1.5">
                        {proof.reviews.map((rev: any) => (
                          <div key={rev.id} className="text-xs flex items-start justify-between gap-2">
                            <span>
                              <strong className="text-main">{rev.reviewer.fullName}</strong>{' '}
                              <StatusBadge value={rev.decision} className="mx-1" />: {rev.comments}
                            </span>
                            <span className="text-muted shrink-0">{formatDateTime(rev.reviewedAt)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {isLeadOrAbove &&
                      (proof.reviewStatus === 'SUBMITTED' || proof.reviewStatus === 'UNDER_REVIEW') && (
                        <div className="pt-3 border-t border-subtle space-y-2">
                          <Input
                            placeholder="Add review feedback (required)..."
                            value={reviewComment}
                            onChange={(e) => setReviewComment(e.target.value)}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="success"
                              disabled={!reviewComment.trim()}
                              onClick={() =>
                                reviewMutation.mutate({
                                  proofId: proof.id,
                                  decision: 'APPROVED',
                                  comments: reviewComment,
                                })
                              }
                            >
                              Approve Proof
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={!reviewComment.trim()}
                              onClick={() =>
                                reviewMutation.mutate({
                                  proofId: proof.id,
                                  decision: 'CHANGES_REQUESTED',
                                  comments: reviewComment,
                                })
                              }
                            >
                              Request Changes
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={!reviewComment.trim()}
                              onClick={() =>
                                reviewMutation.mutate({
                                  proofId: proof.id,
                                  decision: 'REJECTED',
                                  comments: reviewComment,
                                })
                              }
                            >
                              Reject
                            </Button>
                          </div>
                        </div>
                      )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Help Requests & Teammate Availability */}
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-semibold">
                  Help Requests ({task.helpRequests?.length ?? 0})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted">My Availability:</span>
                <Select
                  className="w-36 text-xs"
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
                <Button size="sm" variant="outline" onClick={() => setHelpModalOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Ask Help
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {(!task.helpRequests || task.helpRequests.length === 0) ? (
                <p className="text-xs text-muted py-2 text-center">
                  Need a teammate&apos;s help on this task? Click &ldquo;Ask for Help&rdquo; to check their availability and request support.
                </p>
              ) : (
                task.helpRequests.map((hr: any) => (
                  <div key={hr.id} className="p-3 rounded-lg bg-panel border border-subtle space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <strong className="text-main">{hr.requester.fullName}</strong>
                        <span className="text-muted"> asked </span>
                        <strong className="text-main">{hr.helper ? hr.helper.fullName : 'Anyone in Team'}</strong>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge value={hr.status} />
                        <span className="text-muted">{formatDateTime(hr.createdAt)}</span>
                      </div>
                    </div>
                    <p className="text-sm text-main">{hr.message}</p>
                    {hr.availabilityNote && (
                      <div className="text-xs bg-surface p-2 rounded border border-subtle">
                        <span className="text-muted">Response from {hr.respondedBy?.fullName || 'Teammate'}: </span>
                        <span className="text-main">{hr.availabilityNote}</span>
                      </div>
                    )}
                    {hr.status !== 'RESOLVED' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Input
                          className="flex-1 text-xs"
                          placeholder="Availability note (e.g. Free at 3 PM to pair)..."
                          value={helpResponseNotes[hr.id] ?? ''}
                          onChange={(e) =>
                            setHelpResponseNotes((prev) => ({ ...prev, [hr.id]: e.target.value }))
                          }
                        />
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() =>
                            helpRespondMutation.mutate({
                              requestId: hr.id,
                              status: 'ACCEPTED',
                              availabilityNote: helpResponseNotes[hr.id],
                            })
                          }
                        >
                          I&apos;m Available
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            helpRespondMutation.mutate({
                              requestId: hr.id,
                              status: 'BUSY',
                              availabilityNote: helpResponseNotes[hr.id],
                            })
                          }
                        >
                          Busy
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            helpRespondMutation.mutate({
                              requestId: hr.id,
                              status: 'RESOLVED',
                              availabilityNote: helpResponseNotes[hr.id],
                            })
                          }
                        >
                          Resolve
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Comments */}
          <Card>
            <CardHeader className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-blue-400" />
              <h2 className="text-sm font-semibold">Discussion ({task.comments.length})</h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {task.comments.map((c: any) => (
                  <div key={c.id} className="p-3 rounded-lg bg-panel border border-subtle">
                    <div className="flex items-center justify-between text-xs text-muted mb-1">
                      <strong className="text-main">{c.user.fullName}</strong>
                      <span>{formatDateTime(c.createdAt)}</span>
                    </div>
                    <p className="text-sm text-main">{c.content}</p>
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (commentText.trim()) commentMutation.mutate(commentText);
                }}
                className="flex gap-2"
              >
                <Input
                  placeholder="Write a comment or tag @Name / @EMP001 to notify..."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                />
                <Button type="submit" disabled={commentMutation.isPending}>
                  Post
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Right Sidebar: Metadata & GitHub Activity */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Task Metadata</h2>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Workstream</span>
                <span className="text-main font-medium">{task.workstream || 'General'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Deadline</span>
                <span className="text-main font-medium">
                  {task.deadline ? (
                    formatDate(task.deadline)
                  ) : (
                    <span className="text-amber-500 font-semibold">No due date</span>
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Estimated Hours</span>
                <span className="text-main font-medium">{task.estimatedHours ?? '—'}h</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Actual Hours</span>
                <span className="text-main font-medium">{task.actualHours ?? 0}h</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Complexity</span>
                <span className="text-main font-medium">{task.complexity} / 5</span>
              </div>

              {/* Live Task Timer */}
              <div className="pt-2 border-t border-subtle space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-muted inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#6347F5]" /> Live Timer
                  </span>
                  <span className="font-mono font-bold text-main">
                    {String(Math.floor(elapsedSec / 3600)).padStart(2, '0')}:
                    {String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0')}:
                    {String(elapsedSec % 60).padStart(2, '0')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={timerRunning ? 'outline' : 'primary'}
                    className="flex-1"
                    onClick={() => setTimerRunning((r) => !r)}
                  >
                    {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {timerRunning ? 'Pause' : 'Start'}
                  </Button>
                  {elapsedSec > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="success"
                      disabled={saveTimerMutation.isPending}
                      onClick={() =>
                        saveTimerMutation.mutate((task.actualHours ?? 0) + elapsedSec / 3600)
                      }
                    >
                      <Square className="h-3.5 w-3.5" /> Save
                    </Button>
                  )}
                </div>
              </div>

              {/* Blocked By Dependency */}
              <div className="pt-2 border-t border-subtle space-y-1.5">
                <span className="text-muted inline-flex items-center gap-1">
                  <Link2 className="h-3.5 w-3.5 text-amber-500" /> Blocked By
                </span>
                {task.blockedByTask && (
                  <Link
                    to={`/tasks/${task.blockedByTask.id}`}
                    className="block p-2 rounded-lg bg-panel border border-subtle text-blue-400 hover:underline font-mono"
                  >
                    {task.blockedByTask.code} · {task.blockedByTask.title} ({task.blockedByTask.status})
                  </Link>
                )}
                <Select
                  className="text-xs"
                  value={task.blockedByTaskId || ''}
                  onChange={(e) => dependencyMutation.mutate(e.target.value || null)}
                >
                  <option value="">No dependency</option>
                  {(allTasksData?.tasks ?? [])
                    .filter((t: any) => t.id !== task.id)
                    .map((t: any) => (
                      <option key={t.id} value={t.id}>
                        {t.code} — {t.title}
                      </option>
                    ))}
                </Select>
              </div>
              <div className="pt-2 border-t border-subtle">
                <span className="text-muted block mb-1.5">Assigned Developers</span>
                <div className="space-y-1">
                  {task.assignments.map((a: any) => (
                    <div key={a.id} className="text-main font-medium">
                      {a.user.fullName} ({a.user.employeeId})
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-blue-400" />
              <h2 className="text-sm font-semibold">Linked GitHub Activity</h2>
            </CardHeader>
            <CardContent>
              {task.gitActivities?.length === 0 ? (
                <p className="text-xs text-muted">
                  Include <code className="text-blue-400">{task.code}</code> in branch names, commits,
                  or PR titles to auto-link GitHub events.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {task.gitActivities.map((g: any) => (
                    <div key={g.id} className="p-2.5 rounded-lg bg-panel border border-subtle text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <StatusBadge value={g.eventType} />
                        <span className="text-muted">{formatDateTime(g.eventTimestamp)}</span>
                      </div>
                      <p className="text-main font-medium truncate">
                        {g.commitMessage || g.pullRequestTitle || g.branch}
                      </p>
                      <p className="text-muted">by {g.authorName}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Proof of Work Submission Modal */}
      <Modal
        open={proofModalOpen}
        onClose={() => setProofModalOpen(false)}
        title={`Submit Proof of Work — ${task.code}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setProofError(null);
            submitProofMutation.mutate();
          }}
          className="space-y-4"
        >
          {proofError && <ErrorState message={proofError} />}
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Evidence Category</label>
            <Select value={evidenceCategory} onChange={(e) => setEvidenceCategory(e.target.value)}>
              {PROOF_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">Work Description</label>
            <Textarea
              rows={3}
              required
              placeholder="Describe what was built, fixed, or verified..."
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted">Testing Performed</label>
              <Input
                placeholder="Unit + integration tests..."
                value={testingPerformed}
                onChange={(e) => setTestingPerformed(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted">Testing Result</label>
              <Input
                placeholder="All 14 assertions passed"
                value={testingResult}
                onChange={(e) => setTestingResult(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted">Link Label</label>
              <Input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted">GitHub / Doc URL</label>
              <Input
                type="url"
                placeholder="https://github.com/org/repo/pull/42"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">
              Upload Evidence Files (Screenshots, Videos, PDFs, Test Logs)
            </label>
            <input
              type="file"
              multiple
              onChange={(e) => setFiles(e.target.files)}
              className="w-full text-xs text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white file:cursor-pointer"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setProofModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitProofMutation.isPending}>
              {submitProofMutation.isPending ? 'Submitting...' : 'Submit Proof for Review'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={helpModalOpen} onClose={() => setHelpModalOpen(false)} title={`Ask for Help — ${task.code}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            helpRequestMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">
              Select Teammate (shows live availability)
            </label>
            <Select value={helperId} onChange={(e) => setHelperId(e.target.value)}>
              <option value="">Anyone in Team</option>
              {(availabilityData?.users ?? []).map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.employeeId}) — {u.availabilityStatus}
                  {u.department ? ` · ${u.department.name}` : ''}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted">What do you need help with?</label>
            <Textarea
              rows={3}
              required
              placeholder="Describe the blocker or question so your teammate can check their availability and respond..."
              value={helpMessage}
              onChange={(e) => setHelpMessage(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setHelpModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={helpRequestMutation.isPending}>
              {helpRequestMutation.isPending ? 'Sending...' : 'Send Help Request'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
