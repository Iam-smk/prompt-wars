import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Save,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { ConversationViewer } from '@/components/shared/ConversationViewer';
import { SubmissionStatusBadge } from '@/components/shared/StatusBadge';
import { fetchAllTeams } from '@/services/teamService';
import { DEFAULT_RUBRIC_CRITERIA, fetchAllRounds, fetchRubric } from '@/services/roundService';
import {
  fetchAllConversationMessages,
  fetchSubmissionById,
  fetchSubmissionConversations,
  makeSubmissionId,
} from '@/services/submissionService';
import { fetchEvaluation, saveEvaluation } from '@/services/evaluationService';
import { recordAuditLog } from '@/services/auditService';
import type {
  ConversationRecord,
  EvaluationRecord,
  MessageRecord,
  RoundRecord,
  RubricCriterion,
  SubmissionRecord,
  TeamRecord,
} from '@/types';

export function EvaluationPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState(searchParams.get('teamId') || '');
  const [selectedRoundId, setSelectedRoundId] = useState(searchParams.get('roundId') || '');

  const [submission, setSubmission] = useState<SubmissionRecord | null>(null);
  const [conversations, setConversations] = useState<
    Array<{ conv: ConversationRecord; messages: MessageRecord[] }>
  >([]);
  const [criteria, setCriteria] = useState<RubricCriterion[]>(DEFAULT_RUBRIC_CRITERIA);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [judgeComments, setJudgeComments] = useState('');
  const [releasedToTeam, setReleasedToTeam] = useState(false);
  const [existingEval, setExistingEval] = useState<EvaluationRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function init() {
      const [tList, rList] = await Promise.all([
        fetchAllTeams().catch(() => []),
        fetchAllRounds().catch(() => []),
      ]);
      setTeams(tList);
      setRounds(rList);
      if (!searchParams.get('teamId') && tList.length > 0) setSelectedTeamId(tList[0].teamId);
      if (!searchParams.get('roundId') && rList.length > 0) setSelectedRoundId(rList[0].roundId);
    }
    init();
  }, [searchParams]);

  useEffect(() => {
    async function loadWorkspace() {
      if (!selectedTeamId || !selectedRoundId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const round = rounds.find((r) => r.roundId === selectedRoundId);
        const rubric = await fetchRubric(round?.rubricId || selectedRoundId).catch(() => null);
        const activeCriteria = rubric?.criteria?.length
          ? rubric.criteria
          : DEFAULT_RUBRIC_CRITERIA;
        setCriteria(activeCriteria);

        const subId = makeSubmissionId(selectedTeamId, selectedRoundId);
        const [sub, ev] = await Promise.all([
          fetchSubmissionById(subId).catch(() => null),
          fetchEvaluation(selectedTeamId, selectedRoundId).catch(() => null),
        ]);
        setSubmission(sub);
        setExistingEval(ev);

        if (ev) {
          setScores(ev.criteriaScores || {});
          setJudgeComments(ev.judgeComments || '');
          setReleasedToTeam(ev.releasedToTeam);
        } else {
          const blank: Record<string, number> = {};
          for (const c of activeCriteria) blank[c.id] = 0;
          setScores(blank);
          setJudgeComments('');
          setReleasedToTeam(round?.resultsVisibility !== 'hidden');
        }

        if (sub) {
          const convs = await fetchSubmissionConversations(subId);
          const withMsgs = await Promise.all(
            convs.map(async (conv) => ({
              conv,
              messages: await fetchAllConversationMessages(conv.conversationId),
            }))
          );
          setConversations(withMsgs);
        } else {
          setConversations([]);
        }
      } finally {
        setLoading(false);
      }
    }
    loadWorkspace();
  }, [selectedTeamId, selectedRoundId, rounds]);

  const maxTotalScore = useMemo(
    () => criteria.reduce((sum, c) => sum + Number(c.maxMarks || 0), 0),
    [criteria]
  );

  const totalScore = useMemo(
    () =>
      criteria.reduce((sum, c) => {
        const val = Number(scores[c.id] ?? 0);
        return sum + Math.min(Math.max(0, val), c.maxMarks);
      }, 0),
    [criteria, scores]
  );

  const handleScoreChange = (criterion: RubricCriterion, rawVal: string) => {
    const num = Number(rawVal);
    if (Number.isNaN(num)) return;
    const clamped = Math.max(0, Math.min(criterion.maxMarks, num));
    setScores((prev) => ({ ...prev, [criterion.id]: clamped }));
  };

  const handleSave = async (status: 'draft' | 'finalized') => {
    if (!profile) return;
    const team = teams.find((t) => t.teamId === selectedTeamId);
    const round = rounds.find((r) => r.roundId === selectedRoundId);
    if (!team || !round) return;

    const submissionId = submission?.submissionId || makeSubmissionId(team.teamId, round.roundId);

    setSaving(true);
    try {
      const normalizedScores: Record<string, number> = {};
      for (const c of criteria) {
        normalizedScores[c.id] = Math.max(
          0,
          Math.min(c.maxMarks, Number(scores[c.id] ?? 0))
        );
      }

      const saved = await saveEvaluation({
        teamId: team.teamId,
        teamName: team.teamName,
        roundId: round.roundId,
        roundName: round.name,
        submissionId,
        criteriaScores: normalizedScores,
        maxTotalScore,
        judgeComments,
        evaluationStatus: status,
        releasedToTeam,
        evaluatedBy: profile.uid,
        evaluatedByEmail: profile.email,
      });

      await recordAuditLog({
        action: existingEval
          ? status === 'finalized'
            ? 'EVALUATION_UPDATED_FINAL'
            : 'EVALUATION_UPDATED_DRAFT'
          : status === 'finalized'
          ? 'EVALUATION_FINALIZED'
          : 'EVALUATION_DRAFT_SAVED',
        actorUid: profile.uid,
        actorEmail: profile.email,
        targetType: 'evaluation',
        targetId: saved.evaluationId,
        details: `${team.teamName} (${round.name}): ${saved.totalScore}/${saved.maxTotalScore} [${status}]`,
      }).catch(() => undefined);

      setExistingEval(saved);
      showToast(
        status === 'finalized' ? 'Evaluation finalized!' : 'Draft evaluation saved',
        {
          description: `${team.teamName} scored ${saved.totalScore}/${saved.maxTotalScore} in ${round.name}.`,
          variant: 'success',
        }
      );
    } catch (err) {
      showToast('Failed to save evaluation', {
        description: err instanceof Error ? err.message : 'Check Firestore permissions.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const selectedTeam = teams.find((t) => t.teamId === selectedTeamId);
  const selectedRound = rounds.find((r) => r.roundId === selectedRoundId);

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Badge variant="cyan" className="mb-2">
              <ClipboardCheck className="h-3 w-3" /> Judging &amp; Rubric Desk
            </Badge>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Evaluate Team Submission
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedTeamId}
              onChange={(e) => {
                setSelectedTeamId(e.target.value);
                setSearchParams({ teamId: e.target.value, roundId: selectedRoundId });
              }}
              className="rounded-xl border border-slate-800 bg-[#0C1222] px-3.5 py-2 text-sm text-slate-100"
            >
              {teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.teamName} ({t.teamCode})
                </option>
              ))}
            </select>

            <select
              value={selectedRoundId}
              onChange={(e) => {
                setSelectedRoundId(e.target.value);
                setSearchParams({ teamId: selectedTeamId, roundId: e.target.value });
              }}
              className="rounded-xl border border-slate-800 bg-[#0C1222] px-3.5 py-2 text-sm text-slate-100"
            >
              {rounds.map((r) => (
                <option key={r.roundId} value={r.roundId}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <Skeleton className="h-72 w-full" />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Submitted Prompts & AI Outputs */}
            <div className="xl:col-span-7 space-y-5">
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      {selectedTeam?.teamName || 'Team'} — {selectedRound?.name || 'Round'}
                    </h2>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                      <SubmissionStatusBadge status={submission?.status} />
                      <span>
                        {submission
                          ? `${submission.conversationCount} convs • ${submission.promptCount} prompts • ${submission.outputCount} outputs`
                          : 'No submission recorded for this round'}
                      </span>
                    </div>
                  </div>
                  <Link
                    to={`/admin/viewer?teamId=${selectedTeamId}&roundId=${selectedRoundId}`}
                    className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300"
                  >
                    <Eye className="h-3.5 w-3.5" /> Full-Screen Viewer
                  </Link>
                </CardHeader>
              </Card>

              {conversations.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-sm text-slate-400">
                    This team has not submitted any conversations in {selectedRound?.name}.
                  </CardContent>
                </Card>
              ) : (
                conversations.map(({ conv, messages }, idx) => (
                  <ConversationViewer
                    key={conv.conversationId}
                    index={idx}
                    title={conv.conversationTitle}
                    originalUrl={conv.originalUrl}
                    sourceType={conv.sourceType}
                    warnings={conv.warnings}
                    timestamp={conv.createdAt}
                    messages={messages}
                  />
                ))
              )}
            </div>

            {/* Right: Sticky Marking Rubric Panel */}
            <div className="xl:col-span-5 xl:sticky xl:top-6">
              <Card className="border-violet-500/35">
                <CardHeader className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      Scoring Rubric
                    </h2>
                    <p className="text-xs text-slate-400">
                      {existingEval
                        ? `Status: ${existingEval.evaluationStatus.toUpperCase()} • Last by ${existingEval.evaluatedByEmail}`
                        : 'Pending Evaluation'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-right">
                    <span className="block text-[10px] uppercase tracking-wider text-cyan-300">
                      Total
                    </span>
                    <span className="font-mono text-xl font-bold text-white">
                      {totalScore} / {maxTotalScore}
                    </span>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="space-y-3">
                    {criteria.map((c) => {
                      const val = scores[c.id] ?? 0;
                      return (
                        <div
                          key={c.id}
                          className="rounded-xl border border-slate-800 bg-[#070B16] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-white">{c.name}</p>
                              {c.description && (
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                  {c.description}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="number"
                                min={0}
                                max={c.maxMarks}
                                step="0.5"
                                value={val}
                                onChange={(e) => handleScoreChange(c, e.target.value)}
                                className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-right font-mono text-sm font-bold text-cyan-300 focus:border-violet-500 focus:outline-none"
                              />
                              <span className="font-mono text-xs text-slate-400">
                                / {c.maxMarks}
                              </span>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={c.maxMarks}
                            step="0.5"
                            value={val}
                            onChange={(e) => handleScoreChange(c, e.target.value)}
                            className="w-full accent-violet-500 cursor-pointer"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <Textarea
                    label="Judge Comments & Feedback"
                    rows={3}
                    placeholder="Highlight strong prompt engineering techniques or missed constraints..."
                    value={judgeComments}
                    onChange={(e) => setJudgeComments(e.target.value)}
                  />

                  <label className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-[#070B16] px-3.5 py-2.5 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={releasedToTeam}
                      onChange={(e) => setReleasedToTeam(e.target.checked)}
                      className="rounded border-slate-700 accent-cyan-400"
                    />
                    <span>
                      Release finalized marks &amp; comments to this team immediately
                    </span>
                  </label>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      loading={saving}
                      onClick={() => handleSave('draft')}
                    >
                      <Save className="h-4 w-4" />
                      <span>Save Draft</span>
                    </Button>
                    <Button
                      type="button"
                      loading={saving}
                      onClick={() => handleSave('finalized')}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Finalize Marks</span>
                    </Button>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <Sparkles className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                    <span>All mark updates are recorded in the immutable audit log.</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
