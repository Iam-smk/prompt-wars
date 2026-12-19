import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Check,
  ClipboardCheck,
  Code2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Medal,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { fetchAllTeams } from '@/services/teamService';
import { fetchAllRounds } from '@/services/roundService';
import {
  buildPublicApiResultsPayload,
  fetchAllEvaluations,
  syncPublicApiResults,
} from '@/services/evaluationService';
import { fetchContestSettings, updateContestSettings } from '@/services/contestService';
import { recordAuditLog } from '@/services/auditService';
import { downloadJsonFile } from '@/utils/csv';
import type {
  EvaluationRecord,
  PublicApiResultsPayload,
  RoundRecord,
  TeamRecord,
} from '@/types';

export function AllMembersScorePage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);
  const [winnerTeamId, setWinnerTeamId] = useState<string | null>(null);
  const [runnerTeamId, setRunnerTeamId] = useState<string | null>(null);
  const [winnerConfirmedAt, setWinnerConfirmedAt] = useState<string | null>(null);
  const [eventId, setEventId] = useState('prompt-wars');
  const [eventName, setEventName] = useState('PROMPT WARS');
  const [organizer, setOrganizer] = useState('DEXUS');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 200);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonPreview, setJsonPreview] = useState<PublicApiResultsPayload | null>(null);

  const apiUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/results` : '/api/results';

  const loadData = async () => {
    setLoading(true);
    try {
      const [tList, rList, eList, settings] = await Promise.all([
        fetchAllTeams().catch(() => []),
        fetchAllRounds().catch(() => []),
        fetchAllEvaluations().catch(() => []),
        fetchContestSettings(),
      ]);
      setTeams(tList);
      setRounds(rList);
      setEvaluations(eList);
      setWinnerTeamId(settings.winnerTeamId || null);
      setRunnerTeamId(settings.runnerTeamId || null);
      setWinnerConfirmedAt(settings.winnerConfirmedAt || null);
      setEventId(settings.eventId || 'prompt-wars');
      setEventName(settings.eventName || settings.title || 'PROMPT WARS');
      setOrganizer(settings.organizer || 'DEXUS');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const rows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();

    const mapped = teams.map((team) => {
      const roundScores: Record<string, number> = {};
      let totalScore = 0;

      for (const r of rounds) {
        const ev = evaluations.find(
          (e) => e.teamId === team.teamId && e.roundId === r.roundId
        );
        if (ev) {
          roundScores[r.roundId] = ev.totalScore;
          totalScore += Number(ev.totalScore || 0);
        }
      }

      const p1 = team.participants?.participant1 || '';
      const p2 = team.participants?.participant2 || '';
      const p3 = team.participants?.participant3 || '';

      return {
        team,
        p1,
        p2,
        p3,
        roundScores,
        totalScore,
        isWinner: winnerTeamId === team.teamId,
        isRunner: runnerTeamId === team.teamId,
      };
    });

    mapped.sort((a, b) => {
      if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
      if (a.isRunner !== b.isRunner) return a.isRunner ? -1 : 1;
      return b.totalScore - a.totalScore || a.team.teamName.localeCompare(b.team.teamName);
    });

    if (!q) return mapped;
    return mapped.filter(
      (r) =>
        r.team.teamName.toLowerCase().includes(q) ||
        r.team.teamCode.toLowerCase().includes(q) ||
        r.p1.toLowerCase().includes(q) ||
        r.p2.toLowerCase().includes(q) ||
        r.p3.toLowerCase().includes(q)
    );
  }, [teams, rounds, evaluations, winnerTeamId, runnerTeamId, debouncedSearch]);

  const persistStandingsAndSync = async (
    nextWinnerId: string | null,
    nextRunnerId: string | null,
    auditDetails?: string,
    confirmedAtOverride?: string | null
  ) => {
    setSyncing(true);
    try {
      const nextConfirmedAt =
        nextWinnerId || nextRunnerId
          ? confirmedAtOverride !== undefined
            ? confirmedAtOverride
            : winnerConfirmedAt || new Date().toISOString()
          : null;
      setWinnerConfirmedAt(nextConfirmedAt);

      await updateContestSettings({
        eventId: eventId.trim() || 'prompt-wars',
        eventName: eventName.trim() || 'PROMPT WARS',
        organizer: organizer.trim() || 'DEXUS',
        winnerTeamId: nextWinnerId,
        runnerTeamId: nextRunnerId,
        winnerConfirmedAt: nextConfirmedAt,
      });
      const payload = await syncPublicApiResults({
        teams,
        evaluations,
        winnerTeamId: nextWinnerId,
        runnerTeamId: nextRunnerId,
        eventId: eventId.trim() || 'prompt-wars',
        eventName: eventName.trim() || 'PROMPT WARS',
        organizer: organizer.trim() || 'DEXUS',
        confirmedAt: nextConfirmedAt,
      });
      setJsonPreview(payload);

      if (profile && auditDetails) {
        await recordAuditLog({
          action: 'WINNER_RUNNER_UPDATED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'contest',
          targetId: 'default',
          details: auditDetails,
        }).catch(() => undefined);
      }
      showToast('Scores & JSON API updated', { variant: 'success' });
    } catch (err) {
      showToast('Failed to update standings', {
        description: err instanceof Error ? err.message : 'Check Firestore admin permissions.',
        variant: 'error',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSetWinner = async (team: TeamRecord) => {
    const nextWinner = winnerTeamId === team.teamId ? null : team.teamId;
    const nextRunner = runnerTeamId === team.teamId ? null : runnerTeamId;
    const nowIso = nextWinner || nextRunner ? new Date().toISOString() : null;
    setWinnerTeamId(nextWinner);
    setRunnerTeamId(nextRunner);
    await persistStandingsAndSync(
      nextWinner,
      nextRunner,
      nextWinner
        ? `Selected ${team.teamName} as 1st Place (Winner)`
        : `Cleared 1st Place (Winner) from ${team.teamName}`,
      nowIso
    );
  };

  const handleSetRunner = async (team: TeamRecord) => {
    const nextRunner = runnerTeamId === team.teamId ? null : team.teamId;
    const nextWinner = winnerTeamId === team.teamId ? null : winnerTeamId;
    const nowIso = nextWinner || nextRunner ? new Date().toISOString() : null;
    setWinnerTeamId(nextWinner);
    setRunnerTeamId(nextRunner);
    await persistStandingsAndSync(
      nextWinner,
      nextRunner,
      nextRunner
        ? `Selected ${team.teamName} as 2nd Place (Runner)`
        : `Cleared 2nd Place (Runner) from ${team.teamName}`,
      nowIso
    );
  };

  const handleCopyApiUrl = async () => {
    await navigator.clipboard.writeText(apiUrl).catch(() => undefined);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleOpenPreview = async () => {
    setSyncing(true);
    try {
      const payload = await syncPublicApiResults({
        teams,
        evaluations,
        winnerTeamId,
        runnerTeamId,
        eventId: eventId.trim() || 'prompt-wars',
        eventName: eventName.trim() || 'PROMPT WARS',
        organizer: organizer.trim() || 'DEXUS',
        confirmedAt: winnerConfirmedAt,
      });
      setJsonPreview(payload);
      setJsonModalOpen(true);
    } catch (err) {
      showToast('Sync failed', {
        description: err instanceof Error ? err.message : 'Unable to sync JSON API.',
        variant: 'error',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleDownloadJson = () => {
    const safeEventId = eventId.trim() || 'prompt-wars';
    const payload = buildPublicApiResultsPayload({
      teams,
      evaluations,
      winnerTeamId,
      runnerTeamId,
      eventId: safeEventId,
      eventName: eventName.trim() || 'PROMPT WARS',
      organizer: organizer.trim() || 'DEXUS',
      confirmedAt: winnerConfirmedAt,
    });
    const fileSlug = safeEventId
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    downloadJsonFile(`${fileSlug || 'prompt-wars'}-results.json`, payload);
    showToast('Results JSON downloaded', { variant: 'success' });
  };

  const winnerRow = rows.find((r) => r.isWinner) || null;
  const runnerRow = rows.find((r) => r.isRunner) || null;

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Badge variant="cyan" className="mb-2">
              <Award className="h-3 w-3" /> Host-Only Scoreboard &amp; JSON Feed
            </Badge>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              All Members Score &amp; Winner Selection
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Review all teams&apos; members and scores, select 1st (Winner) and 2nd (Runner), and publish the live JSON API.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" onClick={handleDownloadJson} disabled={loading}>
              <Download className="h-4 w-4" />
              <span>Export JSON</span>
            </Button>
            <Button
              variant="outline"
              loading={syncing}
              onClick={() => persistStandingsAndSync(winnerTeamId, runnerTeamId)}
            >
              <RefreshCw className="h-4 w-4" />
              <span>Sync JSON API</span>
            </Button>
            <Button variant="cyan" loading={syncing} onClick={handleOpenPreview}>
              <Code2 className="h-4 w-4" />
              <span>Preview JSON</span>
            </Button>
          </div>
        </div>

        {/* Winner & Runner Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="border-amber-500/40 bg-gradient-to-br from-amber-950/25 via-[#0C1222] to-[#080D1B]">
            <CardContent className="pt-5 flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-300">
                  <Crown className="h-4 w-4" />
                  <span>1st Place — Winner</span>
                </div>
                {winnerRow ? (
                  <>
                    <div className="flex items-center gap-3">
                      <TeamLogo
                        teamName={winnerRow.team.teamName}
                        logoId={winnerRow.team.logoId}
                        size={42}
                        animate
                      />
                      <div className="min-w-0">
                        <p className="font-display text-xl font-bold text-white">
                          {winnerRow.team.teamName}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-300">
                      {[winnerRow.p1, winnerRow.p2, winnerRow.p3]
                        .filter(Boolean)
                        .join(' • ') || 'No participants listed'}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-400">
                    Not selected yet — click &ldquo;Select 1st&rdquo; on a team below.
                  </p>
                )}
              </div>
              {winnerRow && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-right shrink-0">
                  <span className="block text-[10px] uppercase text-amber-300">Score</span>
                  <span className="font-mono text-xl font-bold text-white">
                    {winnerRow.totalScore}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-cyan-500/40 bg-gradient-to-br from-cyan-950/25 via-[#0C1222] to-[#080D1B]">
            <CardContent className="pt-5 flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cyan-300">
                  <Medal className="h-4 w-4" />
                  <span>2nd Place — Runner</span>
                </div>
                {runnerRow ? (
                  <>
                    <div className="flex items-center gap-3">
                      <TeamLogo
                        teamName={runnerRow.team.teamName}
                        logoId={runnerRow.team.logoId}
                        size={42}
                        animate
                      />
                      <div className="min-w-0">
                        <p className="font-display text-xl font-bold text-white">
                          {runnerRow.team.teamName}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-300">
                      {[runnerRow.p1, runnerRow.p2, runnerRow.p3]
                        .filter(Boolean)
                        .join(' • ') || 'No participants listed'}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-400">
                    Not selected yet — click &ldquo;Select 2nd&rdquo; on a team below.
                  </p>
                )}
              </div>
              {runnerRow && (
                <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-2 text-right shrink-0">
                  <span className="block text-[10px] uppercase text-cyan-300">Score</span>
                  <span className="font-mono text-xl font-bold text-white">
                    {runnerRow.totalScore}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* JSON API Endpoint & Event Metadata Strip */}
        <Card className="border-violet-500/30">
          <CardContent className="pt-4 pb-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                  Public Results JSON API Endpoint
                </p>
                <p className="mt-1 font-mono text-xs text-cyan-300 truncate">{apiUrl}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" variant="outline" onClick={handleCopyApiUrl}>
                  {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedUrl ? 'Copied URL' : 'Copy URL'}</span>
                </Button>
                <a
                  href="/api/results"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
                >
                  <span>Open JSON</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-800/80 pt-3">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                  Event ID
                </label>
                <input
                  type="text"
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  placeholder="prompt-wars"
                  className="w-full rounded-lg border border-slate-800 bg-[#070B16] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                  Event Name
                </label>
                <input
                  type="text"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="PROMPT WARS"
                  className="w-full rounded-lg border border-slate-800 bg-[#070B16] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                  Organizer
                </label>
                <input
                  type="text"
                  value={organizer}
                  onChange={(e) => setOrganizer(e.target.value)}
                  placeholder="DEXUS"
                  className="w-full rounded-lg border border-slate-800 bg-[#070B16] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* All Members Score Table */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Users className="h-4 w-4 text-cyan-400" />
              <span>All Teams &amp; Participants ({rows.length})</span>
            </div>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search team or participant..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-64 rounded-xl border border-slate-800 bg-[#070B16] pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/70 uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Team</th>
                    <th className="px-4 py-3">Participant 1</th>
                    <th className="px-4 py-3">Participant 2</th>
                    <th className="px-4 py-3">Participant 3</th>
                    {rounds.map((r) => (
                      <th key={r.roundId} className="px-4 py-3 text-right">
                        {r.name}
                      </th>
                    ))}
                    <th className="px-4 py-3 text-right text-cyan-300">Total Score</th>
                    <th className="px-4 py-3 text-right">Host Selection (1st / 2nd)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loading ? (
                    <tr>
                      <td colSpan={rounds.length + 6} className="px-4 py-10 text-center text-slate-400">
                        Loading all teams and scores...
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={rounds.length + 6} className="px-4 py-10 text-center text-slate-400">
                        No teams found.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr
                        key={row.team.teamId}
                        className={
                          row.isWinner
                            ? 'bg-amber-500/10 hover:bg-amber-500/15'
                            : row.isRunner
                            ? 'bg-cyan-500/10 hover:bg-cyan-500/15'
                            : 'hover:bg-slate-800/30'
                        }
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <TeamLogo
                              teamName={row.team.teamName}
                              logoId={row.team.logoId}
                              size={34}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-white">{row.team.teamName}</span>
                                {row.isWinner && <Badge variant="warning">1st Winner</Badge>}
                                {row.isRunner && <Badge variant="cyan">2nd Runner</Badge>}
                              </div>
                              <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                                {row.team.teamCode} • {row.team.collegeName}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-200">{row.p1 || '—'}</td>
                        <td className="px-4 py-3.5 text-slate-300">{row.p2 || '—'}</td>
                        <td className="px-4 py-3.5 text-slate-300">{row.p3 || '—'}</td>
                        {rounds.map((r) => (
                          <td key={r.roundId} className="px-4 py-3.5 text-right font-mono text-slate-300">
                            {row.roundScores[r.roundId] ?? '—'}
                          </td>
                        ))}
                        <td className="px-4 py-3.5 text-right font-mono text-sm font-bold text-cyan-300">
                          {row.totalScore}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant={row.isWinner ? 'primary' : 'outline'}
                              loading={syncing}
                              onClick={() => handleSetWinner(row.team)}
                              className={
                                row.isWinner
                                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400'
                                  : ''
                              }
                            >
                              <Crown className="h-3.5 w-3.5" />
                              <span>{row.isWinner ? '1st Winner' : 'Select 1st'}</span>
                            </Button>
                            <Button
                              size="sm"
                              variant={row.isRunner ? 'cyan' : 'outline'}
                              loading={syncing}
                              onClick={() => handleSetRunner(row.team)}
                            >
                              <Medal className="h-3.5 w-3.5" />
                              <span>{row.isRunner ? '2nd Runner' : 'Select 2nd'}</span>
                            </Button>
                            <Link
                              to={`/admin/evaluate?teamId=${row.team.teamId}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-300 hover:text-white"
                              title="Evaluate this team"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* JSON Preview Modal */}
        <Modal
          open={jsonModalOpen}
          onClose={() => setJsonModalOpen(false)}
          title="JSON API Payload Preview (/api/results)"
          subtitle="Synced cleanly to Firestore publicApi/results"
          maxWidth="max-w-2xl"
        >
          <pre className="max-h-[60vh] overflow-auto rounded-xl border border-slate-800 bg-[#050811] p-4 font-mono text-xs text-cyan-200">
            {JSON.stringify(jsonPreview || {}, null, 2)}
          </pre>
        </Modal>
      </div>
    </AdminLayout>
  );
}
