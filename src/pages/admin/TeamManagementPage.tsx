import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  Edit3,
  FileJson,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { TeamStatusBadge } from '@/components/shared/StatusBadge';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { LOT_IDENTITIES } from '@/data/lotIdentities';
import { adminProvisionTeamAccount } from '@/firebase/auth';
import { updateContestSettings } from '@/services/contestService';
import {
  deleteTeamAndData,
  fetchAllTeams,
  setTeamStatus,
  updateTeamRecord,
} from '@/services/teamService';
import { recordAuditLog } from '@/services/auditService';
import { parseTeamImportJson, type TeamImportParseResult } from '@/utils/teamImportParser';
import { buildCsv, downloadCsvFile } from '@/utils/csv';
import type { TeamRecord } from '@/types';
import { formatDateTime } from '@/utils/formatters';

interface ImportOutcomeRow {
  teamName: string;
  teamId: string;
  email: string;
  password: string;
  participants: string;
  status: 'created' | 'failed';
  message: string;
}

function generateRandomPassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function TeamManagementPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Create Team Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newCollege, setNewCollege] = useState('');
  const [newProgramme, setNewProgramme] = useState('');
  const [newCaptain, setNewCaptain] = useState('');
  const [newParticipant2, setNewParticipant2] = useState('');
  const [newParticipant3, setNewParticipant3] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newLogoId, setNewLogoId] = useState('');

  // Edit Team Modal
  const [editingTeam, setEditingTeam] = useState<TeamRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editCollege, setEditCollege] = useState('');
  const [editProgramme, setEditProgramme] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editLogoId, setEditLogoId] = useState('');
  const [editP1, setEditP1] = useState('');
  const [editP2, setEditP2] = useState('');
  const [editP3, setEditP3] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Import JSON Modal
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('');
  const [passwordMode, setPasswordMode] = useState<'shared' | 'random'>('shared');
  const [sharedPassword, setSharedPassword] = useState('PromptWars@2026');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');
  const [importOutcomes, setImportOutcomes] = useState<ImportOutcomeRow[] | null>(null);

  // Delete Confirmation Modal (single or bulk)
  const [teamsToDelete, setTeamsToDelete] = useState<TeamRecord[]>([]);
  const [deleting, setDeleting] = useState(false);

  const loadTeams = async () => {
    setLoading(true);
    try {
      const list = await fetchAllTeams();
      setTeams(list);
      setSelectedIds(new Set());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeams();
  }, []);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.teamName.toLowerCase().includes(q) ||
        t.teamCode.toLowerCase().includes(q) ||
        t.teamId.toLowerCase().includes(q) ||
        t.collegeName.toLowerCase().includes(q) ||
        t.captainEmail.toLowerCase().includes(q) ||
        (t.participants?.participant1 || '').toLowerCase().includes(q) ||
        (t.participants?.participant2 || '').toLowerCase().includes(q) ||
        (t.participants?.participant3 || '').toLowerCase().includes(q)
    );
  }, [teams, debouncedSearch]);

  const parsedImport: TeamImportParseResult | null = useMemo(() => {
    if (!rawJsonText.trim()) return null;
    return parseTeamImportJson(rawJsonText);
  }, [rawJsonText]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast('Password too short', {
        description: 'Minimum 6 characters required for team login.',
        variant: 'warning',
      });
      return;
    }
    setCreating(true);
    try {
      const created = await adminProvisionTeamAccount({
        teamName: newTeamName,
        collegeName: newCollege,
        programme: newProgramme || undefined,
        captainName: newCaptain,
        email: newEmail,
        password: newPassword,
        teamCode: newCode || undefined,
        logoId: newLogoId || undefined,
        participants: {
          participant1: newCaptain,
          participant2: newParticipant2,
          participant3: newParticipant3,
        },
      });
      if (profile) {
        await recordAuditLog({
          action: 'TEAM_CREATED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'team',
          targetId: created.teamId,
          details: `Created team ${created.teamName} (${created.teamCode})`,
        }).catch(() => undefined);
      }
      showToast('Team provisioned', {
        description: `${created.teamName} (${created.teamCode}) is active.`,
        variant: 'success',
      });
      setCreateOpen(false);
      setNewTeamName('');
      setNewCollege('');
      setNewProgramme('');
      setNewCaptain('');
      setNewParticipant2('');
      setNewParticipant3('');
      setNewEmail('');
      setNewPassword('');
      setNewCode('');
      setNewLogoId('');
      await loadTeams();
    } catch (err) {
      showToast('Team creation failed', {
        description: err instanceof Error ? err.message : 'Unable to create team.',
        variant: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (team: TeamRecord) => {
    setEditingTeam(team);
    setEditName(team.teamName);
    setEditCollege(team.collegeName);
    setEditProgramme(team.programme || '');
    setEditCode(team.teamCode);
    setEditLogoId(team.logoId || '');
    setEditP1(team.participants?.participant1 || '');
    setEditP2(team.participants?.participant2 || '');
    setEditP3(team.participants?.participant3 || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeam) return;
    setSavingEdit(true);
    try {
      await updateTeamRecord(editingTeam.teamId, {
        teamName: editName.trim(),
        collegeName: editCollege.trim(),
        programme: editProgramme.trim(),
        teamCode: editCode.trim(),
        logoId: editLogoId,
        participants: {
          participant1: editP1.trim(),
          participant2: editP2.trim(),
          participant3: editP3.trim(),
        },
      });
      if (profile) {
        await recordAuditLog({
          action: 'TEAM_UPDATED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'team',
          targetId: editingTeam.teamId,
          details: `Updated metadata for team ${editName}`,
        }).catch(() => undefined);
      }
      showToast('Team updated', { variant: 'success' });
      setEditingTeam(null);
      await loadTeams();
    } catch (err) {
      showToast('Update failed', {
        description: err instanceof Error ? err.message : 'Unable to save.',
        variant: 'error',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleStatus = async (team: TeamRecord) => {
    const nextStatus = team.status === 'active' ? 'disabled' : 'active';
    try {
      await setTeamStatus(team.teamId, team.captainUserId, nextStatus);
      if (profile) {
        await recordAuditLog({
          action: nextStatus === 'disabled' ? 'TEAM_DISABLED' : 'TEAM_ENABLED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'team',
          targetId: team.teamId,
          details: `Set team ${team.teamName} status to ${nextStatus}`,
        }).catch(() => undefined);
      }
      showToast(`Team ${nextStatus}`, { variant: 'success' });
      await loadTeams();
    } catch (err) {
      showToast('Status update failed', {
        description: err instanceof Error ? err.message : 'Error updating team status.',
        variant: 'error',
      });
    }
  };

  const handleJsonFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawJsonText(text);
    setImportOutcomes(null);
    e.target.value = '';
  };

  const handleRunBulkImport = async () => {
    if (!parsedImport || parsedImport.teams.length === 0) return;
    if (passwordMode === 'shared' && sharedPassword.trim().length < 6) {
      showToast('Password too short', {
        description: 'Shared initial password must be at least 6 characters.',
        variant: 'warning',
      });
      return;
    }

    setImporting(true);
    setImportOutcomes(null);
    if (parsedImport.eventId || parsedImport.eventName || parsedImport.organizer) {
      await updateContestSettings({
        ...(parsedImport.eventId ? { eventId: parsedImport.eventId } : {}),
        ...(parsedImport.eventName ? { eventName: parsedImport.eventName } : {}),
        ...(parsedImport.organizer ? { organizer: parsedImport.organizer } : {}),
      }).catch(() => undefined);
    }
    const outcomes: ImportOutcomeRow[] = [];

    for (let i = 0; i < parsedImport.teams.length; i += 1) {
      const item = parsedImport.teams[i];
      setImportProgress(`Provisioning ${i + 1} of ${parsedImport.teams.length}: ${item.teamName}...`);
      const pwd =
        passwordMode === 'shared' ? sharedPassword.trim() : generateRandomPassword(10);

      try {
        const created = await adminProvisionTeamAccount({
          email: item.email,
          password: pwd,
          teamName: item.teamName,
          collegeName: item.collegeName,
          programme: item.programme,
          captainName: item.captainName,
          customTeamId: item.teamId || undefined,
          logoId: item.logoId,
          participants: item.participants,
          participantDetails: item.participantDetails,
        });

        outcomes.push({
          teamName: created.teamName,
          teamId: created.teamId,
          email: created.captainEmail,
          password: pwd,
          participants: [
            item.participants.participant1,
            item.participants.participant2,
            item.participants.participant3,
          ]
            .filter(Boolean)
            .join(', '),
          status: 'created',
          message: `Created (${created.teamCode})`,
        });
      } catch (err) {
        outcomes.push({
          teamName: item.teamName,
          teamId: item.teamId || '—',
          email: item.email,
          password: '',
          participants: [
            item.participants.participant1,
            item.participants.participant2,
            item.participants.participant3,
          ]
            .filter(Boolean)
            .join(', '),
          status: 'failed',
          message: err instanceof Error ? err.message : 'Failed to create team.',
        });
      }
    }

    const createdCount = outcomes.filter((o) => o.status === 'created').length;
    if (profile && createdCount > 0) {
      await recordAuditLog({
        action: 'TEAMS_BULK_IMPORTED',
        actorUid: profile.uid,
        actorEmail: profile.email,
        targetType: 'teams',
        targetId: parsedImport.eventId || 'json-import',
        details: `Bulk imported ${createdCount}/${outcomes.length} teams from ${parsedImport.eventName || 'JSON'}`,
      }).catch(() => undefined);
    }

    setImportOutcomes(outcomes);
    setImportProgress('');
    setImporting(false);
    await loadTeams();
    showToast('JSON import finished', {
      description: `${createdCount} created, ${outcomes.length - createdCount} skipped/failed.`,
      variant: createdCount > 0 ? 'success' : 'warning',
    });
  };

  const handleDownloadCredentialsCsv = () => {
    if (!importOutcomes) return;
    const created = importOutcomes.filter((o) => o.status === 'created');
    const csv = buildCsv(
      ['Team Name', 'Team ID', 'Login Email', 'Initial Password', 'Participants'],
      created.map((o) => [o.teamName, o.teamId, o.email, o.password, o.participants])
    );
    downloadCsvFile('prompt-wars-imported-team-credentials.csv', csv);
  };

  const handleConfirmDelete = async () => {
    if (teamsToDelete.length === 0) return;
    setDeleting(true);
    let deletedCount = 0;
    try {
      for (const team of teamsToDelete) {
        await deleteTeamAndData(team);
        deletedCount += 1;
        if (profile) {
          await recordAuditLog({
            action: 'TEAM_DELETED',
            actorUid: profile.uid,
            actorEmail: profile.email,
            targetType: 'team',
            targetId: team.teamId,
            details: `Deleted team ${team.teamName} (${team.teamCode}) and all associated Firestore records`,
          }).catch(() => undefined);
        }
      }
      showToast(
        deletedCount === 1
          ? `Deleted team ${teamsToDelete[0].teamName}`
          : `Deleted ${deletedCount} teams`,
        { variant: 'success' }
      );
      setTeamsToDelete([]);
      await loadTeams();
    } catch (err) {
      showToast('Delete failed', {
        description: err instanceof Error ? err.message : 'Unable to delete team.',
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const toggleSelectRow = (teamId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) next.delete(teamId);
      else next.add(teamId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length && filtered.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((t) => t.teamId)));
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Team Management
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Create competing teams manually or via JSON upload, manage Team IDs, and delete or disable teams.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {selectedIds.size > 0 && (
              <Button
                variant="danger"
                onClick={() =>
                  setTeamsToDelete(teams.filter((t) => selectedIds.has(t.teamId)))
                }
              >
                <Trash2 className="h-4 w-4" />
                <span>Delete Selected ({selectedIds.size})</span>
              </Button>
            )}
            <Button
              variant="cyan"
              onClick={() => {
                setImportOutcomes(null);
                setImportOpen(true);
              }}
            >
              <Upload className="h-4 w-4" />
              <span>Import JSON</span>
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              <span>Create Team</span>
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Users className="h-4 w-4 text-cyan-400" />
              <span>Registered Teams ({filtered.length})</span>
            </div>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, ID, college, participant..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-64 rounded-xl border border-slate-800 bg-[#070B16] pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/60 uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={filtered.length > 0 && selectedIds.size === filtered.length}
                        onChange={toggleSelectAll}
                        className="accent-cyan-400"
                        aria-label="Select all visible teams"
                      />
                    </th>
                    <th className="px-4 py-3">Team Code</th>
                    <th className="px-4 py-3">Team Name</th>
                    <th className="px-4 py-3">Participants</th>
                    <th className="px-4 py-3">College</th>
                    <th className="px-4 py-3">Captain Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Registered</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="px-5 py-10 text-center text-slate-400">
                        Loading teams...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-5 py-10 text-center text-slate-400">
                        No teams found.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((t) => (
                      <tr key={t.teamId} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(t.teamId)}
                            onChange={() => toggleSelectRow(t.teamId)}
                            className="accent-cyan-400"
                            aria-label={`Select ${t.teamName}`}
                          />
                        </td>
                        <td className="px-4 py-3.5 font-mono text-cyan-300">{t.teamCode}</td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <TeamLogo teamName={t.teamName} logoId={t.logoId} size={34} />
                            <div className="min-w-0">
                              <p className="font-semibold text-white">{t.teamName}</p>
                              <p className="text-[10px] font-mono text-slate-500">{t.teamId}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {[
                            t.participants?.participant1,
                            t.participants?.participant2,
                            t.participants?.participant3,
                          ]
                            .filter(Boolean)
                            .join(', ') || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          <p>{t.collegeName}</p>
                          {t.programme && (
                            <p className="text-[10px] text-slate-500">{t.programme}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-400">{t.captainEmail}</td>
                        <td className="px-4 py-3.5">
                          <TeamStatusBadge status={t.status} />
                        </td>
                        <td className="px-4 py-3.5 text-slate-400">
                          {formatDateTime(t.createdAt)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEdit(t)}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </Button>
                            <Button
                              size="sm"
                              variant={t.status === 'active' ? 'secondary' : 'cyan'}
                              onClick={() => handleToggleStatus(t)}
                            >
                              {t.status === 'active' ? (
                                <>
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>Disable</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Enable</span>
                                </>
                              )}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => setTeamsToDelete([t])}
                              title={`Delete ${t.teamName}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </Button>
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

        {/* Bulk JSON Import Modal */}
        <Modal
          open={importOpen}
          onClose={() => !importing && setImportOpen(false)}
          title="Import Teams from JSON"
          subtitle="Upload or paste an event JSON export containing teams and participants."
          maxWidth="max-w-3xl"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-cyan-500/40 bg-cyan-500/5 p-4">
              <div className="flex items-center gap-3">
                <FileJson className="h-6 w-6 text-cyan-300 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-white">
                    Select a `.json` teams file
                  </p>
                  <p className="text-xs text-slate-400">
                    Supports `teams[]` with `teamId`, `teamName`, `email`, `college`, `programme`, and `participants[]`.
                  </p>
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleJsonFileSelected}
              />
              <Button
                type="button"
                variant="cyan"
                size="sm"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Choose JSON File</span>
              </Button>
            </div>

            <Textarea
              label="Or Paste JSON Content"
              rows={5}
              disabled={importing}
              placeholder='{ "eventName": "TREASURE HUNT", "teams": [ ... ] }'
              value={rawJsonText}
              onChange={(e) => {
                setRawJsonText(e.target.value);
                setImportOutcomes(null);
              }}
            />

            {/* Parse Validation Errors */}
            {parsedImport && parsedImport.errors.length > 0 && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200 space-y-1">
                <p className="font-semibold text-rose-300">JSON Validation Issues</p>
                {parsedImport.errors.map((err, i) => (
                  <p key={i}>• {err}</p>
                ))}
              </div>
            )}

            {/* Preview Parsed Teams */}
            {parsedImport && parsedImport.teams.length > 0 && !importOutcomes && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="success">
                      {parsedImport.teams.length} Team(s) Ready
                    </Badge>
                    {parsedImport.eventName && (
                      <Badge variant="violet">{parsedImport.eventName}</Badge>
                    )}
                    {parsedImport.eventId && (
                      <Badge variant="cyan">ID: {parsedImport.eventId}</Badge>
                    )}
                  </div>
                </div>

                <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Team</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">College</th>
                        <th className="px-3 py-2">Participants</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {parsedImport.teams.map((t, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2.5">
                              <TeamLogo teamName={t.teamName} logoId={t.logoId} size={30} />
                              <div className="min-w-0">
                                <p className="font-semibold text-white">{t.teamName}</p>
                                <p className="font-mono text-[10px] text-slate-500">
                                  {t.teamId || 'auto-id'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-cyan-300">{t.email}</td>
                          <td className="px-3 py-2 text-slate-300">{t.collegeName}</td>
                          <td className="px-3 py-2 text-slate-300">
                            {[
                              t.participants.participant1,
                              t.participants.participant2,
                              t.participants.participant3,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Initial Password Strategy */}
                <div className="rounded-xl border border-slate-800 bg-[#070B16] p-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Login Password Setup for Imported Teams
                  </p>
                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                      <input
                        type="radio"
                        checked={passwordMode === 'shared'}
                        onChange={() => setPasswordMode('shared')}
                        className="accent-cyan-400"
                      />
                      <span>Use shared initial password</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                      <input
                        type="radio"
                        checked={passwordMode === 'random'}
                        onChange={() => setPasswordMode('random')}
                        className="accent-cyan-400"
                      />
                      <span>Auto-generate unique password per team</span>
                    </label>
                  </div>
                  {passwordMode === 'shared' && (
                    <Input
                      label="Shared Initial Password (Min 6 chars)"
                      value={sharedPassword}
                      onChange={(e) => setSharedPassword(e.target.value)}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Import Outcomes */}
            {importOutcomes && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">
                    Import Summary ({importOutcomes.filter((o) => o.status === 'created').length} created)
                  </p>
                  {importOutcomes.some((o) => o.status === 'created') && (
                    <Button size="sm" variant="cyan" onClick={handleDownloadCredentialsCsv}>
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Credentials CSV</span>
                    </Button>
                  )}
                </div>
                <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Team</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">Password</th>
                        <th className="px-3 py-2">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {importOutcomes.map((o, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-medium text-white">{o.teamName}</td>
                          <td className="px-3 py-2 text-slate-300">{o.email}</td>
                          <td className="px-3 py-2 font-mono text-cyan-300">
                            {o.password || '—'}
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant={o.status === 'created' ? 'success' : 'danger'}>
                              {o.message}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {importProgress && (
              <p className="text-xs font-mono text-cyan-300">{importProgress}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                disabled={importing}
                onClick={() => setImportOpen(false)}
              >
                Close
              </Button>
              {!importOutcomes && (
                <Button
                  type="button"
                  loading={importing}
                  disabled={!parsedImport || parsedImport.teams.length === 0}
                  onClick={handleRunBulkImport}
                >
                  <Upload className="h-4 w-4" />
                  <span>
                    Create {parsedImport?.teams.length || 0} Team(s)
                  </span>
                </Button>
              )}
            </div>
          </div>
        </Modal>

        {/* Delete Team Confirmation Modal */}
        <Modal
          open={teamsToDelete.length > 0}
          onClose={() => !deleting && setTeamsToDelete([])}
          title={
            teamsToDelete.length === 1
              ? `Delete Team "${teamsToDelete[0].teamName}"?`
              : `Delete ${teamsToDelete.length} Selected Teams?`
          }
          subtitle="This permanently deletes team records and all associated competition data."
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <div>
                  <p className="font-semibold text-rose-300">
                    Permanent Action
                  </p>
                  <p className="mt-1 leading-relaxed">
                    Deleting {teamsToDelete.length === 1 ? 'this team' : 'these teams'} removes the team profile, user access record, submissions, conversations, messages, evaluations, and leaderboard entries from Firestore.
                  </p>
                  <p className="mt-1 text-rose-300/80">
                    Note: If you later want to re-register the exact same login email in Firebase Auth, remove the user in Firebase Console → Authentication.
                  </p>
                </div>
              </div>
            </div>

            <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-800 bg-[#070B16] p-3 text-xs space-y-1">
              {teamsToDelete.map((t) => (
                <div key={t.teamId} className="flex justify-between">
                  <span className="font-semibold text-white">{t.teamName}</span>
                  <span className="font-mono text-slate-400">{t.captainEmail}</span>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={deleting}
                onClick={() => setTeamsToDelete([])}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={deleting}
                onClick={handleConfirmDelete}
              >
                <Trash2 className="h-4 w-4" />
                <span>Confirm Delete</span>
              </Button>
            </div>
          </div>
        </Modal>

        {/* Create Team Modal */}
        <Modal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Provision New Team"
          subtitle="Creates a Firebase Auth login and isolated team workspace without signing you out."
        >
          <form onSubmit={handleCreateTeam} className="space-y-4">
            <Input
              label="Team Name"
              required
              placeholder="e.g. INNOVATORS"
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="College / Institution"
                required
                placeholder="e.g. PSG Tech"
                value={newCollege}
                onChange={(e) => setNewCollege(e.target.value)}
              />
              <Input
                label="Team Code (Optional)"
                placeholder="Auto-generated if blank"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
              />
            </div>
            <Input
              label="Programme / Department (Optional)"
              placeholder="e.g. Computer Science"
              value={newProgramme}
              onChange={(e) => setNewProgramme(e.target.value)}
            />
            <Input
              label="Participant 1 (Captain)"
              required
              placeholder="Full name"
              value={newCaptain}
              onChange={(e) => setNewCaptain(e.target.value)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Participant 2 (Optional)"
                placeholder="Member 2 name"
                value={newParticipant2}
                onChange={(e) => setNewParticipant2(e.target.value)}
              />
              <Input
                label="Participant 3 (Optional)"
                placeholder="Member 3 name"
                value={newParticipant3}
                onChange={(e) => setNewParticipant3(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium uppercase tracking-wider text-slate-300">
                Team Emblem (Auto-matched from name if blank)
              </label>
              <div className="flex items-center gap-3">
                <TeamLogo teamName={newTeamName} logoId={newLogoId || undefined} size={38} animate />
                <select
                  value={newLogoId}
                  onChange={(e) => setNewLogoId(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  <option value="">Auto-match from team name</option>
                  {LOT_IDENTITIES.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Input
              label="Captain Login Email"
              type="email"
              required
              placeholder="innovators@college.edu"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
            <Input
              label="Initial Password"
              type="password"
              required
              placeholder="Min 6 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={creating}>
                Provision Team
              </Button>
            </div>
          </form>
        </Modal>

        {/* Edit Team Modal */}
        <Modal
          open={Boolean(editingTeam)}
          onClose={() => setEditingTeam(null)}
          title="Edit Team Details"
          subtitle={editingTeam ? `Team ID: ${editingTeam.teamId}` : undefined}
        >
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <Input
              label="Team Name"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
            <Input
              label="College / Institution"
              required
              value={editCollege}
              onChange={(e) => setEditCollege(e.target.value)}
            />
            <Input
              label="Programme (Optional)"
              value={editProgramme}
              onChange={(e) => setEditProgramme(e.target.value)}
            />
            <Input
              label="Team Code"
              required
              value={editCode}
              onChange={(e) => setEditCode(e.target.value)}
            />
            <div className="space-y-1.5">
              <label className="block text-xs font-medium uppercase tracking-wider text-slate-300">
                Team Emblem
              </label>
              <div className="flex items-center gap-3">
                <TeamLogo teamName={editName} logoId={editLogoId || undefined} size={38} animate />
                <select
                  value={editLogoId}
                  onChange={(e) => setEditLogoId(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  <option value="">Auto-match from team name</option>
                  {LOT_IDENTITIES.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Participant 1"
                value={editP1}
                onChange={(e) => setEditP1(e.target.value)}
              />
              <Input
                label="Participant 2"
                value={editP2}
                onChange={(e) => setEditP2(e.target.value)}
              />
              <Input
                label="Participant 3"
                value={editP3}
                onChange={(e) => setEditP3(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setEditingTeam(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingEdit}>
                Save Changes
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </AdminLayout>
  );
}
