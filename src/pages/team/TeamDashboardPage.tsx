import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  Clock,
  FileCode2,
  Layers,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { TeamLayout } from '@/components/layouts/TeamLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { RoundStatusBadge, SubmissionStatusBadge } from '@/components/shared/StatusBadge';
import { fetchAllRounds } from '@/services/roundService';
import { fetchTeamSubmissions } from '@/services/submissionService';
import { fetchTeamReleasedEvaluations } from '@/services/evaluationService';
import type { EvaluationRecord, RoundRecord, SubmissionRecord } from '@/types';
import { formatDateTime } from '@/utils/formatters';

export function TeamDashboardPage() {
  const { team } = useAuth();
  const [loading, setLoading] = useState(true);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);

  useEffect(() => {
    async function load() {
      if (!team?.teamId) {
        setLoading(false);
        return;
      }
      try {
        const [rData, sData, eData] = await Promise.all([
          fetchAllRounds().catch(() => []),
          fetchTeamSubmissions(team.teamId).catch(() => []),
          fetchTeamReleasedEvaluations(team.teamId).catch(() => []),
        ]);
        setRounds(rData);
        setSubmissions(sData);
        setEvaluations(eData);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [team?.teamId]);

  const activeRound =
    rounds.find((r) => r.status === 'open' && r.submissionOpen) ||
    rounds.find((r) => r.status === 'open') ||
    rounds[0];

  const activeSubmission = activeRound
    ? submissions.find((s) => s.roundId === activeRound.roundId)
    : undefined;

  const totalConversations = submissions.reduce((s, x) => s + x.conversationCount, 0);
  const totalPrompts = submissions.reduce((s, x) => s + x.promptCount, 0);
  const totalOutputs = submissions.reduce((s, x) => s + x.outputCount, 0);
  const totalReleasedMarks = evaluations.reduce((s, e) => s + e.totalScore, 0);

  return (
    <TeamLayout>
      <div className="space-y-6">
        {/* Header Banner */}
        <div className="rounded-3xl border border-violet-500/25 bg-gradient-to-br from-violet-950/40 via-[#0C1222] to-cyan-950/25 p-6 sm:p-8 shadow-glow">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Badge variant="violet">
                  <Sparkles className="h-3 w-3" /> Team Dashboard
                </Badge>
                <span className="font-mono text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded-full px-2.5 py-0.5">
                  ID: {team?.teamCode || team?.teamId || '—'}
                </span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                {team?.teamName || 'Team Workspace'}
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                {team?.collegeName || 'Registered Competitor'} • Current Round:{' '}
                <span className="text-slate-200 font-medium">
                  {activeRound?.name || 'Awaiting Round Open'}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link to="/team/submit">
                <Button size="lg">
                  <Send className="h-4 w-4" />
                  <span>Submit Conversations</span>
                </Button>
              </Link>
              <Link to="/team/results">
                <Button variant="outline" size="lg">
                  <Award className="h-4 w-4" />
                  <span>View Marks</span>
                </Button>
              </Link>
            </div>
          </div>
        </div>

        {/* Metrics Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Current Round Status</span>
                  <Layers className="h-4 w-4 text-violet-400" />
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <SubmissionStatusBadge status={activeSubmission?.status} />
                </div>
                <p className="mt-2 text-xs text-slate-500 truncate">
                  {activeRound ? activeRound.name : 'No active round'}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Conversations Submitted</span>
                  <MessageSquare className="h-4 w-4 text-cyan-400" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-white">
                  {totalConversations}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Across {submissions.length} round submission(s)
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Prompts &amp; Outputs</span>
                  <Bot className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="font-display text-3xl font-bold text-white">
                    {totalPrompts}
                  </span>
                  <span className="text-xs text-slate-400">prompts</span>
                  <span className="font-display text-2xl font-bold text-cyan-300">
                    {totalOutputs}
                  </span>
                  <span className="text-xs text-slate-400">outputs</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">Structured in Firestore</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Released Total Marks</span>
                  <Award className="h-4 w-4 text-amber-400" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-white">
                  {evaluations.length > 0 ? totalReleasedMarks : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {evaluations.length > 0
                    ? `${evaluations.length} round(s) released`
                    : 'Judging in progress / hidden'}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Competition Rounds Overview */}
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Competition Rounds
              </h2>
              <p className="text-xs text-slate-400">
                Select an open round to submit your ChatGPT shared conversation links.
              </p>
            </div>
            <Link to="/team/submissions" className="text-xs font-medium text-cyan-400 hover:text-cyan-300">
              View all my submissions →
            </Link>
          </CardHeader>
          <CardContent>
            {rounds.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Organizers have not published competition rounds yet. Check back shortly.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {rounds.map((round) => {
                  const sub = submissions.find((s) => s.roundId === round.roundId);
                  const ev = evaluations.find((e) => e.roundId === round.roundId);
                  const canSubmit =
                    round.status === 'open' &&
                    round.submissionOpen &&
                    sub?.status !== 'submitted' &&
                    sub?.status !== 'evaluated';

                  return (
                    <div
                      key={round.roundId}
                      className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#070B16]/90 p-5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-slate-500">
                            ROUND {String(round.order).padStart(2, '0')}
                          </span>
                          <RoundStatusBadge status={round.status} />
                        </div>
                        <h3 className="mt-2 font-display text-lg font-semibold text-white">
                          {round.name}
                        </h3>
                        <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                          {round.description || 'Complete the challenge in ChatGPT and submit your shared links.'}
                        </p>

                        <div className="mt-4 space-y-1.5 rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-400">Your Status</span>
                            <SubmissionStatusBadge status={sub?.status} />
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Conversations</span>
                            <span className="font-mono text-slate-200">
                              {sub?.conversationCount ?? 0} / {round.maxConversations}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Judging</span>
                            <span className="text-slate-200">
                              {ev ? (
                                <span className="text-emerald-400 font-mono font-semibold">
                                  {ev.totalScore} / {ev.maxTotalScore}
                                </span>
                              ) : sub?.status === 'evaluated' ? (
                                <span className="text-amber-300 inline-flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3" /> Evaluated (Hidden)
                                </span>
                              ) : (
                                <span className="text-slate-400 inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" /> Pending
                                </span>
                              )}
                            </span>
                          </div>
                          {sub?.submittedAt && (
                            <div className="flex justify-between pt-1 border-t border-slate-800">
                              <span className="text-slate-500">Submitted</span>
                              <span className="text-slate-400">{formatDateTime(sub.submittedAt)}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-2">
                        {canSubmit ? (
                          <Link to={`/team/submit?round=${round.roundId}`}>
                            <Button className="w-full" size="sm">
                              <span>
                                {sub?.status === 'reopened'
                                  ? 'Update & Resubmit'
                                  : sub?.status === 'draft'
                                  ? 'Continue Draft'
                                  : 'Start Submission'}
                              </span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        ) : sub ? (
                          <Link to={`/team/submissions?round=${round.roundId}`}>
                            <Button variant="outline" className="w-full" size="sm">
                              <FileCode2 className="h-3.5 w-3.5" />
                              <span>Inspect Submission</span>
                            </Button>
                          </Link>
                        ) : (
                          <Button variant="ghost" className="w-full" size="sm" disabled>
                            Submissions Closed
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </TeamLayout>
  );
}
