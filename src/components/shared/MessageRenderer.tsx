import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react';

interface BlockSegment {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

function splitCodeBlocks(raw: string): BlockSegment[] {
  const segments: BlockSegment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: raw.slice(lastIndex, match.index),
      });
    }
    segments.push({
      type: 'code',
      language: match[1] || 'text',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < raw.length) {
    segments.push({
      type: 'text',
      content: raw.slice(lastIndex),
    });
  }

  return segments;
}

/**
 * Renders inline backticks (`code`) and bold (**text**) safely as pure React nodes.
 * Never interprets or executes raw HTML or scripts.
 */
function renderInlineSafe(line: string, highlightQuery?: string): React.ReactNode {
  const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[12px] text-cyan-300 border border-slate-700/70"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {highlightText(part.slice(2, -2), highlightQuery)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{highlightText(part, highlightQuery)}</React.Fragment>;
  });
}

function highlightText(text: string, query?: string): React.ReactNode {
  const q = (query || '').trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const pieces = text.split(regex);
  return pieces.map((piece, i) =>
    regex.test(piece) ? (
      <mark key={i} className="rounded bg-amber-400/30 px-0.5 text-amber-200">
        {piece}
      </mark>
    ) : (
      <React.Fragment key={i}>{piece}</React.Fragment>
    )
  );
}

function CodeBlock({ language, content }: { language: string; content: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-slate-700/80 bg-[#050811]">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-3.5 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300 transition-colors"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-slate-200">
        <code>{content}</code>
      </pre>
    </div>
  );
}

interface MessageRendererProps {
  content: string;
  collapsible?: boolean;
  collapseThreshold?: number;
  highlightQuery?: string;
}

export function MessageRenderer({
  content,
  collapsible = true,
  collapseThreshold = 900,
  highlightQuery,
}: MessageRendererProps) {
  const isLong = collapsible && content.length > collapseThreshold;
  const [expanded, setExpanded] = useState(!isLong);

  const displayContent =
    isLong && !expanded ? `${content.slice(0, collapseThreshold)}…` : content;

  const segments = splitCodeBlocks(displayContent);

  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-200 break-words">
      {segments.map((seg, idx) =>
        seg.type === 'code' ? (
          <CodeBlock key={idx} language={seg.language || 'text'} content={seg.content} />
        ) : (
          <div key={idx} className="space-y-1.5 whitespace-pre-wrap">
            {seg.content.split('\n').map((line, lineIdx) => {
              if (line.startsWith('### ')) {
                return (
                  <h4 key={lineIdx} className="font-display text-sm font-semibold text-white pt-1">
                    {renderInlineSafe(line.slice(4), highlightQuery)}
                  </h4>
                );
              }
              if (line.startsWith('## ')) {
                return (
                  <h3 key={lineIdx} className="font-display text-base font-semibold text-white pt-1">
                    {renderInlineSafe(line.slice(3), highlightQuery)}
                  </h3>
                );
              }
              return <div key={lineIdx}>{renderInlineSafe(line, highlightQuery)}</div>;
            })}
          </div>
        )
      )}

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 transition-colors"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" /> Collapse full message
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" /> Expand full message ({content.length.toLocaleString()} chars)
            </>
          )}
        </button>
      )}
    </div>
  );
}
