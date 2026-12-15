import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bot,
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  User,
} from 'lucide-react';
import type { ExtractedMessage, ExtractedRole } from '../../../api/parser/types';
import { Badge } from '@/components/ui/Badge';
import { MessageRenderer } from './MessageRenderer';
import { formatDateTime } from '@/utils/formatters';

interface ConversationViewerProps {
  index: number;
  title: string;
  originalUrl?: string;
  sourceType?: 'chatgpt_share' | 'manual_paste';
  warnings?: string[];
  timestamp?: string | null;
  messages: ExtractedMessage[];
  searchQuery?: string;
  allowRoleEdit?: boolean;
  onToggleRole?: (sequenceNumber: number, nextRole: ExtractedRole) => void;
  onAttachImageFile?: (sequenceNumber: number, file: File) => void;
  layoutMode?: 'stacked' | 'side-by-side';
}

function CopyMessageButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-400 hover:border-slate-600 hover:text-slate-200 transition-colors"
      title="Copy message text"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-emerald-400" />
          <span className="text-emerald-400">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

export function ConversationViewer({
  index,
  title,
  originalUrl,
  sourceType = 'chatgpt_share',
  warnings = [],
  timestamp,
  messages,
  searchQuery = '',
  allowRoleEdit = false,
  onToggleRole,
  onAttachImageFile,
  layoutMode = 'stacked',
}: ConversationViewerProps) {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  let promptCounter = 0;
  let outputCounter = 0;

  const numberedMessages = messages.map((msg) => {
    if (msg.role === 'user') {
      promptCounter += 1;
      return { ...msg, roleNumber: promptCounter };
    }
    outputCounter += 1;
    return { ...msg, roleNumber: outputCounter };
  });

  const filteredMessages = searchQuery.trim()
    ? numberedMessages.filter((m) =>
        m.content.toLowerCase().includes(searchQuery.trim().toLowerCase())
      )
    : numberedMessages;

  // Build prompt-output pairs for side-by-side mode
  const pairs: Array<{
    prompt?: (typeof numberedMessages)[number];
    output?: (typeof numberedMessages)[number];
  }> = [];

  if (layoutMode === 'side-by-side') {
    let i = 0;
    while (i < filteredMessages.length) {
      const cur = filteredMessages[i];
      const next = filteredMessages[i + 1];
      if (cur.role === 'user' && next && next.role === 'assistant') {
        pairs.push({ prompt: cur, output: next });
        i += 2;
      } else if (cur.role === 'user') {
        pairs.push({ prompt: cur });
        i += 1;
      } else {
        pairs.push({ output: cur });
        i += 1;
      }
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-[#0A101F]/95 overflow-hidden shadow-lg">
      {/* Conversation Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-slate-900/50 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/15 font-mono text-xs font-bold text-violet-300">
            {pad2(index + 1)}
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-white truncate">
              Conversation {pad2(index + 1)} — {title || 'Untitled Conversation'}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <Badge variant={sourceType === 'manual_paste' ? 'warning' : 'cyan'}>
                {sourceType === 'manual_paste' ? 'Manual Transcript' : 'ChatGPT Share'}
              </Badge>
              <span>{promptCounter} prompts</span>
              <span>•</span>
              <span>{outputCounter} AI outputs</span>
              {timestamp && (
                <>
                  <span>•</span>
                  <span>{formatDateTime(timestamp)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {originalUrl && (
          <a
            href={originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors"
          >
            <span>Open Original Link</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {/* Extraction Warnings */}
      {warnings.length > 0 && (
        <div className="border-b border-amber-500/20 bg-amber-500/10 px-5 py-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-300">Extraction Notes</p>
              {warnings.map((w, idx) => (
                <p key={idx} className="text-amber-200/90">
                  {w}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Messages Body */}
      <div className="p-5 space-y-4">
        {filteredMessages.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-sm text-slate-400 gap-2">
            <MessageSquare className="h-4 w-4" />
            <span>
              {searchQuery.trim()
                ? 'No messages in this conversation match your search filter.'
                : 'No messages available.'}
            </span>
          </div>
        ) : layoutMode === 'side-by-side' ? (
          <div className="space-y-4">
            {pairs.map((pair, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 lg:grid-cols-2 gap-4 rounded-xl border border-slate-800/70 bg-[#070B16]/70 p-3.5"
              >
                <div>
                  {pair.prompt ? (
                    <MessageCard
                      msg={pair.prompt}
                      allowRoleEdit={allowRoleEdit}
                      onToggleRole={onToggleRole}
                      searchQuery={searchQuery}
                    />
                  ) : (
                    <div className="h-full rounded-xl border border-dashed border-amber-500/30 bg-amber-500/5 p-4 text-xs text-amber-300 flex items-center">
                      No preceding user prompt paired with this output.
                    </div>
                  )}
                </div>
                <div>
                  {pair.output ? (
                    <MessageCard
                      msg={pair.output}
                      allowRoleEdit={allowRoleEdit}
                      onToggleRole={onToggleRole}
                      onAttachImageFile={onAttachImageFile}
                      searchQuery={searchQuery}
                    />
                  ) : (
                    <div className="h-full rounded-xl border border-dashed border-amber-500/30 bg-amber-500/5 p-4 text-xs text-amber-300 flex items-center">
                      Unmatched prompt — no AI output detected immediately after this turn.
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredMessages.map((msg) => (
              <MessageCard
                key={msg.sequenceNumber}
                msg={msg}
                allowRoleEdit={allowRoleEdit}
                onToggleRole={onToggleRole}
                onAttachImageFile={onAttachImageFile}
                searchQuery={searchQuery}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MessageCard({
  msg,
  allowRoleEdit,
  onToggleRole,
  onAttachImageFile,
  searchQuery,
}: {
  msg: ExtractedMessage & { roleNumber: number };
  allowRoleEdit: boolean;
  onToggleRole?: (sequenceNumber: number, nextRole: ExtractedRole) => void;
  onAttachImageFile?: (sequenceNumber: number, file: File) => void;
  searchQuery: string;
}) {
  const isPrompt = msg.role === 'user';
  const label = isPrompt
    ? `Prompt ${String(msg.roleNumber).padStart(2, '0')}`
    : `AI Output ${String(msg.roleNumber).padStart(2, '0')}`;

  return (
    <div
      className={
        isPrompt
          ? 'rounded-xl border border-violet-500/35 bg-gradient-to-br from-violet-950/35 via-[#0E1529] to-[#0B1120] p-4'
          : 'rounded-xl border border-cyan-500/25 bg-gradient-to-br from-cyan-950/20 via-[#0B1222] to-[#080D1A] p-4'
      }
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-2.5">
        <div className="flex items-center gap-2">
          <span
            className={
              isPrompt
                ? 'inline-flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/20 text-violet-300 border border-violet-500/40'
                : 'inline-flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
            }
          >
            {isPrompt ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
          </span>
          <span
            className={`font-mono text-xs font-semibold uppercase tracking-wider ${
              isPrompt ? 'text-violet-300' : 'text-cyan-300'
            }`}
          >
            {label}
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            Turn #{msg.sequenceNumber}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {allowRoleEdit && onToggleRole && (
            <button
              type="button"
              onClick={() =>
                onToggleRole(msg.sequenceNumber, isPrompt ? 'assistant' : 'user')
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1 text-[11px] text-slate-300 hover:border-violet-500/50 hover:text-white transition-colors"
              title="Switch message role between Prompt and AI Output"
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>Switch to {isPrompt ? 'AI Output' : 'Prompt'}</span>
            </button>
          )}
          <CopyMessageButton text={msg.content} />
        </div>
      </div>

      <MessageRenderer
        content={msg.content}
        highlightQuery={searchQuery}
        onAttachImageFile={
          onAttachImageFile && !isPrompt
            ? (file) => onAttachImageFile(msg.sequenceNumber, file)
            : undefined
        }
      />
    </div>
  );
}
