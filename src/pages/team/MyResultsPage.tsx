import { useEffect, useState } from 'react';
import { Award, Lock, MessageSquareQuote } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { TeamLayout } from '@/components/layouts/TeamLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { fetchTeamReleasedEvaluations } from '@/services/evaluationService';
import { fetchAllRounds, fetchRubric } from '@/services/roundService';
import type { EvaluationRecord, RubricRecord } from '@/types';
import { formatDateTime } from '@/utils/formatters';

export function MyResultsPage() {
  const { team } = useAuth();
  const [loading, setLoading] = useState(true);
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);
  const [rubrics, setRubrics] = useState<Record<string, RubricRecord>>({});

  useEffect(() => {
    async function load() {
      if (!team?.teamId) {
        setLoading(false);
        return;
      }
      try {
        const [evals, rounds] = await Promise.all([
          fetchTeamReleasedEvaluations(team.teamId).catch(() => []),
          fetchAllRounds().catch(() => []),
        ]);
        setEvaluations(evals);

        const rubricMap: Record<string, RubricRecord> = {};
        for (const r of rounds) {
          const rub = await fetchRubric(r.rubricId || r.roundId).catch(() => null);
          if (rub) rubricMap[r.roundId] = rub;
        }
        setRubrics(rubricMap);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [team?.teamId]);

  const grandTotal = evaluations.reduce((sum, e) => sum + e.totalScore, 0);
  const grandMax = evaluations.reduce((sum, e) => sum + e.maxTotalScore, 0);

  return (
    <TeamLayout>
      <div className="space-y-6">
        <div>
          <Badge variant="violet" className="mb-2">
            <Award className="h-3 w-3" /> Official Evaluation Results
          </Badge>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Team Marks &amp; Judge Feedback
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Scores appear here strictly after organizers finalize and release round results.
          </p>
        </div>

        {loading ? (
          <Skeleton className="h-44 w-full" />
        ) : evaluations.length === 0 ? (
          <EmptyState
            icon={Lock}
            title="Results Not Released Yet"
            description="Your marks and judge comments are kept confidential until the competition organizers release results for each round."
          />
        ) : (
          <div className="space-y-6">
            <Card className="border-cyan-500/30 bg-gradient-to-r from-violet-950/35 via-[#0C1222] to-cyan-950/35">
              <CardContent className="pt-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-slate-400">
                    Released Cumulative Score
                  </p>
                  <p className="mt-1 font-display text-3xl font-bold text-white">
                    {grandTotal}{' '}
                    <span className="text-base font-normal text-slate-400">/ {grandMax}</span>
                  </p>
                </div>
                <Badge variant="success">
                  {evaluations.length} Round(s) Released
                </Badge>
              </CardContent>
            </Card>

            {evaluations.map((ev) => {
              const rubric = rubrics[ev.roundId];
              return (
                <Card key={ev.evaluationId}>
                  <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-white">
                        {ev.roundName}
                      </h2>
                      <p className="text-xs text-slate-400">
                        Evaluated {formatDateTime(ev.evaluatedAt)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-2 text-right">
                      <span className="block text-[10px] uppercase tracking-wider text-cyan-300">
                        Round Score
                      </span>
                      <span className="font-mono text-xl font-bold text-white">
                        {ev.totalScore} / {ev.maxTotalScore}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                          <tr>
                            <th className="py-2 pr-4">Criterion</th>
                            <th className="py-2 px-4 text-right">Maximum</th>
                            <th className="py-2 pl-4 text-right">Awarded</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {rubric
                            ? rubric.criteria.map((c) => (
                                <tr key={c.id}>
                                  <td className="py-2.5 pr-4">
                                    <p className="font-medium text-slate-200">{c.name}</p>
                                    {c.description && (
                                      <p className="text-xs text-slate-500">{c.description}</p>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono text-slate-400">
                                    {c.maxMarks}
                                  </td>
                                  <td className="py-2.5 pl-4 text-right font-mono font-semibold text-cyan-300">
                                    {ev.criteriaScores[c.id] ?? 0}
                                  </td>
                                </tr>
                              ))
                            : Object.entries(ev.criteriaScores).map(([key, val]) => (
                                <tr key={key}>
                                  <td className="py-2.5 pr-4 font-medium text-slate-200">
                                    {key}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-mono text-slate-400">
                                    —
                                  </td>
                                  <td className="py-2.5 pl-4 text-right font-mono font-semibold text-cyan-300">
                                    {val}
                                  </td>
                                </tr>
                              ))}
                        </tbody>
                      </table>
                    </div>

                    {ev.judgeComments && (
                      <div className="rounded-xl border border-slate-800 bg-[#070B16] p-4">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300 mb-1.5">
                          <MessageSquareQuote className="h-3.5 w-3.5" />
                          <span>Judge Comments</span>
                        </div>
                        <p className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {ev.judgeComments}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </TeamLayout>
  );
}
