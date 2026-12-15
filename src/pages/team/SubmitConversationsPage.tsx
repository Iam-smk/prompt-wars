import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  Link2,
  Lock,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { TeamLayout } from '@/components/layouts/TeamLayout';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { ConversationViewer } from '@/components/shared/ConversationViewer';
import { fetchAllRounds } from '@/services/roundService';
import {
  checkUrlDuplicateStatus,
  fetchAllConversationMessages,
  fetchSubmissionById,
  fetchSubmissionConversations,
  makeSubmissionId,
  saveTeamRoundSubmission,
} from '@/services/submissionService';
import { extractChatGptLink, parseManualTranscriptText } from '@/services/extractionClient';
import { compressImageFileToDataUrl } from '@/utils/imageCompress';
import type { DraftConversationItem, RoundRecord, SubmissionRecord } from '@/types';
import type { ExtractedRole } from '../../../api/parser/types';
import { formatDateTime } from '@/utils/formatters';

function createEmptyConversationItem(index: number): DraftConversationItem {
  return {
    localId: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: `Conversation ${index + 1}`,
    originalUrl: '',
    sourceType: 'chatgpt_share',
    extractionStatus: 'idle',
    warnings: [],
    messages: [],
    promptCount: 0,
    outputCount: 0,
    manualRawText: '',
  };
}

export function SubmitConversationsPage() {
  const { team } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [selectedRoundId, setSelectedRoundId] = useState('');
  const [existingSubmission, setExistingSubmission] = useState<SubmissionRecord | null>(null);
  const [items, setItems] = useState<DraftConversationItem[]>([createEmptyConversationItem(0)]);
  const [step, setStep] = useState<'input' | 'preview' | 'receipt'>('input');
  const [loadingPage, setLoadingPage] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SubmissionRecord | null>(null);

  useEffect(() => {
    async function loadRounds() {
      const rList = await fetchAllRounds().catch(() => []);
      setRounds(rList);
      const paramRound = searchParams.get('round');
      const preferred =
        rList.find((r) => r.roundId === paramRound) ||
        rList.find((r) => r.status === 'open' && r.submissionOpen) ||
        rList[0];
      if (preferred) {
        setSelectedRoundId(preferred.roundId);
      }
      setLoadingPage(false);
    }
    loadRounds();
  }, [searchParams]);

  // Load any existing draft / reopened / submitted record for the selected round
  useEffect(() => {
    async function loadExisting() {
      if (!team?.teamId || !selectedRoundId) return;
      const subId = makeSubmissionId(team.teamId, selectedRoundId);
      const sub = await fetchSubmissionById(subId).catch(() => null);
      setExistingSubmission(sub);

      if (sub) {
        const convs = await fetchSubmissionConversations(subId, team.teamId).catch(() => []);
        if (convs.length > 0) {
          const loaded: DraftConversationItem[] = [];
          for (const c of convs) {
            const msgs = await fetchAllConversationMessages(c.conversationId).catch(() => []);
            loaded.push({
              localId: c.conversationId,
              title: c.conversationTitle,
              originalUrl: c.originalUrl,
              sourceType: c.sourceType,
              extractionStatus: c.sourceType === 'manual_paste' ? 'manual' : 'extracted',
              parserStrategy: c.parserStrategy,
              warnings: c.warnings,
              messages: msgs,
              promptCount: c.promptCount,
              outputCount: c.outputCount,
            });
          }
          setItems(loaded);
          return;
        }
      }
      setItems([createEmptyConversationItem(0)]);
    }
    loadExisting();
  }, [team?.teamId, selectedRoundId]);

  const currentRound = useMemo(
    () => rounds.find((r) => r.roundId === selectedRoundId),
    [rounds, selectedRoundId]
  );

  const isLocked =
    existingSubmission?.status === 'submitted' ||
    existingSubmission?.status === 'evaluated';

  const roundClosed =
    !currentRound || currentRound.status !== 'open' || !currentRound.submissionOpen;

  const attemptsExhausted =
    Boolean(currentRound) &&
    (existingSubmission?.attemptCount || 0) >= (currentRound?.maxAttempts || 1) &&
    existingSubmission?.status !== 'reopened';

  const readOnly = isLocked || roundClosed || attemptsExhausted;

  const updateItem = (localId: string, patch: Partial<DraftConversationItem>) => {
    setItems((prev) => prev.map((it) => (it.localId === localId ? { ...it, ...patch } : it)));
  };

  const handleAddConversation = () => {
    if (currentRound && items.length >= currentRound.maxConversations) {
      showToast('Conversation limit reached', {
        description: `This round allows up to ${currentRound.maxConversations} conversations per team.`,
        variant: 'warning',
      });
      return;
    }
    setItems((prev) => [...prev, createEmptyConversationItem(prev.length)]);
  };

  const handleRemoveConversation = (localId: string) => {
    setItems((prev) => {
      if (prev.length <= 1) return [createEmptyConversationItem(0)];
      return prev.filter((it) => it.localId !== localId);
    });
  };

  const handleMoveConversation = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleExtractSingle = async (item: DraftConversationItem) => {
    if (!item.originalUrl.trim()) {
      showToast('URL required', {
        description: 'Paste a ChatGPT shared link before extracting.',
        variant: 'warning',
      });
      return;
    }

    updateItem(item.localId, {
      extractionStatus: 'extracting',
      errorCode: undefined,
      errorMessage: undefined,
    });

    const [result, isDuplicate] = await Promise.all([
      extractChatGptLink(item.originalUrl),
      checkUrlDuplicateStatus(item.originalUrl),
    ]);

    if (!result.ok) {
      updateItem(item.localId, {
        extractionStatus: 'error',
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        messages: [],
        promptCount: 0,
        outputCount: 0,
        duplicateWarning: isDuplicate,
      });
      showToast('Extraction failed', {
        description: result.errorMessage || 'Could not extract conversation.',
        variant: 'error',
      });
      return;
    }

    const customTitle =
      item.title && !/^Conversation \d+$/i.test(item.title.trim())
        ? item.title
        : result.conversationTitle || item.title;

    updateItem(item.localId, {
      sourceType: 'chatgpt_share',
      originalUrl: result.canonicalUrl || item.originalUrl,
      title: customTitle,
      extractionStatus: 'extracted',
      parserStrategy: result.parserStrategy,
      warnings: result.warnings,
      messages: result.messages,
      promptCount: result.promptCount,
      outputCount: result.outputCount,
      duplicateWarning: isDuplicate,
    });

    showToast('Conversation extracted', {
      description: `Extracted ${result.promptCount} prompts and ${result.outputCount} AI outputs.`,
      variant: 'success',
    });
  };

  const handleExtractAllPending = async () => {
    const pending = items.filter(
      (it) =>
        it.sourceType === 'chatgpt_share' &&
        it.originalUrl.trim() &&
        it.extractionStatus !== 'extracted'
    );
    if (pending.length === 0) {
      showToast('Nothing to extract', {
        description: 'All entered links are already extracted or empty.',
      });
      return;
    }
    for (const item of pending) {
      await handleExtractSingle(item);
    }
  };

  const handleParseManual = (item: DraftConversationItem) => {
    const result = parseManualTranscriptText(
      item.manualRawText || '',
      item.title,
      item.originalUrl
    );
    if (!result.ok) {
      updateItem(item.localId, {
        extractionStatus: 'error',
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
      });
      showToast('Transcript parsing failed', {
        description: result.errorMessage,
        variant: 'error',
      });
      return;
    }

    updateItem(item.localId, {
      sourceType: 'manual_paste',
      extractionStatus: 'manual',
      parserStrategy: result.parserStrategy,
      warnings: result.warnings,
      messages: result.messages,
      promptCount: result.promptCount,
      outputCount: result.outputCount,
      errorCode: undefined,
      errorMessage: undefined,
    });

    showToast('Manual transcript parsed', {
      description: `Detected ${result.promptCount} prompts and ${result.outputCount} outputs. Review roles in Preview.`,
      variant: 'success',
    });
  };

  const handleToggleRole = (
    localId: string,
    sequenceNumber: number,
    nextRole: ExtractedRole
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.localId !== localId) return it;
        let lastPromptSeq: number | null = null;
        const updatedMessages = it.messages.map((m) => {
          const updatedRole = m.sequenceNumber === sequenceNumber ? nextRole : m.role;
          if (updatedRole === 'user') {
            lastPromptSeq = m.sequenceNumber;
            return { ...m, role: updatedRole, associatedPromptSequence: null };
          }
          return {
            ...m,
            role: updatedRole,
            associatedPromptSequence: lastPromptSeq,
          };
        });
        return {
          ...it,
          messages: updatedMessages,
          promptCount: updatedMessages.filter((m) => m.role === 'user').length,
          outputCount: updatedMessages.filter((m) => m.role === 'assistant').length,
        };
      })
    );
  };

  const handleAttachImageFile = async (
    localId: string,
    sequenceNumber: number,
    file: File
  ) => {
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      const imageMd = `![ChatGPT Generated Image](${dataUrl})`;
      setItems((prev) =>
        prev.map((it) => {
          if (it.localId !== localId) return it;
          return {
            ...it,
            messages: it.messages.map((m) => {
              if (m.sequenceNumber !== sequenceNumber) return m;
              const hasToken = /\[\[CHATGPT_IMAGE\|[^\]]+\]\]/.test(m.content);
              const nextContent = hasToken
                ? m.content.replace(/\[\[CHATGPT_IMAGE\|[^\]]+\]\]/, imageMd)
                : `${m.content}\n\n${imageMd}`.trim();
              return { ...m, content: nextContent };
            }),
          };
        })
      );
      showToast('Image attached to AI output', { variant: 'success' });
    } catch (err) {
      showToast('Could not attach image', {
        description: err instanceof Error ? err.message : 'Invalid image file.',
        variant: 'error',
      });
    }
  };

  const validItems = useMemo(
    () => items.filter((it) => it.messages.length > 0),
    [items]
  );

  const summary = useMemo(
    () => ({
      conversations: validItems.length,
      prompts: validItems.reduce((s, x) => s + x.promptCount, 0),
      outputs: validItems.reduce((s, x) => s + x.outputCount, 0),
    }),
    [validItems]
  );

  const handleSaveDraft = async () => {
    if (!team || !currentRound) return;
    if (validItems.length === 0) {
      showToast('No extracted conversations', {
        description: 'Extract at least one link or parse a manual transcript first.',
        variant: 'warning',
      });
      return;
    }
    setSubmitting(true);
    try {
      const saved = await saveTeamRoundSubmission({
        teamId: team.teamId,
        teamName: team.teamName,
        roundId: currentRound.roundId,
        roundName: currentRound.name,
        items: validItems,
        finalize: false,
      });
      setExistingSubmission(saved);
      showToast('Draft saved to Firestore', { variant: 'success' });
    } catch (err) {
      showToast('Failed to save draft', {
        description: err instanceof Error ? err.message : 'Check permissions and try again.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (!team || !currentRound) return;
    if (validItems.length === 0) {
      showToast('Cannot submit empty round', {
        description: 'Extract at least one valid conversation before submitting.',
        variant: 'error',
      });
      return;
    }
    setSubmitting(true);
    try {
      const saved = await saveTeamRoundSubmission({
        teamId: team.teamId,
        teamName: team.teamName,
        roundId: currentRound.roundId,
        roundName: currentRound.name,
        items: validItems,
        finalize: true,
      });
      setExistingSubmission(saved);
      setReceipt(saved);
      setStep('receipt');
      showToast('Submission locked and confirmed!', { variant: 'success' });
    } catch (err) {
      showToast('Submission failed', {
        description: err instanceof Error ? err.message : 'Firestore denied write or network error.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <TeamLayout>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <Badge variant="cyan" className="mb-2">
              <Sparkles className="h-3 w-3" /> Conversation Extraction Engine
            </Badge>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Submit Your ChatGPT Conversations
            </h1>
            <p className="mt-1 text-sm text-slate-400 max-w-2xl">
              Paste the ChatGPT shared conversation links used by your team. Our system will extract your prompts and AI responses and organize them automatically for evaluation.
            </p>
          </div>

          {step !== 'receipt' && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0C1222] p-1">
              <button
                type="button"
                onClick={() => setStep('input')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  step === 'input'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                1. Links &amp; Extract
              </button>
              <button
                type="button"
                disabled={validItems.length === 0}
                onClick={() => setStep('preview')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                  step === 'preview'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                2. Preview &amp; Confirm
              </button>
            </div>
          )}
        </div>

        {/* Round Selector & Live Counters */}
        <Card>
          <CardContent className="pt-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex-1 min-w-[240px]">
              <label
                htmlFor="round-select"
                className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5"
              >
                Competition Round
              </label>
              <select
                id="round-select"
                value={selectedRoundId}
                onChange={(e) => {
                  setSelectedRoundId(e.target.value);
                  setStep('input');
                  setReceipt(null);
                }}
                disabled={loadingPage}
                className="w-full max-w-md rounded-xl border border-slate-800 bg-[#070B16] px-3.5 py-2.5 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
              >
                {rounds.length === 0 && <option value="">No rounds configured</option>}
                {rounds.map((r) => (
                  <option key={r.roundId} value={r.roundId}>
                    Round {r.order}: {r.name} ({r.status === 'open' && r.submissionOpen ? 'Open' : 'Closed'})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-slate-800 bg-[#070B16] px-4 py-2 text-center">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Conversations</p>
                <p className="font-mono text-lg font-bold text-white">
                  {summary.conversations}
                  <span className="text-xs font-normal text-slate-500">
                    /{currentRound?.maxConversations ?? '—'}
                  </span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#070B16] px-4 py-2 text-center">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Prompts</p>
                <p className="font-mono text-lg font-bold text-violet-300">{summary.prompts}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#070B16] px-4 py-2 text-center">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">AI Outputs</p>
                <p className="font-mono text-lg font-bold text-cyan-300">{summary.outputs}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Locked / Closed Notice */}
        {readOnly && step !== 'receipt' && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-start gap-3 text-sm text-amber-200">
            <Lock className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-300">
                {isLocked
                  ? 'Submission Locked'
                  : attemptsExhausted
                  ? 'Maximum Submission Attempts Reached'
                  : 'Submissions Closed for This Round'}
              </p>
              <p className="mt-0.5 text-xs text-amber-200/85">
                {isLocked
                  ? 'Your team has finalized this round. Only an organizer can reopen it for resubmission.'
                  : 'Contact an organizer if you need this round reopened or adjusted.'}
              </p>
            </div>
          </div>
        )}

        {/* STEP 3: RECEIPT */}
        {step === 'receipt' && receipt ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950/35 via-[#0C1222] to-[#080D1B] p-8 text-center space-y-5 shadow-2xl"
          >
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <div>
              <Badge variant="success" className="mb-2">
                Submission Confirmed &amp; Locked
              </Badge>
              <h2 className="font-display text-2xl font-bold text-white">
                {receipt.roundName} — Response Received
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                All conversations, prompts, and AI outputs are securely stored for judging.
              </p>
            </div>

            <div className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-[#060913]/80 p-5 text-left space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Submission ID</span>
                <span className="font-mono text-cyan-300">{receipt.submissionId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Team</span>
                <span className="font-medium text-white">{receipt.teamName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Timestamp</span>
                <span className="text-slate-200">{formatDateTime(receipt.submittedAt)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-800">
                <span className="text-slate-400">Totals</span>
                <span className="font-mono text-slate-200">
                  {receipt.conversationCount} conversations • {receipt.promptCount} prompts •{' '}
                  {receipt.outputCount} outputs
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button onClick={() => navigate('/team/submissions')}>
                View My Submissions
              </Button>
              <Button variant="outline" onClick={() => navigate('/team')}>
                Back to Dashboard
              </Button>
            </div>
          </motion.div>
        ) : step === 'preview' ? (
          /* STEP 2: EXTRACTION PREVIEW & FINAL SUBMISSION */
          <div className="space-y-6">
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    Extraction Preview &amp; Verification
                  </h2>
                  <p className="text-xs text-slate-400">
                    Review every extracted prompt and AI output. You can reorder conversations, switch incorrect manual roles, or return to add another link.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setStep('input')}>
                    ← Edit Links
                  </Button>
                  {!readOnly && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={submitting}
                      onClick={handleSaveDraft}
                    >
                      Save Draft
                    </Button>
                  )}
                </div>
              </CardHeader>
            </Card>

            <div className="space-y-6">
              {validItems.map((item, idx) => (
                <ConversationViewer
                  key={item.localId}
                  index={idx}
                  title={item.title}
                  originalUrl={item.originalUrl}
                  sourceType={item.sourceType}
                  warnings={item.warnings}
                  messages={item.messages}
                  allowRoleEdit={!readOnly && item.sourceType === 'manual_paste'}
                  onToggleRole={(seq, nextRole) =>
                    handleToggleRole(item.localId, seq, nextRole)
                  }
                  onAttachImageFile={
                    !readOnly
                      ? (seq, file) => handleAttachImageFile(item.localId, seq, file)
                      : undefined
                  }
                />
              ))}
            </div>

            {!readOnly && (
              <Card className="border-violet-500/35 bg-gradient-to-r from-violet-950/35 to-cyan-950/25">
                <CardContent className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Ready to Lock Your Round Submission?
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Once submitted, your {summary.conversations} conversation(s) ({summary.prompts} prompts, {summary.outputs} outputs) will be locked unless reopened by an organizer.
                    </p>
                  </div>
                  <Button
                    size="lg"
                    loading={submitting}
                    onClick={handleFinalSubmit}
                    className="shrink-0"
                  >
                    <Send className="h-4 w-4" />
                    <span>SUBMIT FINAL RESPONSE</span>
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>
        ) : (
          /* STEP 1: MULTI-LINK INPUT & EXTRACTION */
          <div className="space-y-5">
            <AnimatePresence>
              {items.map((item, idx) => (
                <motion.div
                  key={item.localId}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                >
                  <Card className="overflow-hidden">
                    <CardHeader className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/40">
                      <div className="flex items-center gap-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/20 border border-violet-500/40 font-mono text-xs font-bold text-violet-300">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-display text-sm font-semibold text-white">
                          Conversation {idx + 1}
                        </span>
                        {item.extractionStatus === 'extracted' && (
                          <Badge variant="success">
                            Extracted ({item.promptCount}P / {item.outputCount}O)
                          </Badge>
                        )}
                        {item.extractionStatus === 'manual' && (
                          <Badge variant="warning">
                            Manual Transcript ({item.promptCount}P / {item.outputCount}O)
                          </Badge>
                        )}
                        {item.extractionStatus === 'error' && (
                          <Badge variant="danger">Extraction Issue</Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {/* Mode Toggle: Link vs Manual Paste */}
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            updateItem(item.localId, {
                              sourceType:
                                item.sourceType === 'chatgpt_share'
                                  ? 'manual_paste'
                                  : 'chatgpt_share',
                              errorMessage: undefined,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300 transition-colors disabled:opacity-40"
                        >
                          {item.sourceType === 'chatgpt_share' ? (
                            <>
                              <ClipboardPaste className="h-3.5 w-3.5" />
                              <span>Paste Conversation Manually</span>
                            </>
                          ) : (
                            <>
                              <Link2 className="h-3.5 w-3.5" />
                              <span>Use ChatGPT Share Link</span>
                            </>
                          )}
                        </button>

                        {!readOnly && items.length > 1 && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleMoveConversation(idx, -1)}
                              disabled={idx === 0}
                              className="rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:text-white disabled:opacity-30"
                              title="Move up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveConversation(idx, 1)}
                              disabled={idx === items.length - 1}
                              className="rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:text-white disabled:opacity-30"
                              title="Move down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}

                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemoveConversation(item.localId)}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                            title="Remove conversation"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                        <div className="md:col-span-4">
                          <Input
                            label="Conversation Title (Optional)"
                            placeholder="e.g. Creative Advertisement Draft"
                            disabled={readOnly}
                            value={item.title}
                            onChange={(e) =>
                              updateItem(item.localId, { title: e.target.value })
                            }
                          />
                        </div>

                        {item.sourceType === 'chatgpt_share' ? (
                          <div className="md:col-span-8 flex flex-col sm:flex-row sm:items-end gap-3">
                            <div className="flex-1">
                              <Input
                                label="ChatGPT Shared Conversation URL"
                                type="url"
                                disabled={readOnly}
                                placeholder="https://chatgpt.com/share/xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                value={item.originalUrl}
                                onChange={(e) =>
                                  updateItem(item.localId, { originalUrl: e.target.value })
                                }
                              />
                            </div>
                            <Button
                              type="button"
                              variant="cyan"
                              disabled={readOnly}
                              loading={item.extractionStatus === 'extracting'}
                              onClick={() => handleExtractSingle(item)}
                              className="shrink-0"
                            >
                              <Wand2 className="h-4 w-4" />
                              <span>Extract Link</span>
                            </Button>
                          </div>
                        ) : (
                          <div className="md:col-span-8">
                            <Input
                              label="Reference ChatGPT URL (Optional)"
                              type="url"
                              disabled={readOnly}
                              placeholder="https://chatgpt.com/share/..."
                              value={item.originalUrl}
                              onChange={(e) =>
                                updateItem(item.localId, { originalUrl: e.target.value })
                              }
                            />
                          </div>
                        )}
                      </div>

                      {item.duplicateWarning && (
                        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-amber-200">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                          <span>
                            Duplicate link notice: This shared URL has already been submitted previously. Organizers will review duplicate link usage.
                          </span>
                        </div>
                      )}

                      {item.errorMessage && (
                        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 space-y-2.5 text-xs text-rose-200">
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                            <div>
                              <p className="font-semibold text-rose-300">
                                {item.errorCode || 'EXTRACTION_ERROR'}
                              </p>
                              <p className="mt-0.5 text-rose-200/90 leading-relaxed">
                                {item.errorMessage}
                              </p>
                            </div>
                          </div>
                          {item.sourceType === 'chatgpt_share' && !readOnly && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                updateItem(item.localId, { sourceType: 'manual_paste' })
                              }
                            >
                              <ClipboardPaste className="h-3.5 w-3.5" />
                              <span>Switch to Paste Conversation Manually</span>
                            </Button>
                          )}
                        </div>
                      )}

                      {item.sourceType === 'manual_paste' && (
                        <div className="space-y-3 rounded-xl border border-slate-800 bg-[#070B16] p-4">
                          <Textarea
                            label="Paste Conversation Transcript"
                            rows={7}
                            disabled={readOnly}
                            placeholder={`You said:\nCreate a funny advertisement for a self-stirring coffee cup.\n\nChatGPT said:\nIntroducing the cup that works harder than your alarm clock...`}
                            value={item.manualRawText || ''}
                            onChange={(e) =>
                              updateItem(item.localId, { manualRawText: e.target.value })
                            }
                          />
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-[11px] text-slate-400">
                              Tip: Prefix turns with <code className="text-cyan-300">You said:</code> / <code className="text-cyan-300">ChatGPT said:</code> or <code className="text-cyan-300">User:</code> / <code className="text-cyan-300">Assistant:</code>. You can adjust any role in Preview.
                            </p>
                            <Button
                              type="button"
                              variant="cyan"
                              size="sm"
                              disabled={readOnly}
                              onClick={() => handleParseManual(item)}
                            >
                              <Wand2 className="h-3.5 w-3.5" />
                              <span>Parse Transcript</span>
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Compact Extraction Summary Strip */}
                      {item.messages.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-2.5 text-xs">
                          <span className="text-emerald-300 font-medium">
                            Ready: {item.promptCount} user prompt(s) and {item.outputCount} AI output(s) preserved in order.
                          </span>
                          <button
                            type="button"
                            onClick={() => setStep('preview')}
                            className="inline-flex items-center gap-1 font-medium text-cyan-300 hover:text-cyan-200"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Inspect in Preview</span>
                          </button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </AnimatePresence>

            {/* Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-3">
                {!readOnly && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddConversation}
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Another Conversation</span>
                  </Button>
                )}

                {!readOnly && items.some((i) => i.sourceType === 'chatgpt_share' && i.originalUrl.trim()) && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleExtractAllPending}
                  >
                    <Wand2 className="h-4 w-4" />
                    <span>Submit for Extraction</span>
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!readOnly && validItems.length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    loading={submitting}
                    onClick={handleSaveDraft}
                  >
                    Save Draft
                  </Button>
                )}
                <Button
                  type="button"
                  disabled={validItems.length === 0}
                  onClick={() => setStep('preview')}
                >
                  <Eye className="h-4 w-4" />
                  <span>Preview &amp; Finalize ({validItems.length})</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </TeamLayout>
  );
}
