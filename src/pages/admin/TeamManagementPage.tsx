import React, { useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, Edit3, Plus, Search, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { TeamStatusBadge } from '@/components/shared/StatusBadge';
import { adminProvisionTeamAccount } from '@/firebase/auth';
import { fetchAllTeams, setTeamStatus, updateTeamRecord } from '@/services/teamService';
import { recordAuditLog } from '@/services/auditService';
import type { TeamRecord } from '@/types';
import { formatDateTime } from '@/utils/formatters';

export function TeamManagementPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);

  // Create Team Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newCollege, setNewCollege] = useState('');
  const [newCaptain, setNewCaptain] = useState('');
  const [newParticipant2, setNewParticipant2] = useState('');
  const [newParticipant3, setNewParticipant3] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newCode, setNewCode] = useState('');

  // Edit Team Modal
  const [editingTeam, setEditingTeam] = useState<TeamRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editCollege, setEditCollege] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editP1, setEditP1] = useState('');
  const [editP2, setEditP2] = useState('');
  const [editP3, setEditP3] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadTeams = async () => {
    setLoading(true);
    try {
      const list = await fetchAllTeams();
      setTeams(list);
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
        t.collegeName.toLowerCase().includes(q) ||
        t.captainEmail.toLowerCase().includes(q)
    );
  }, [teams, debouncedSearch]);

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
        captainName: newCaptain,
        email: newEmail,
        password: newPassword,
        teamCode: newCode || undefined,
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
      setNewCaptain('');
      setNewParticipant2('');
      setNewParticipant3('');
      setNewEmail('');
      setNewPassword('');
      setNewCode('');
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
    setEditCode(team.teamCode);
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
        teamCode: editCode.trim(),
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

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Team Management
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Create competing teams, manage Team IDs, and enable or disable arena access.
            </p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>Create Team</span>
          </Button>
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
                placeholder="Search name, code, college, email..."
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
                    <th className="px-5 py-3">Team Code</th>
                    <th className="px-5 py-3">Team Name</th>
                    <th className="px-5 py-3">Participants</th>
                    <th className="px-5 py-3">College</th>
                    <th className="px-5 py-3">Captain Email</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Registered</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-slate-400">
                        Loading teams...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-slate-400">
                        No teams found.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((t) => (
                      <tr key={t.teamId} className="hover:bg-slate-800/30">
                        <td className="px-5 py-3.5 font-mono text-cyan-300">{t.teamCode}</td>
                        <td className="px-5 py-3.5 font-semibold text-white">{t.teamName}</td>
                        <td className="px-5 py-3.5 text-slate-300">
                          {[t.participants?.participant1, t.participants?.participant2, t.participants?.participant3]
                            .filter(Boolean)
                            .join(', ') || '—'}
                        </td>
                        <td className="px-5 py-3.5 text-slate-300">{t.collegeName}</td>
                        <td className="px-5 py-3.5 text-slate-400">{t.captainEmail}</td>
                        <td className="px-5 py-3.5">
                          <TeamStatusBadge status={t.status} />
                        </td>
                        <td className="px-5 py-3.5 text-slate-400">
                          {formatDateTime(t.createdAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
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
                              variant={t.status === 'active' ? 'danger' : 'cyan'}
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
              label="Team Code"
              required
              value={editCode}
              onChange={(e) => setEditCode(e.target.value)}
            />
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
