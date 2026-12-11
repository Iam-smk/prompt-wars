import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileCheck2, Send } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { TeamLayout } from '@/components/layouts/TeamLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { SubmissionStatusBadge } from '@/components/shared/StatusBadge';
import { ConversationViewer } from '@/components/shared/ConversationViewer';
import {
  fetchAllConversationMessages,
  fetchSubmissionConversations,
  fetchTeamSubmissions,
} from '@/services/submissionService';
import type { ConversationRecord, MessageRecord, SubmissionRecord } from '@/types';
import { formatDateTime } from '@/utils/formatters';

interface HydratedSubmission {
  submission: SubmissionRecord;
  conversations: Array<{
    conv: ConversationRecord;
    messages: MessageRecord[];
  }>;
}

export function MySubmissionsPage() {
  const { team } = useAuth();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [hydrated, setHydrated] = useState<HydratedSubmission | null>(null);
  const [loadingConv, setLoadingConv] = useState(false);

  useEffect(() => {
    async function load() {
      if (!team?.teamId) {
        setLoading(false);
        return;
      }
      const list = await fetchTeamSubmissions(team.teamId).catch(() => []);
      setSubmissions(list);
      const paramRound = searchParams.get('round');
      const match = paramRound
        ? list.find((s) => s.roundId === paramRound)
        : list[0];
      if (match) {
        setSelectedId(match.submissionId);
      }
      setLoading(false);
    }
    load();
  }, [team?.teamId, searchParams]);

  useEffect(() => {
    async function loadDetails() {
      const sub = submissions.find((s) => s.submissionId === selectedId);
      if (!sub) {
        setHydrated(null);
        return;
      }
      setLoadingConv(true);
      try {
        const convs = await fetchSubmissionConversations(sub.submissionId, team?.teamId);
        const withMsgs = await Promise.all(
          convs.map(async (conv) => ({
            conv,
            messages: await fetchAllConversationMessages(conv.conversationId),
          }))
        );
        setHydrated({ submission: sub, conversations: withMsgs });
      } finally {
        setLoadingConv(false);
      }
    }
    loadDetails();
  }, [selectedId, submissions]);

  return (
    <TeamLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              My Submissions
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Inspect every conversation, extracted prompt, and AI output submitted by your team.
            </p>
          </div>
          <Link to="/team/submit">
            <Button>
              <Send className="h-4 w-4" />
              <span>Go to Submission Desk</span>
            </Button>
          </Link>
        </div>

        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : submissions.length === 0 ? (
          <EmptyState
            icon={FileCheck2}
            title="No Submissions Yet"
            description="Your team has not submitted or saved any conversations yet. Head to Submit Conversations to extract your first ChatGPT share link."
            action={
              <Link to="/team/submit">
                <Button>Submit Conversations</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            {/* Round Tabs */}
            <div className="flex flex-wrap gap-2">
              {submissions.map((sub) => (
                <button
                  key={sub.submissionId}
                  type="button"
                  onClick={() => setSelectedId(sub.submissionId)}
                  className={`flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm font-medium transition-all ${
                    selectedId === sub.submissionId
                      ? 'border-violet-500/60 bg-violet-600/20 text-white shadow-glow'
                      : 'border-slate-800 bg-[#0C1222] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>{sub.roundName}</span>
                  <SubmissionStatusBadge status={sub.status} />
                </button>
              ))}
            </div>

            {hydrated && (
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="font-display text-lg font-semibold text-white">
                        {hydrated.submission.roundName}
                      </h2>
                      <SubmissionStatusBadge status={hydrated.submission.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Receipt ID:{' '}
                      <span className="font-mono text-cyan-300">
                        {hydrated.submission.submissionId}
                      </span>{' '}
                      • Submitted: {formatDateTime(hydrated.submission.submittedAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-xs font-mono">
                    <span className="text-slate-300">
                      {hydrated.submission.conversationCount} Conversations
                    </span>
                    <span className="text-violet-300">
                      {hydrated.submission.promptCount} Prompts
                    </span>
                    <span className="text-cyan-300">
                      {hydrated.submission.outputCount} Outputs
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                  {loadingConv ? (
                    <Skeleton className="h-48 w-full" />
                  ) : (
                    hydrated.conversations.map(({ conv, messages }, idx) => (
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
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </TeamLayout>
  );
}
