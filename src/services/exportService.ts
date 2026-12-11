import type {
  ConversationRecord,
  EvaluationRecord,
  LeaderboardEntry,
  MessageRecord,
  RoundRecord,
  SubmissionRecord,
  TeamRecord,
} from '@/types';
import { buildCsv, downloadCsvFile } from '@/utils/csv';
import { fetchAllConversationMessages, fetchSubmissionConversations } from './submissionService';

export function exportTeamsCsv(teams: TeamRecord[]): void {
  const headers = ['Team ID', 'Team Code', 'Team Name', 'College', 'Captain Email', 'Status', 'Created At'];
  const rows = teams.map((t) => [
    t.teamId,
    t.teamCode,
    t.teamName,
    t.collegeName,
    t.captainEmail,
    t.status,
    t.createdAt || '',
  ]);
  downloadCsvFile('prompt-wars-teams.csv', buildCsv(headers, rows));
}

export function exportRoundMarksCsv(
  teams: TeamRecord[],
  rounds: RoundRecord[],
  evaluations: EvaluationRecord[]
): void {
  const headers = [
    'Team ID',
    'Team Name',
    'College',
    'Round',
    'Status',
    'Total Score',
    'Max Score',
    'Judge Comments',
    'Evaluated By',
    'Evaluated At',
  ];

  const rows: unknown[][] = [];
  for (const ev of evaluations) {
    const team = teams.find((t) => t.teamId === ev.teamId);
    const round = rounds.find((r) => r.roundId === ev.roundId);
    rows.push([
      ev.teamId,
      team?.teamName || ev.teamName,
      team?.collegeName || '',
      round?.name || ev.roundName,
      ev.evaluationStatus,
      ev.totalScore,
      ev.maxTotalScore,
      ev.judgeComments,
      ev.evaluatedByEmail,
      ev.evaluatedAt || '',
    ]);
  }

  downloadCsvFile('prompt-wars-round-marks.csv', buildCsv(headers, rows));
}

export function exportLeaderboardCsv(
  entries: LeaderboardEntry[],
  rounds: RoundRecord[]
): void {
  const headers = ['Rank', 'Team Name', 'College', ...rounds.map((r) => r.name), 'Total Score'];
  const rows = entries.map((e) => [
    e.rank,
    e.teamName,
    e.collegeName,
    ...rounds.map((r) => e.roundScores[r.roundId] ?? 0),
    e.totalScore,
  ]);
  downloadCsvFile('prompt-wars-leaderboard.csv', buildCsv(headers, rows));
}

export function exportConversationLinksCsv(
  teams: TeamRecord[],
  rounds: RoundRecord[],
  conversations: ConversationRecord[]
): void {
  const headers = [
    'Team Name',
    'Round',
    'Conversation #',
    'Conversation Title',
    'Source Type',
    'Shared URL',
    'Prompts',
    'AI Outputs',
    'Status',
  ];

  const rows = conversations.map((c) => {
    const team = teams.find((t) => t.teamId === c.teamId);
    const round = rounds.find((r) => r.roundId === c.roundId);
    return [
      team?.teamName || c.teamId,
      round?.name || c.roundId,
      c.orderIndex + 1,
      c.conversationTitle,
      c.sourceType,
      c.originalUrl || 'Manual Transcript',
      c.promptCount,
      c.outputCount,
      c.extractionStatus,
    ];
  });

  downloadCsvFile('prompt-wars-conversation-links.csv', buildCsv(headers, rows));
}

export async function exportFullTranscriptsCsv(params: {
  submissions: SubmissionRecord[];
  teams: TeamRecord[];
  rounds: RoundRecord[];
  roleFilter?: 'all' | 'user' | 'assistant';
}): Promise<void> {
  const { submissions, teams, rounds, roleFilter = 'all' } = params;
  const headers = [
    'Team Name',
    'Round',
    'Conversation #',
    'Conversation Title',
    'Shared URL',
    'Sequence #',
    'Role',
    'Content',
  ];

  const rows: unknown[][] = [];

  for (const sub of submissions) {
    const team = teams.find((t) => t.teamId === sub.teamId);
    const round = rounds.find((r) => r.roundId === sub.roundId);
    const convs = await fetchSubmissionConversations(sub.submissionId);

    for (const conv of convs) {
      const msgs: MessageRecord[] = await fetchAllConversationMessages(conv.conversationId);
      for (const m of msgs) {
        if (roleFilter !== 'all' && m.role !== roleFilter) continue;
        rows.push([
          team?.teamName || sub.teamName,
          round?.name || sub.roundName,
          conv.orderIndex + 1,
          conv.conversationTitle,
          conv.originalUrl || 'Manual Transcript',
          m.sequenceNumber,
          m.role === 'user' ? 'User / Prompt' : 'Assistant / Output',
          m.content,
        ]);
      }
    }
  }

  const suffix = roleFilter === 'user' ? 'prompts' : roleFilter === 'assistant' ? 'outputs' : 'transcripts';
  downloadCsvFile(`prompt-wars-${suffix}.csv`, buildCsv(headers, rows));
}
