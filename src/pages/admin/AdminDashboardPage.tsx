import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileText,
  Layers,
  MessageSquare,
  RotateCcw,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { SubmissionStatusBadge } from '@/components/shared/StatusBadge';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { fetchAllTeams } from '@/services/teamService';
import { fetchAllRounds, seedInitialRounds } from '@/services/roundService';
import { fetchAllSubmissions, reopenSubmissionByAdmin } from '@/services/submissionService';
import { fetchAllEvaluations } from '@/services/evaluationService';
import { recordAuditLog } from '@/services/auditService';
import type { EvaluationRecord, RoundRecord, SubmissionRecord, TeamRecord } from '@/types';

export function AdminDashboardPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);

  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebounce(searchText, 250);
  const [roundFilter, setRoundFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tData, rData, sData, eData] = await Promise.all([
        fetchAllTeams().catch(() => []),
        fetchAllRounds().catch(() => []),
        fetchAllSubmissions().catch(() => []),
        fetchAllEvaluations().catch(() => []),
      ]);
      setTeams(tData);
      setRounds(rData);
      setSubmissions(sData);
      setEvaluations(eData);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSeedRounds = async () => {
    setSeeding(true);
    try {
      await seedInitialRounds();
      if (profile) {
        await recordAuditLog({
          action: 'ROUNDS_INITIALIZED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'contest',
          targetId: 'default',
          details: 'Seeded initial 3 competition rounds (Prompt Sprint, Reverse Prompt, Prompt Overload).',
        }).catch(() => undefined);
      }
      showToast('Initial rounds created', {
        description: 'Prompt Sprint, Reverse Prompt, and Prompt Overload are ready.',
        variant: 'success',
      });
      await loadAll();
    } catch (err) {
      showToast('Initialization failed', {
        description: err instanceof Error ? err.message : 'Check Firestore admin permissions.',
        variant: 'error',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleReopen = async (sub: SubmissionRecord) => {
    try {
      await reopenSubmissionByAdmin(sub.submissionId);
      if (profile) {
        await recordAuditLog({
          action: 'SUBMISSION_REOPENED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'submission',
          targetId: sub.submissionId,
          details: `Reopened ${sub.roundName} submission for team ${sub.teamName}`,
        }).catch(() => undefined);
      }
      showToast('Submission reopened', {
        description: `${sub.teamName} can now edit and resubmit ${sub.roundName}.`,
        variant: 'success',
      });
      await loadAll();
    } catch (err) {
      showToast('Failed to reopen', {
        description: err instanceof Error ? err.message : 'Permission error.',
        variant: 'error',
      });
    }
  };

  const stats = useMemo(() => {
    const activeTeams = teams.filter((t) => t.status === 'active').length;
    const submittedSubs = submissions.filter(
      (s) => s.status === 'submitted' || s.status === 'evaluated'
    );
    const totalConversations = submissions.reduce((a, s) => a + s.conversationCount, 0);
    const totalPrompts = submissions.reduce((a, s) => a + s.promptCount, 0);
    const totalOutputs = submissions.reduce((a, s) => a + s.outputCount, 0);
    const completedEval = evaluations.filter((e) => e.evaluationStatus === 'finalized').length;
    const pendingEval = Math.max(
      0,
      submittedSubs.filter((s) => s.status === 'submitted').length
    );

    return {
      totalTeams: teams.length,
      activeTeams,
      totalSubmissions: submittedSubs.length,
      totalConversations,
      totalPrompts,
      totalOutputs,
      pendingEval,
      completedEval,
    };
  }, [teams, submissions, evaluations]);

  const roundChartData = useMemo(() => {
    return rounds.map((r) => {
      const roundSubs = submissions.filter(
        (s) => s.roundId === r.roundId && (s.status === 'submitted' || s.status === 'evaluated')
      );
      const evalDone = evaluations.filter(
        (e) => e.roundId === r.roundId && e.evaluationStatus === 'finalized'
      ).length;
      return {
        roundId: r.roundId,
        name: r.name,
        submitted: roundSubs.length,
        evaluated: evalDone,
      };
    });
  }, [rounds, submissions, evaluations]);

  const tableRows = useMemo(() => {
    const rows: Array<{
      team: TeamRecord;
      round?: RoundRecord;
      submission?: SubmissionRecord;
      evaluation?: EvaluationRecord;
    }> = [];

    if (submissions.length > 0) {
      for (const sub of submissions) {
        const team = teams.find((t) => t.teamId === sub.teamId);
        if (!team) continue;
        const round = rounds.find((r) => r.roundId === sub.roundId);
        const evaluation = evaluations.find(
          (e) => e.teamId === sub.teamId && e.roundId === sub.roundId
        );
        rows.push({ team, round, submission: sub, evaluation });
      }
    }

    // Also include teams with zero submissions when statusFilter === 'all' or 'not_submitted'
    for (const team of teams) {
      const hasAny = submissions.some((s) => s.teamId === team.teamId);
      if (!hasAny) {
        rows.push({ team });
      }
    }

    return rows.filter((row) => {
      if (roundFilter !== 'all' && row.submission?.roundId !== roundFilter) return false;
      if (statusFilter !== 'all') {
        const st = row.submission?.status || 'none';
        if (st !== statusFilter) return false;
      }
      if (debouncedSearch.trim()) {
        const q = debouncedSearch.trim().toLowerCase();
        const match =
          row.team.teamName.toLowerCase().includes(q) ||
          row.team.teamCode.toLowerCase().includes(q) ||
          row.team.collegeName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [teams, rounds, submissions, evaluations, roundFilter, statusFilter, debouncedSearch]);

  const statCards = [
    { label: 'Total Teams', value: stats.totalTeams, icon: Users, accent: 'text-violet-400' },
    { label: 'Active Teams', value: stats.activeTeams, icon: Sparkles, accent: 'text-emerald-400' },
    { label: 'Total Submissions', value: stats.totalSubmissions, icon: FileText, accent: 'text-cyan-400' },
    { label: 'Total Conversations', value: stats.totalConversations, icon: Layers, accent: 'text-indigo-400' },
    { label: 'Total Prompts', value: stats.totalPrompts, icon: MessageSquare, accent: 'text-violet-300' },
    { label: 'Total AI Outputs', value: stats.totalOutputs, icon: Bot, accent: 'text-cyan-300' },
    { label: 'Pending Evaluation', value: stats.pendingEval, icon: Clock, accent: 'text-amber-400' },
    { label: 'Completed Evaluations', value: stats.completedEval, icon: CheckCircle2, accent: 'text-emerald-400' },
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Badge variant="cyan" className="mb-2">
              Competition Control Room
            </Badge>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              PROMPT WARS Overview
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Monitor live submissions, inspect team conversations, and coordinate judging across rounds.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {rounds.length === 0 && !loading && (
              <Button variant="cyan" loading={seeding} onClick={handleSeedRounds}>
                <Sparkles className="h-4 w-4" />
                <span>Initialize Default Rounds</span>
              </Button>
            )}
            <Link to="/admin/evaluate">
              <Button>
                <ClipboardCheck className="h-4 w-4" />
                <span>Open Judging Desk</span>
              </Button>
            </Link>
          </div>
        </div>

        {/* 8 Stat Cards */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {statCards.map((s) => {
              const Icon = s.icon;
              return (
                <Card key={s.label}>
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{s.label}</span>
                      <Icon className={`h-4 w-4 ${s.accent}`} />
                    </div>
                    <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white">
                      {s.value}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Round Submission & Evaluation Progress Chart */}
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-cyan-400" />
              <h2 className="font-display text-base font-semibold text-white">
                Submission &amp; Evaluation Progress by Round
              </h2>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-violet-500" /> Submitted
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Evaluated
              </span>
            </div>
          </CardHeader>
          <CardContent>
            {roundChartData.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                No rounds configured yet. Click &ldquo;Initialize Default Rounds&rdquo; above or open Rounds &amp; Rubrics.
              </p>
            ) : (
              <div className="space-y-4">
                {roundChartData.map((item) => {
                  const maxBase = Math.max(teams.length, item.submitted, 1);
                  const subPct = Math.round((item.submitted / maxBase) * 100);
                  const evalPct = Math.round((item.evaluated / maxBase) * 100);
                  return (
                    <div key={item.roundId} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200">{item.name}</span>
                        <span className="font-mono text-slate-400">
                          {item.submitted} submitted • {item.evaluated} evaluated (of {teams.length} teams)
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-900 border border-slate-800 relative">
                        <div
                          className="h-full bg-violet-600/80 transition-all duration-500 rounded-full"
                          style={{ width: `${subPct}%` }}
                        />
                        <div
                          className="h-full bg-cyan-400/90 transition-all duration-500 rounded-full absolute top-0 left-0"
                          style={{ width: `${evalPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Detailed Team & Submission Table */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Team Submission Matrix
              </h2>
              <p className="text-xs text-slate-400">
                Inspect conversations, evaluate submissions, or reopen locked rounds.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search team or code..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  className="rounded-xl border border-slate-800 bg-[#070B16] pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <select
                value={roundFilter}
                onChange={(e) => setRoundFilter(e.target.value)}
                className="rounded-xl border border-slate-800 bg-[#070B16] px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="all">All Rounds</option>
                {rounds.map((r) => (
                  <option key={r.roundId} value={r.roundId}>
                    {r.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-800 bg-[#070B16] px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="submitted">Submitted</option>
                <option value="evaluated">Evaluated</option>
                <option value="draft">Draft</option>
                <option value="reopened">Reopened</option>
                <option value="none">Not Submitted</option>
              </select>
            </div>
          </CardHeader>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-900/70 uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Team ID</th>
                  <th className="px-4 py-3">Team Name</th>
                  <th className="px-4 py-3">Round</th>
                  <th className="px-4 py-3 text-right">Convs</th>
                  <th className="px-4 py-3 text-right">Prompts</th>
                  <th className="px-4 py-3 text-right">Outputs</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Marks</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {tableRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                      No matching teams or submissions found.
                    </td>
                  </tr>
                ) : (
                  tableRows.map((row, i) => (
                    <tr
                      key={`${row.team.teamId}_${row.submission?.roundId || i}`}
                      className="hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-cyan-300">
                        {row.team.teamCode}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <TeamLogo
                            teamName={row.team.teamName}
                            logoId={row.team.logoId}
                            size={32}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-white">{row.team.teamName}</p>
                            <p className="text-[11px] text-slate-500">{row.team.collegeName}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {row.round?.name || row.submission?.roundName || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-200">
                        {row.submission?.conversationCount ?? 0}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-violet-300">
                        {row.submission?.promptCount ?? 0}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-cyan-300">
                        {row.submission?.outputCount ?? 0}
                      </td>
                      <td className="px-4 py-3">
                        <SubmissionStatusBadge status={row.submission?.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-white">
                        {row.evaluation
                          ? `${row.evaluation.totalScore}/${row.evaluation.maxTotalScore}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {row.submission ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              to={`/admin/viewer?teamId=${row.team.teamId}&roundId=${row.submission.roundId}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-500/50"
                            >
                              <Eye className="h-3 w-3" /> View
                            </Link>
                            <Link
                              to={`/admin/evaluate?teamId=${row.team.teamId}&roundId=${row.submission.roundId}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] text-violet-200 hover:bg-violet-500/25"
                            >
                              <ClipboardCheck className="h-3 w-3" /> Judge
                            </Link>
                            {(row.submission.status === 'submitted' ||
                              row.submission.status === 'evaluated') && (
                              <button
                                type="button"
                                onClick={() => handleReopen(row.submission!)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20"
                                title="Reopen submission for resubmission"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AdminLayout>
  );
}
