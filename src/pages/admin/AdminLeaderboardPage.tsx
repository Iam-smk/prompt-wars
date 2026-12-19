import { useEffect, useMemo, useState } from 'react';
import { Download, Globe, Lock, Medal, RefreshCw, Trophy } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { fetchAllTeams } from '@/services/teamService';
import { fetchAllRounds } from '@/services/roundService';
import {
  buildPublicApiResultsPayload,
  fetchAllEvaluations,
  syncPublishedLeaderboard,
} from '@/services/evaluationService';
import { fetchContestSettings, updateContestSettings } from '@/services/contestService';
import { recordAuditLog } from '@/services/auditService';
import { downloadJsonFile } from '@/utils/csv';
import type {
  ContestSettings,
  EvaluationRecord,
  RoundRecord,
  TeamRecord,
} from '@/types';

export function AdminLeaderboardPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);
  const [contest, setContest] = useState<ContestSettings | null>(null);
  const [roundFilter, setRoundFilter] = useState('all');

  const load = async () => {
    setLoading(true);
    try {
      const [t, r, e, c] = await Promise.all([
        fetchAllTeams().catch(() => []),
        fetchAllRounds().catch(() => []),
        fetchAllEvaluations().catch(() => []),
        fetchContestSettings(),
      ]);
      setTeams(t);
      setRounds(r);
      setEvaluations(e);
      setContest(c);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const rankedRows = useMemo(() => {
    const activeTeams = teams.filter((t) => t.status === 'active');
    const rows = activeTeams.map((team) => {
      const roundScores: Record<string, number> = {};
      let total = 0;

      for (const r of rounds) {
        const ev = evaluations.find(
          (e) =>
            e.teamId === team.teamId &&
            e.roundId === r.roundId &&
            e.evaluationStatus === 'finalized'
        );
        if (ev) {
          roundScores[r.roundId] = ev.totalScore;
          if (roundFilter === 'all' || roundFilter === r.roundId) {
            total += ev.totalScore;
          }
        }
      }

      return {
        team,
        roundScores,
        totalScore: total,
      };
    });

    rows.sort((a, b) => b.totalScore - a.totalScore || a.team.teamName.localeCompare(b.team.teamName));
    return rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }, [teams, rounds, evaluations, roundFilter]);

  const handlePublishSnapshot = async () => {
    setPublishing(true);
    try {
      const entries = await syncPublishedLeaderboard({ teams, rounds, evaluations });
      if (profile) {
        await recordAuditLog({
          action: 'LEADERBOARD_SYNCED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'leaderboard',
          targetId: 'all',
          details: `Published leaderboard snapshot for ${entries.length} active teams`,
        }).catch(() => undefined);
      }
      showToast('Leaderboard snapshot synced', { variant: 'success' });
    } catch (err) {
      showToast('Sync failed', {
        description: err instanceof Error ? err.message : 'Error.',
        variant: 'error',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleTogglePublic = async () => {
    const next = !contest?.publicLeaderboardEnabled;
    try {
      await updateContestSettings({ publicLeaderboardEnabled: next });
      if (next) {
        await syncPublishedLeaderboard({ teams, rounds, evaluations });
      }
      setContest((prev) =>
        prev ? { ...prev, publicLeaderboardEnabled: next } : prev
      );
      if (profile) {
        await recordAuditLog({
          action: next ? 'PUBLIC_LEADERBOARD_ENABLED' : 'PUBLIC_LEADERBOARD_HIDDEN',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'contest',
          targetId: 'default',
          details: `Set publicLeaderboardEnabled = ${next}`,
        }).catch(() => undefined);
      }
      showToast(
        next ? 'Public leaderboard is now LIVE' : 'Public leaderboard hidden',
        { variant: 'success' }
      );
    } catch (err) {
      showToast('Update failed', {
        description: err instanceof Error ? err.message : 'Error.',
        variant: 'error',
      });
    }
  };

  const handleExportJson = () => {
    const activeTeams = teams.filter((t) => t.status === 'active');
    const safeEventId = (contest?.eventId || 'prompt-wars').trim() || 'prompt-wars';
    const payload = buildPublicApiResultsPayload({
      teams: activeTeams,
      evaluations,
      winnerTeamId: contest?.winnerTeamId || null,
      runnerTeamId: contest?.runnerTeamId || null,
      eventId: safeEventId,
      eventName: contest?.eventName || contest?.title || 'PROMPT WARS',
      organizer: contest?.organizer || 'DEXUS',
      confirmedAt: contest?.winnerConfirmedAt || null,
    });
    const fileSlug = safeEventId
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    downloadJsonFile(`${fileSlug || 'prompt-wars'}-results.json`, payload);
    showToast('Results JSON downloaded', {
      description: `Exported ${payload.teams.length} team(s) for ${payload.eventName} (${payload.eventId}).`,
      variant: 'success',
    });
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Badge variant="violet" className="mb-2">
              <Trophy className="h-3 w-3" /> Live Competition Standings
            </Badge>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Leaderboard &amp; Results Control
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Computed directly from finalized Firestore evaluations. Control public leaderboard visibility below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" onClick={handleExportJson} disabled={loading}>
              <Download className="h-4 w-4" />
              <span>Export JSON</span>
            </Button>
            <Button variant="outline" loading={publishing} onClick={handlePublishSnapshot}>
              <RefreshCw className="h-4 w-4" />
              <span>Sync Public Snapshot</span>
            </Button>
            <Button
              variant={contest?.publicLeaderboardEnabled ? 'danger' : 'cyan'}
              onClick={handleTogglePublic}
            >
              {contest?.publicLeaderboardEnabled ? (
                <>
                  <Lock className="h-4 w-4" />
                  <span>Hide Public Leaderboard</span>
                </>
              ) : (
                <>
                  <Globe className="h-4 w-4" />
                  <span>Publish Public Leaderboard</span>
                </>
              )}
            </Button>
          </div>
        </div>

        <Card className="overflow-hidden">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={contest?.publicLeaderboardEnabled ? 'success' : 'default'}>
                Public Status: {contest?.publicLeaderboardEnabled ? 'Published' : 'Hidden'}
              </Badge>
              <Badge variant="violet">
                {contest?.eventName || 'PROMPT WARS'}
              </Badge>
              <Badge variant="cyan">
                ID: {contest?.eventId || 'prompt-wars'}
              </Badge>
            </div>
            <select
              value={roundFilter}
              onChange={(e) => setRoundFilter(e.target.value)}
              className="rounded-xl border border-slate-800 bg-[#070B16] px-3 py-1.5 text-xs text-slate-200"
            >
              <option value="all">Sort by Total Score (All Rounds)</option>
              {rounds.map((r) => (
                <option key={r.roundId} value={r.roundId}>
                  Sort by {r.name}
                </option>
              ))}
            </select>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-slate-900/70 text-xs uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-5 py-3.5">Rank</th>
                    <th className="px-5 py-3.5">Team</th>
                    {rounds.map((r) => (
                      <th key={r.roundId} className="px-5 py-3.5 text-right">
                        {r.name}
                      </th>
                    ))}
                    <th className="px-5 py-3.5 text-right text-cyan-300">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loading ? (
                    <tr>
                      <td colSpan={rounds.length + 3} className="px-5 py-10 text-center text-slate-400">
                        Computing standings...
                      </td>
                    </tr>
                  ) : rankedRows.length === 0 ? (
                    <tr>
                      <td colSpan={rounds.length + 3} className="px-5 py-10 text-center text-slate-400">
                        No active teams found.
                      </td>
                    </tr>
                  ) : (
                    rankedRows.map((row) => (
                      <tr key={row.team.teamId} className="hover:bg-slate-800/30">
                        <td className="px-5 py-3.5 font-mono font-bold">
                          {row.rank <= 3 ? (
                            <span className="inline-flex items-center gap-1.5 text-amber-300">
                              <Medal className="h-4 w-4" /> #{row.rank}
                            </span>
                          ) : (
                            <span className="text-slate-400">#{row.rank}</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <TeamLogo
                              teamName={row.team.teamName}
                              logoId={row.team.logoId}
                              size={34}
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-white">{row.team.teamName}</p>
                              <p className="text-xs text-slate-400">{row.team.collegeName}</p>
                            </div>
                          </div>
                        </td>
                        {rounds.map((r) => (
                          <td key={r.roundId} className="px-5 py-3.5 text-right font-mono text-slate-300">
                            {row.roundScores[r.roundId] ?? '—'}
                          </td>
                        ))}
                        <td className="px-5 py-3.5 text-right font-mono text-base font-bold text-cyan-300">
                          {row.totalScore}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
