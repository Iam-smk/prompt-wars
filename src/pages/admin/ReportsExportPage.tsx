import { useEffect, useState } from 'react';
import {
  Award,
  Bot,
  Download,
  FileSpreadsheet,
  Link2,
  MessageSquare,
  Trophy,
  Users,
} from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { fetchAllTeams } from '@/services/teamService';
import { fetchAllRounds } from '@/services/roundService';
import {
  fetchAllConversationsMetadata,
  fetchAllSubmissions,
} from '@/services/submissionService';
import {
  fetchAllEvaluations,
  syncPublishedLeaderboard,
} from '@/services/evaluationService';
import {
  exportConversationLinksCsv,
  exportFullTranscriptsCsv,
  exportLeaderboardCsv,
  exportRoundMarksCsv,
  exportTeamsCsv,
} from '@/services/exportService';
import type {
  ConversationRecord,
  EvaluationRecord,
  RoundRecord,
  SubmissionRecord,
  TeamRecord,
} from '@/types';

export function ReportsExportPage() {
  const { showToast } = useToast();
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetchAllTeams().catch(() => []),
      fetchAllRounds().catch(() => []),
      fetchAllSubmissions().catch(() => []),
      fetchAllConversationsMetadata().catch(() => []),
      fetchAllEvaluations().catch(() => []),
    ]).then(([t, r, s, c, e]) => {
      setTeams(t);
      setRounds(r);
      setSubmissions(s);
      setConversations(c);
      setEvaluations(e);
    });
  }, []);

  const runExport = async (key: string, fn: () => Promise<void> | void) => {
    setBusyKey(key);
    try {
      await fn();
      showToast('CSV exported', { variant: 'success' });
    } catch (err) {
      showToast('Export failed', {
        description: err instanceof Error ? err.message : 'Unable to generate CSV.',
        variant: 'error',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const exportsList = [
    {
      key: 'teams',
      title: 'Team Directory',
      description: 'All registered teams, team codes, colleges, captain emails, and statuses.',
      icon: Users,
      action: () => exportTeamsCsv(teams),
    },
    {
      key: 'links',
      title: 'Conversation Shared Links',
      description: 'Every team conversation title, source type, shared URL, and prompt/output counts.',
      icon: Link2,
      action: () => exportConversationLinksCsv(teams, rounds, conversations),
    },
    {
      key: 'prompts',
      title: 'Team-Wise Prompts',
      description: 'Every user prompt across all rounds and teams in sequence order.',
      icon: MessageSquare,
      action: () =>
        exportFullTranscriptsCsv({
          submissions,
          teams,
          rounds,
          roleFilter: 'user',
        }),
    },
    {
      key: 'outputs',
      title: 'Team-Wise AI Outputs',
      description: 'Every assistant response across all rounds and teams.',
      icon: Bot,
      action: () =>
        exportFullTranscriptsCsv({
          submissions,
          teams,
          rounds,
          roleFilter: 'assistant',
        }),
    },
    {
      key: 'transcripts',
      title: 'Complete Prompt + Output Transcripts',
      description: 'Full interleaved conversations organized by team, round, and turn sequence.',
      icon: FileSpreadsheet,
      action: () =>
        exportFullTranscriptsCsv({
          submissions,
          teams,
          rounds,
          roleFilter: 'all',
        }),
    },
    {
      key: 'marks',
      title: 'Round-Wise Marks & Comments',
      description: 'Judge evaluations, scores, totals, and comments for every round.',
      icon: Award,
      action: () => exportRoundMarksCsv(teams, rounds, evaluations),
    },
    {
      key: 'leaderboard',
      title: 'Final Ranked Leaderboard',
      description: 'Ranked standings across all rounds computed from finalized evaluations.',
      icon: Trophy,
      action: async () => {
        const entries = await syncPublishedLeaderboard({ teams, rounds, evaluations });
        exportLeaderboardCsv(entries, rounds);
      },
    },
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Reports &amp; CSV Exports
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Generate competition-ready CSV reports directly from live Firestore data.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {exportsList.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.key} className="flex flex-col justify-between">
                <CardContent className="pt-5 space-y-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="font-display text-base font-semibold text-white">
                    {item.title}
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
                  <div className="pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      loading={busyKey === item.key}
                      onClick={() => runExport(item.key, item.action)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download CSV</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </AdminLayout>
  );
}
