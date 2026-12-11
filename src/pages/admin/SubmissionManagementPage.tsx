import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardCheck,
  Eye,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { SubmissionStatusBadge } from '@/components/shared/StatusBadge';
import {
  fetchAllConversationsMetadata,
  fetchAllSubmissions,
  reopenSubmissionByAdmin,
} from '@/services/submissionService';
import { fetchAllRounds } from '@/services/roundService';
import { fetchAllTeams } from '@/services/teamService';
import { recordAuditLog } from '@/services/auditService';
import type { ConversationRecord, RoundRecord, SubmissionRecord, TeamRecord } from '@/types';
import { formatDateTime } from '@/utils/formatters';

export function SubmissionManagementPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [roundFilter, setRoundFilter] = useState('all');

  const loadData = async () => {
    setLoading(true);
    try {
      const [s, c, r, t] = await Promise.all([
        fetchAllSubmissions().catch(() => []),
        fetchAllConversationsMetadata().catch(() => []),
        fetchAllRounds().catch(() => []),
        fetchAllTeams().catch(() => []),
      ]);
      setSubmissions(s);
      setConversations(c);
      setRounds(r);
      setTeams(t);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Detect duplicate shared URLs across teams
  const duplicateGroups = useMemo(() => {
    const byUrl = new Map<string, ConversationRecord[]>();
    for (const c of conversations) {
      const key = (c.originalUrl || '').trim().toLowerCase();
      if (!key) continue;
      const list = byUrl.get(key) || [];
      list.push(c);
      byUrl.set(key, list);
    }
    const flagged: Array<{ url: string; records: ConversationRecord[] }> = [];
    for (const [url, recs] of byUrl.entries()) {
      const distinctTeams = new Set(recs.map((r) => r.teamId));
      if (distinctTeams.size > 1 || recs.length > 1) {
        flagged.push({ url, records: recs });
      }
    }
    return flagged;
  }, [conversations]);

  const filteredSubs = useMemo(() => {
    return submissions.filter((s) => {
      if (roundFilter !== 'all' && s.roundId !== roundFilter) return false;
      if (debouncedSearch.trim()) {
        const q = debouncedSearch.trim().toLowerCase();
        if (
          !s.teamName.toLowerCase().includes(q) &&
          !s.roundName.toLowerCase().includes(q) &&
          !s.submissionId.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [submissions, roundFilter, debouncedSearch]);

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
          details: `Reopened submission for ${sub.teamName} (${sub.roundName})`,
        }).catch(() => undefined);
      }
      showToast('Submission reopened', { variant: 'success' });
      await loadData();
    } catch (err) {
      showToast('Failed to reopen', {
        description: err instanceof Error ? err.message : 'Error.',
        variant: 'error',
      });
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Submission Management
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Inspect every round submission, detect duplicate ChatGPT shared URLs, and unlock resubmissions.
          </p>
        </div>

        {/* Duplicate Shared-Link Detector */}
        {duplicateGroups.length > 0 && (
          <Card className="border-amber-500/40 bg-amber-950/15">
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-300">
                <AlertTriangle className="h-5 w-5" />
                <h2 className="font-display text-base font-semibold">
                  Duplicate Shared URL Alerts ({duplicateGroups.length})
                </h2>
              </div>
              <Badge variant="warning">Requires Judge Review</Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              {duplicateGroups.map((grp) => (
                <div
                  key={grp.url}
                  className="rounded-xl border border-amber-500/25 bg-[#070B16]/80 p-3.5 text-xs space-y-2"
                >
                  <p className="font-mono text-amber-200 break-all">{grp.url}</p>
                  <div className="flex flex-wrap gap-2">
                    {grp.records.map((rec) => {
                      const team = teams.find((t) => t.teamId === rec.teamId);
                      const round = rounds.find((r) => r.roundId === rec.roundId);
                      return (
                        <Link
                          key={rec.conversationId}
                          to={`/admin/viewer?teamId=${rec.teamId}&roundId=${rec.roundId}`}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-amber-400"
                        >
                          {team?.teamName || rec.teamId} — {round?.name || rec.roundId}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Submissions Table */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-white">
              All Submissions ({filteredSubs.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search team or round..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="rounded-xl border border-slate-800 bg-[#070B16] pl-8 pr-3 py-1.5 text-xs text-slate-100"
                />
              </div>
              <select
                value={roundFilter}
                onChange={(e) => setRoundFilter(e.target.value)}
                className="rounded-xl border border-slate-800 bg-[#070B16] px-3 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Rounds</option>
                {rounds.map((r) => (
                  <option key={r.roundId} value={r.roundId}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-900/60 uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3">Team</th>
                  <th className="px-5 py-3">Round</th>
                  <th className="px-5 py-3 text-right">Convs</th>
                  <th className="px-5 py-3 text-right">Prompts</th>
                  <th className="px-5 py-3 text-right">Outputs</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Submitted At</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-400">
                      Loading submissions...
                    </td>
                  </tr>
                ) : filteredSubs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-400">
                      No submissions found.
                    </td>
                  </tr>
                ) : (
                  filteredSubs.map((sub) => (
                    <tr key={sub.submissionId} className="hover:bg-slate-800/30">
                      <td className="px-5 py-3.5 font-semibold text-white">{sub.teamName}</td>
                      <td className="px-5 py-3.5 text-slate-300">{sub.roundName}</td>
                      <td className="px-5 py-3.5 text-right font-mono">{sub.conversationCount}</td>
                      <td className="px-5 py-3.5 text-right font-mono text-violet-300">
                        {sub.promptCount}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-cyan-300">
                        {sub.outputCount}
                      </td>
                      <td className="px-5 py-3.5">
                        <SubmissionStatusBadge status={sub.status} />
                      </td>
                      <td className="px-5 py-3.5 text-slate-400">
                        {formatDateTime(sub.submittedAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/admin/viewer?teamId=${sub.teamId}&roundId=${sub.roundId}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-500"
                          >
                            <Eye className="h-3 w-3" /> Viewer
                          </Link>
                          <Link
                            to={`/admin/evaluate?teamId=${sub.teamId}&roundId=${sub.roundId}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] text-violet-200 hover:bg-violet-500/25"
                          >
                            <ClipboardCheck className="h-3 w-3" /> Evaluate
                          </Link>
                          {(sub.status === 'submitted' || sub.status === 'evaluated') && (
                            <button
                              type="button"
                              onClick={() => handleReopen(sub)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20"
                              title="Permit resubmission"
                            >
                              <RotateCcw className="h-3 w-3" /> Reopen
                            </button>
                          )}
                        </div>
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
