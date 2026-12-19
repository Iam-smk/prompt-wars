import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Lock, Medal, Trophy } from 'lucide-react';
import { fetchContestSettings } from '@/services/contestService';
import { fetchPublishedLeaderboard } from '@/services/evaluationService';
import { fetchAllRounds } from '@/services/roundService';
import type { ContestSettings, LeaderboardEntry, RoundRecord } from '@/types';
import { Logo } from '@/components/shared/Logo';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { Card, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';

export function PublicLeaderboardPage() {
  const [loading, setLoading] = useState(true);
  const [contest, setContest] = useState<ContestSettings | null>(null);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    async function load() {
      try {
        const settings = await fetchContestSettings();
        setContest(settings);
        if (settings.publicLeaderboardEnabled) {
          const [rData, lbData] = await Promise.all([
            fetchAllRounds().catch(() => []),
            fetchPublishedLeaderboard().catch(() => []),
          ]);
          setRounds(rData.filter((r) => r.resultsVisibility === 'public'));
          setEntries(lbData);
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="min-h-screen bg-[#060913] arena-grid-bg text-slate-100">
      <header className="border-b border-slate-800/80 bg-[#060913]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6 py-4">
          <Logo />
          <Link
            to="/login"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/50 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Portal</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Badge variant="cyan" className="mb-2">
              <Trophy className="h-3 w-3" /> Official Standings
            </Badge>
            <h1 className="font-display text-3xl font-bold text-white">
              PROMPT WARS Leaderboard
            </h1>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : !contest?.publicLeaderboardEnabled ? (
          <Card>
            <CardContent className="py-16 text-center space-y-3">
              <Lock className="h-10 w-10 text-amber-400 mx-auto" />
              <h2 className="font-display text-xl font-semibold text-white">
                Standings Are Currently Hidden
              </h2>
              <p className="max-w-md mx-auto text-sm text-slate-400">
                Competition judges have not published the public leaderboard yet.
              </p>
            </CardContent>
          </Card>
        ) : entries.length === 0 ? (
          <Card>
            <CardContent className="py-14 text-center text-sm text-slate-400">
              No evaluated scores have been published to the leaderboard yet.
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden">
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
                  {entries.map((entry) => (
                    <tr key={entry.teamId} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-5 py-4 font-mono font-bold">
                        {entry.rank <= 3 ? (
                          <span className="inline-flex items-center gap-1.5 text-amber-300">
                            <Medal className="h-4 w-4" /> #{entry.rank}
                          </span>
                        ) : (
                          <span className="text-slate-400">#{entry.rank}</span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <TeamLogo teamName={entry.teamName} size={34} />
                          <div className="min-w-0">
                            <p className="font-semibold text-white">{entry.teamName}</p>
                            <p className="text-xs text-slate-400">{entry.collegeName}</p>
                          </div>
                        </div>
                      </td>
                      {rounds.map((r) => (
                        <td key={r.roundId} className="px-5 py-4 text-right font-mono text-slate-300">
                          {entry.roundScores[r.roundId] ?? '—'}
                        </td>
                      ))}
                      <td className="px-5 py-4 text-right font-mono text-base font-bold text-cyan-300">
                        {entry.totalScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
