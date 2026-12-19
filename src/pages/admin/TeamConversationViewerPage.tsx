import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  ChevronDown,
  ClipboardCheck,
  Columns2,
  MessageSquareCode,
  Rows3,
  Search,
} from 'lucide-react';
import { useDebounce } from '@/hooks/useDebounce';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ConversationViewer } from '@/components/shared/ConversationViewer';
import { SubmissionStatusBadge } from '@/components/shared/StatusBadge';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { fetchAllTeams } from '@/services/teamService';
import { fetchAllRounds } from '@/services/roundService';
import {
  fetchConversationMessagesPage,
  fetchSubmissionById,
  fetchSubmissionConversations,
  makeSubmissionId,
} from '@/services/submissionService';
import type {
  ConversationRecord,
  MessageRecord,
  RoundRecord,
  SubmissionRecord,
  TeamRecord,
} from '@/types';
import { formatDateTime } from '@/utils/formatters';

interface PaginatedConversationState {
  conv: ConversationRecord;
  messages: MessageRecord[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
  loadingMore: boolean;
}

export function TeamConversationViewerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState(searchParams.get('teamId') || '');
  const [selectedRoundId, setSelectedRoundId] = useState(searchParams.get('roundId') || '');

  const [submission, setSubmission] = useState<SubmissionRecord | null>(null);
  const [convStates, setConvStates] = useState<PaginatedConversationState[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loadingConvs, setLoadingConvs] = useState(false);

  const [layoutMode, setLayoutMode] = useState<'stacked' | 'side-by-side'>('stacked');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebounce(searchQuery, 200);
  const [activeConvIndex, setActiveConvIndex] = useState<number | 'all'>('all');

  useEffect(() => {
    async function loadMeta() {
      const [tList, rList] = await Promise.all([
        fetchAllTeams().catch(() => []),
        fetchAllRounds().catch(() => []),
      ]);
      setTeams(tList);
      setRounds(rList);

      const paramT = searchParams.get('teamId');
      const paramR = searchParams.get('roundId');
      if (!paramT && tList.length > 0) setSelectedTeamId(tList[0].teamId);
      if (!paramR && rList.length > 0) setSelectedRoundId(rList[0].roundId);
      setLoadingMeta(false);
    }
    loadMeta();
  }, [searchParams]);

  useEffect(() => {
    async function loadSubmissionAndConvs() {
      if (!selectedTeamId || !selectedRoundId) return;
      setLoadingConvs(true);
      setActiveConvIndex('all');
      try {
        const subId = makeSubmissionId(selectedTeamId, selectedRoundId);
        const sub = await fetchSubmissionById(subId).catch(() => null);
        setSubmission(sub);

        if (!sub) {
          setConvStates([]);
          return;
        }

        const convs = await fetchSubmissionConversations(subId);
        const states: PaginatedConversationState[] = await Promise.all(
          convs.map(async (conv) => {
            const page = await fetchConversationMessagesPage(conv.conversationId, 40);
            return {
              conv,
              messages: page.messages,
              lastDoc: page.lastDoc,
              hasMore: page.hasMore,
              loadingMore: false,
            };
          })
        );
        setConvStates(states);
      } finally {
        setLoadingConvs(false);
      }
    }
    loadSubmissionAndConvs();
  }, [selectedTeamId, selectedRoundId]);

  const handleLoadMore = async (convId: string) => {
    const target = convStates.find((c) => c.conv.conversationId === convId);
    if (!target || !target.hasMore || target.loadingMore) return;

    setConvStates((prev) =>
      prev.map((c) =>
        c.conv.conversationId === convId ? { ...c, loadingMore: true } : c
      )
    );

    const nextPage = await fetchConversationMessagesPage(convId, 40, target.lastDoc);
    setConvStates((prev) =>
      prev.map((c) =>
        c.conv.conversationId === convId
          ? {
              ...c,
              messages: [...c.messages, ...nextPage.messages],
              lastDoc: nextPage.lastDoc,
              hasMore: nextPage.hasMore,
              loadingMore: false,
            }
          : c
      )
    );
  };

  const selectedTeam = useMemo(
    () => teams.find((t) => t.teamId === selectedTeamId),
    [teams, selectedTeamId]
  );
  const selectedRound = useMemo(
    () => rounds.find((r) => r.roundId === selectedRoundId),
    [rounds, selectedRoundId]
  );

  const visibleConvs =
    activeConvIndex === 'all'
      ? convStates
      : convStates.filter((_, idx) => idx === activeConvIndex);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {selectedTeam && (
              <TeamLogo
                teamName={selectedTeam.teamName}
                logoId={selectedTeam.logoId}
                size={52}
                animate
              />
            )}
            <div>
              <Badge variant="violet" className="mb-2">
                <MessageSquareCode className="h-3 w-3" /> Team-Wise Conversation Inspector
              </Badge>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                {selectedTeam ? `TEAM: ${selectedTeam.teamName}` : 'Conversation Viewer'}
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                {selectedRound ? `Round: ${selectedRound.name}` : 'Select a team and round to inspect all prompts & outputs.'}
              </p>
            </div>
          </div>

          {submission && (
            <Link to={`/admin/evaluate?teamId=${selectedTeamId}&roundId=${selectedRoundId}`}>
              <Button>
                <ClipboardCheck className="h-4 w-4" />
                <span>Evaluate This Team</span>
              </Button>
            </Link>
          )}
        </div>

        {/* Selector & Viewer Controls */}
        <Card>
          <CardContent className="pt-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Select Team
                </label>
                <select
                  value={selectedTeamId}
                  onChange={(e) => {
                    setSelectedTeamId(e.target.value);
                    setSearchParams({ teamId: e.target.value, roundId: selectedRoundId });
                  }}
                  disabled={loadingMeta}
                  className="w-full rounded-xl border border-slate-800 bg-[#070B16] px-3.5 py-2.5 text-sm text-slate-100"
                >
                  {teams.map((t) => (
                    <option key={t.teamId} value={t.teamId}>
                      {t.teamName} ({t.teamCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Select Round
                </label>
                <select
                  value={selectedRoundId}
                  onChange={(e) => {
                    setSelectedRoundId(e.target.value);
                    setSearchParams({ teamId: selectedTeamId, roundId: e.target.value });
                  }}
                  disabled={loadingMeta}
                  className="w-full rounded-xl border border-slate-800 bg-[#070B16] px-3.5 py-2.5 text-sm text-slate-100"
                >
                  {rounds.map((r) => (
                    <option key={r.roundId} value={r.roundId}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Search Transcripts
                </label>
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filter prompts or outputs..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-xl border border-slate-800 bg-[#070B16] pl-9 pr-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>
              </div>
            </div>

            {submission && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <SubmissionStatusBadge status={submission.status} />
                  <span className="text-slate-400">
                    Submitted: {formatDateTime(submission.submittedAt)}
                  </span>
                  <span className="font-mono text-slate-300">
                    {submission.conversationCount} conversations • {submission.promptCount} prompts •{' '}
                    {submission.outputCount} outputs
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex rounded-xl border border-slate-800 bg-[#070B16] p-1">
                    <button
                      type="button"
                      onClick={() => setLayoutMode('stacked')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
                        layoutMode === 'stacked'
                          ? 'bg-violet-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Rows3 className="h-3.5 w-3.5" /> Stacked
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayoutMode('side-by-side')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
                        layoutMode === 'side-by-side'
                          ? 'bg-violet-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Columns2 className="h-3.5 w-3.5" /> Side-by-Side
                    </button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Conversation Jump Pills */}
        {convStates.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveConvIndex('all')}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                activeConvIndex === 'all'
                  ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-[#0C1222] text-slate-400 hover:text-white'
              }`}
            >
              All Conversations ({convStates.length})
            </button>
            {convStates.map((st, idx) => (
              <button
                key={st.conv.conversationId}
                type="button"
                onClick={() => setActiveConvIndex(idx)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeConvIndex === idx
                    ? 'border-violet-500/50 bg-violet-500/20 text-violet-200'
                    : 'border-slate-800 bg-[#0C1222] text-slate-400 hover:text-white'
                }`}
              >
                Conv {String(idx + 1).padStart(2, '0')}: {st.conv.conversationTitle}
              </button>
            ))}
          </div>
        )}

        {/* Viewer Body */}
        {loadingConvs ? (
          <div className="space-y-4">
            <Skeleton className="h-56 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
        ) : !submission || convStates.length === 0 ? (
          <EmptyState
            icon={MessageSquareCode}
            title="No Submission For This Team & Round"
            description="This team has not submitted any conversations for the selected round yet."
          />
        ) : (
          <div className="space-y-6">
            {visibleConvs.map((state) => {
              const originalIndex = convStates.findIndex(
                (c) => c.conv.conversationId === state.conv.conversationId
              );
              return (
                <div key={state.conv.conversationId} className="space-y-2">
                  <ConversationViewer
                    index={originalIndex}
                    title={state.conv.conversationTitle}
                    originalUrl={state.conv.originalUrl}
                    sourceType={state.conv.sourceType}
                    warnings={state.conv.warnings}
                    timestamp={state.conv.createdAt}
                    messages={state.messages}
                    searchQuery={debouncedQuery}
                    layoutMode={layoutMode}
                  />
                  {state.hasMore && (
                    <Card>
                      <CardHeader className="py-3 flex items-center justify-between">
                        <span className="text-xs text-slate-400">
                          Showing {state.messages.length} of {state.conv.messageCount} messages
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={state.loadingMore}
                          onClick={() => handleLoadMore(state.conv.conversationId)}
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                          <span>Load More Messages</span>
                        </Button>
                      </CardHeader>
                    </Card>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
