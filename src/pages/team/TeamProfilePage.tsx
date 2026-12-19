import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { TeamLayout } from '@/components/layouts/TeamLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { TeamStatusBadge } from '@/components/shared/StatusBadge';
import { TeamLogo } from '@/components/shared/TeamLogo';
import { updateTeamRecord } from '@/services/teamService';

export function TeamProfilePage() {
  const { team, profile, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const [teamName, setTeamName] = useState(team?.teamName || '');
  const [collegeName, setCollegeName] = useState(team?.collegeName || '');
  const [participant1, setParticipant1] = useState(
    team?.participants?.participant1 || profile?.displayName || ''
  );
  const [participant2, setParticipant2] = useState(team?.participants?.participant2 || '');
  const [participant3, setParticipant3] = useState(team?.participants?.participant3 || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team?.teamId) return;
    setSaving(true);
    try {
      await updateTeamRecord(team.teamId, {
        teamName: teamName.trim(),
        collegeName: collegeName.trim(),
        participants: {
          participant1: participant1.trim(),
          participant2: participant2.trim(),
          participant3: participant3.trim(),
        },
      });
      await refreshProfile();
      showToast('Team profile updated', { variant: 'success' });
    } catch (err) {
      showToast('Update failed', {
        description: err instanceof Error ? err.message : 'Unable to save changes.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <TeamLayout>
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Team Profile
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage your registered team metadata and view your assigned Arena ID.
          </p>
        </div>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <TeamLogo teamName={team?.teamName} logoId={team?.logoId} size={52} animate />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  {team?.teamName}
                </h2>
                <p className="font-mono text-xs text-cyan-300">{team?.teamCode}</p>
              </div>
            </div>
            {team && <TeamStatusBadge status={team.status} />}
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <Input
                label="Team Name"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                required
              />
              <Input
                label="College / Institution"
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                required
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input
                  label="Participant 1"
                  value={participant1}
                  onChange={(e) => setParticipant1(e.target.value)}
                  required
                />
                <Input
                  label="Participant 2"
                  placeholder="Optional"
                  value={participant2}
                  onChange={(e) => setParticipant2(e.target.value)}
                />
                <Input
                  label="Participant 3"
                  placeholder="Optional"
                  value={participant3}
                  onChange={(e) => setParticipant3(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <Input
                  label="Captain Email"
                  value={profile?.email || ''}
                  disabled
                />
                <Input
                  label="Team ID"
                  value={team?.teamId || ''}
                  disabled
                />
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 pt-1">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>Team Code and Account Status are locked by organizers.</span>
              </div>
              <Button type="submit" loading={saving}>
                Save Changes
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </TeamLayout>
  );
}
