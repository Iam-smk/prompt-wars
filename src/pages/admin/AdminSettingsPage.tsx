import React, { useEffect, useState } from 'react';
import { History, Settings, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { fetchContestSettings, updateContestSettings } from '@/services/contestService';
import { fetchRecentAuditLogs, recordAuditLog } from '@/services/auditService';
import type { AuditLogRecord, ContestSettings } from '@/types';
import { formatDateTime } from '@/utils/formatters';

export function AdminSettingsPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [settings, setSettings] = useState<ContestSettings>({
    eventId: 'prompt-wars',
    eventName: 'PROMPT WARS',
    organizer: 'DEXUS',
    title: 'PROMPT WARS',
    tagline: 'Intercollegiate AI Prompt Engineering Arena',
    publicLeaderboardEnabled: false,
    allowSelfRegistration: true,
  });
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      fetchContestSettings(),
      fetchRecentAuditLogs(40).catch(() => []),
    ]).then(([c, l]) => {
      setSettings(c);
      setLogs(l);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateContestSettings(settings);
      if (profile) {
        await recordAuditLog({
          action: 'SETTINGS_UPDATED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'contest',
          targetId: 'default',
          details: `Updated contest settings (publicLeaderboard=${settings.publicLeaderboardEnabled}, allowSelfReg=${settings.allowSelfRegistration})`,
        }).catch(() => undefined);
      }
      showToast('Settings saved', { variant: 'success' });
      const refreshedLogs = await fetchRecentAuditLogs(40).catch(() => []);
      setLogs(refreshedLogs);
    } catch (err) {
      showToast('Failed to save settings', {
        description: err instanceof Error ? err.message : 'Permission error.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Admin Settings &amp; Audit Trail
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure global competition settings and inspect immutable administrative audit logs.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5">
            <CardHeader className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-cyan-400" />
              <h2 className="font-display text-base font-semibold text-white">
                Contest Controls
              </h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
                <Input
                  label="Event ID (for Results JSON API)"
                  value={settings.eventId || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, eventId: e.target.value }))}
                />
                <Input
                  label="Event Name (for Results JSON API)"
                  value={settings.eventName || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, eventName: e.target.value }))}
                />
                <Input
                  label="Organizer"
                  value={settings.organizer || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, organizer: e.target.value }))}
                />
                <Input
                  label="Portal Title"
                  value={settings.title}
                  onChange={(e) => setSettings((s) => ({ ...s, title: e.target.value }))}
                />
                <Input
                  label="Tagline"
                  value={settings.tagline}
                  onChange={(e) => setSettings((s) => ({ ...s, tagline: e.target.value }))}
                />

                <label className="flex items-center gap-3 rounded-xl border border-slate-800 bg-[#070B16] p-3 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.allowSelfRegistration}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, allowSelfRegistration: e.target.checked }))
                    }
                    className="accent-violet-500"
                  />
                  <span>Allow teams to self-register on the landing page</span>
                </label>

                <label className="flex items-center gap-3 rounded-xl border border-slate-800 bg-[#070B16] p-3 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.publicLeaderboardEnabled}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        publicLeaderboardEnabled: e.target.checked,
                      }))
                    }
                    className="accent-cyan-400"
                  />
                  <span>Show public leaderboard page to everyone</span>
                </label>

                <Button type="submit" loading={saving} className="w-full">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Save Contest Settings</span>
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-violet-400" />
                <h2 className="font-display text-base font-semibold text-white">
                  Immutable Audit Logs
                </h2>
              </div>
              <Badge variant="default">Latest {logs.length}</Badge>
            </CardHeader>
            <CardContent className="max-h-[460px] overflow-y-auto space-y-2.5">
              {logs.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No administrative audit records yet.
                </p>
              ) : (
                logs.map((log) => (
                  <div
                    key={log.logId}
                    className="rounded-xl border border-slate-800/80 bg-[#070B16] p-3 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="cyan">{log.action}</Badge>
                      <span className="text-[11px] text-slate-500">
                        {formatDateTime(log.timestamp)}
                      </span>
                    </div>
                    <p className="text-slate-200">{log.details}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      Actor: {log.actorEmail} • Target: {log.targetType}/{log.targetId}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}
