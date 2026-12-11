import React, { useEffect, useState } from 'react';
import {
  Edit3,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminLayout } from '@/components/layouts/AdminLayout';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { RoundStatusBadge } from '@/components/shared/StatusBadge';
import {
  DEFAULT_RUBRIC_CRITERIA,
  deleteRound,
  fetchAllRounds,
  fetchRubric,
  makeNewRoundId,
  saveRoundAndRubric,
  seedInitialRounds,
  updateRoundFields,
} from '@/services/roundService';
import { setRoundEvaluationsReleaseState } from '@/services/evaluationService';
import { recordAuditLog } from '@/services/auditService';
import type { ResultsVisibility, RoundRecord, RoundStatus, RubricCriterion } from '@/types';
import { slugifyId } from '@/utils/formatters';

export function RoundManagementPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Round editor form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [order, setOrder] = useState(1);
  const [status, setStatus] = useState<RoundStatus>('open');
  const [submissionOpen, setSubmissionOpen] = useState(true);
  const [maxConversations, setMaxConversations] = useState(5);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [resultsVisibility, setResultsVisibility] = useState<ResultsVisibility>('hidden');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [criteria, setCriteria] = useState<RubricCriterion[]>(DEFAULT_RUBRIC_CRITERIA);

  const loadRounds = async () => {
    setLoading(true);
    try {
      const list = await fetchAllRounds();
      setRounds(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRounds();
  }, []);

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setOrder(rounds.length + 1);
    setStatus('open');
    setSubmissionOpen(true);
    setMaxConversations(5);
    setMaxAttempts(1);
    setResultsVisibility('hidden');
    setStartTime('');
    setEndTime('');
    setCriteria(DEFAULT_RUBRIC_CRITERIA.map((c) => ({ ...c })));
    setModalOpen(true);
  };

  const openEditModal = async (round: RoundRecord) => {
    setEditingId(round.roundId);
    setName(round.name);
    setDescription(round.description);
    setOrder(round.order);
    setStatus(round.status);
    setSubmissionOpen(round.submissionOpen);
    setMaxConversations(round.maxConversations);
    setMaxAttempts(round.maxAttempts);
    setResultsVisibility(round.resultsVisibility);
    setStartTime(round.startTime || '');
    setEndTime(round.endTime || '');

    const rubric = await fetchRubric(round.rubricId || round.roundId).catch(() => null);
    setCriteria(
      rubric?.criteria?.length
        ? rubric.criteria.map((c) => ({ ...c }))
        : DEFAULT_RUBRIC_CRITERIA.map((c) => ({ ...c }))
    );
    setModalOpen(true);
  };

  const handleAddCriterion = () => {
    setCriteria((prev) => [
      ...prev,
      {
        id: `criterion-${Date.now()}`,
        name: 'New Criterion',
        description: '',
        maxMarks: 10,
      },
    ]);
  };

  const handleSaveRound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || criteria.length === 0) return;

    setSaving(true);
    try {
      const roundId = editingId || makeNewRoundId(name);
      const cleanedCriteria = criteria.map((c, idx) => ({
        id: c.id || slugifyId(c.name) || `crit-${idx + 1}`,
        name: c.name.trim() || `Criterion ${idx + 1}`,
        description: c.description?.trim() || '',
        maxMarks: Math.max(1, Number(c.maxMarks) || 10),
      }));

      await saveRoundAndRubric(
        {
          roundId,
          name: name.trim(),
          description: description.trim(),
          order: Number(order) || 1,
          status,
          submissionOpen,
          maxConversations: Math.max(1, Number(maxConversations) || 5),
          maxAttempts: Math.max(1, Number(maxAttempts) || 1),
          resultsVisibility,
          startTime: startTime || null,
          endTime: endTime || null,
          rubricId: roundId,
        },
        cleanedCriteria
      );

      if (profile) {
        await recordAuditLog({
          action: editingId ? 'ROUND_UPDATED' : 'ROUND_CREATED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'round',
          targetId: roundId,
          details: `${editingId ? 'Updated' : 'Created'} round "${name.trim()}" (${cleanedCriteria.length} rubric criteria)`,
        }).catch(() => undefined);
      }

      showToast(editingId ? 'Round updated' : 'Round created', { variant: 'success' });
      setModalOpen(false);
      await loadRounds();
    } catch (err) {
      showToast('Failed to save round', {
        description: err instanceof Error ? err.message : 'Check permissions.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReleaseResults = async (round: RoundRecord) => {
    const nextVis: ResultsVisibility =
      round.resultsVisibility === 'hidden' ? 'team_only' : 'hidden';
    try {
      await updateRoundFields(round.roundId, { resultsVisibility: nextVis });
      const count = await setRoundEvaluationsReleaseState(
        round.roundId,
        nextVis !== 'hidden'
      );
      if (profile) {
        await recordAuditLog({
          action: nextVis === 'hidden' ? 'RESULTS_HIDDEN' : 'RESULTS_RELEASED',
          actorUid: profile.uid,
          actorEmail: profile.email,
          targetType: 'round',
          targetId: round.roundId,
          details: `Set ${round.name} visibility to ${nextVis} (${count} finalized evaluations updated)`,
        }).catch(() => undefined);
      }
      showToast(
        nextVis === 'hidden' ? 'Round results hidden' : 'Round results released to teams',
        { variant: 'success' }
      );
      await loadRounds();
    } catch (err) {
      showToast('Failed to update release state', {
        description: err instanceof Error ? err.message : 'Permission error.',
        variant: 'error',
      });
    }
  };

  const handleDeleteRound = async (round: RoundRecord) => {
    if (!confirm(`Delete round "${round.name}"? Existing submissions will remain orphaned.`)) {
      return;
    }
    try {
      await deleteRound(round.roundId);
      showToast('Round deleted', { variant: 'success' });
      await loadRounds();
    } catch (err) {
      showToast('Delete failed', {
        description: err instanceof Error ? err.message : 'Error.',
        variant: 'error',
      });
    }
  };

  const totalRubricMax = criteria.reduce((s, c) => s + Number(c.maxMarks || 0), 0);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Rounds &amp; Marking Rubrics
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Configure dynamic competition rounds, submission windows, attempt limits, and per-round rubrics.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {rounds.length === 0 && !loading && (
              <Button
                variant="cyan"
                onClick={async () => {
                  await seedInitialRounds();
                  await loadRounds();
                }}
              >
                <Sparkles className="h-4 w-4" />
                <span>Seed Initial 3 Rounds</span>
              </Button>
            )}
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              <span>Add Round</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {rounds.map((r) => (
            <Card key={r.roundId}>
              <CardContent className="pt-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-400">
                        ORDER #{r.order}
                      </span>
                      <RoundStatusBadge status={r.status} />
                      <Badge variant={r.resultsVisibility === 'hidden' ? 'default' : 'success'}>
                        Results: {r.resultsVisibility}
                      </Badge>
                    </div>
                    <h2 className="mt-2 font-display text-xl font-semibold text-white">
                      {r.name}
                    </h2>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      {r.description || 'No description provided.'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-[#070B16] p-3 text-xs">
                  <div>
                    <span className="block text-slate-500">Submissions</span>
                    <span className="font-semibold text-slate-200">
                      {r.submissionOpen ? 'Open' : 'Locked'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-500">Max Convs</span>
                    <span className="font-mono text-slate-200">{r.maxConversations}</span>
                  </div>
                  <div>
                    <span className="block text-slate-500">Max Attempts</span>
                    <span className="font-mono text-slate-200">{r.maxAttempts}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => openEditModal(r)}>
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit Round &amp; Rubric</span>
                    </Button>
                    <Button
                      size="sm"
                      variant={r.resultsVisibility === 'hidden' ? 'cyan' : 'secondary'}
                      onClick={() => handleToggleReleaseResults(r)}
                    >
                      {r.resultsVisibility === 'hidden' ? (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Release Marks</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Hide Marks</span>
                        </>
                      )}
                    </Button>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRound(r)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400 transition-colors"
                    title="Delete round"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {rounds.length === 0 && !loading && (
          <Card>
            <CardContent className="py-12 text-center space-y-3">
              <Layers className="h-10 w-10 text-violet-400 mx-auto" />
              <p className="text-sm text-slate-300">No competition rounds configured yet.</p>
            </CardContent>
          </Card>
        )}

        {/* Round & Rubric Modal */}
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title={editingId ? 'Edit Round & Rubric' : 'Create Competition Round'}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={handleSaveRound} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-3">
                <Input
                  label="Round Name"
                  required
                  placeholder="e.g. Prompt Sprint"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <Input
                label="Order"
                type="number"
                min={1}
                value={order}
                onChange={(e) => setOrder(Number(e.target.value))}
              />
            </div>

            <Textarea
              label="Round Description / Challenge Brief"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as RoundStatus)}
                  className="w-full rounded-xl border border-slate-800 bg-[#070B16] px-3 py-2.5 text-sm text-slate-100"
                >
                  <option value="draft">Draft</option>
                  <option value="open">Open</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Accept Links
                </label>
                <select
                  value={submissionOpen ? 'yes' : 'no'}
                  onChange={(e) => setSubmissionOpen(e.target.value === 'yes')}
                  className="w-full rounded-xl border border-slate-800 bg-[#070B16] px-3 py-2.5 text-sm text-slate-100"
                >
                  <option value="yes">Open</option>
                  <option value="no">Closed</option>
                </select>
              </div>
              <Input
                label="Max Convs"
                type="number"
                min={1}
                value={maxConversations}
                onChange={(e) => setMaxConversations(Number(e.target.value))}
              />
              <Input
                label="Max Attempts"
                type="number"
                min={1}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Number(e.target.value))}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Start Time (Optional)"
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
              <Input
                label="End Time (Optional)"
                type="datetime-local"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Results Visibility
                </label>
                <select
                  value={resultsVisibility}
                  onChange={(e) => setResultsVisibility(e.target.value as ResultsVisibility)}
                  className="w-full rounded-xl border border-slate-800 bg-[#070B16] px-3 py-2.5 text-sm text-slate-100"
                >
                  <option value="hidden">Hidden</option>
                  <option value="team_only">Visible to Teams</option>
                  <option value="public">Public Leaderboard</option>
                </select>
              </div>
            </div>

            {/* Marking Rubric Builder */}
            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Marking Rubric (Total: {totalRubricMax} marks)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Customize scoring criteria and maximum marks for this round.
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={handleAddCriterion}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Criterion</span>
                </Button>
              </div>

              <div className="space-y-2.5">
                {criteria.map((c, idx) => (
                  <div
                    key={c.id}
                    className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-800 bg-[#070B16] p-2.5"
                  >
                    <div className="col-span-5">
                      <input
                        type="text"
                        placeholder="Criterion name"
                        value={c.name}
                        onChange={(e) =>
                          setCriteria((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                          )
                        }
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="col-span-4">
                      <input
                        type="text"
                        placeholder="Brief guidance"
                        value={c.description || ''}
                        onChange={(e) =>
                          setCriteria((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, description: e.target.value } : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300"
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={c.maxMarks}
                        onChange={(e) =>
                          setCriteria((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, maxMarks: Number(e.target.value) } : x
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs font-mono text-cyan-300 text-right"
                      />
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        disabled={criteria.length <= 1}
                        onClick={() =>
                          setCriteria((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 text-slate-500 hover:text-rose-400 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save Round &amp; Rubric
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </AdminLayout>
  );
}
