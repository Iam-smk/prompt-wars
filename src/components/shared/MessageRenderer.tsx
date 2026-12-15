import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  ImageOff,
  Maximize2,
  Upload,
  X,
} from 'lucide-react';

interface BlockSegment {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

const IMAGE_MARKDOWN_REGEX =
  /!\[([^\]]*)\]\(((?:https:\/\/|data:image\/(?:png|jpeg|jpg|webp|gif);base64,)[^)\s]+)\)/g;
const CHATGPT_IMAGE_TOKEN_REGEX = /\[\[CHATGPT_IMAGE\|([^\]]+)\]\]/g;
const LINK_OR_INLINE_REGEX = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\))/g;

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

interface PendingImageMeta {
  fileId?: string;
  width?: string;
  height?: string;
  shareUrl?: string;
  title?: string;
}

function parsePendingImageMeta(rawParams: string): PendingImageMeta {
  const meta: PendingImageMeta = {};
  for (const part of rawParams.split('|')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === 'fileId') meta.fileId = v;
    else if (k === 'width') meta.width = v;
    else if (k === 'height') meta.height = v;
    else if (k === 'shareUrl') meta.shareUrl = v;
    else if (k === 'title') meta.title = v;
  }
  return meta;
}

function splitTextAndImages(
  text: string
): Array<{
  type: 'text' | 'image' | 'pending_image';
  content: string;
  alt?: string;
  url?: string;
  pendingMeta?: PendingImageMeta;
}> {
  const result: Array<{
    type: 'text' | 'image' | 'pending_image';
    content: string;
    alt?: string;
    url?: string;
    pendingMeta?: PendingImageMeta;
  }> = [];

  const combinedRegex = new RegExp(
    `${IMAGE_MARKDOWN_REGEX.source}|${CHATGPT_IMAGE_TOKEN_REGEX.source}`,
    'g'
  );
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = combinedRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      result.push({ type: 'text', content: text.slice(lastIndex, match.index) });
    }
    if (match[2]) {
      result.push({
        type: 'image',
        content: match[0],
        alt: match[1] || 'Generated Image',
        url: match[2],
      });
    } else if (match[3]) {
      result.push({
        type: 'pending_image',
        content: match[0],
        pendingMeta: parsePendingImageMeta(match[3]),
      });
    }
    lastIndex = combinedRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    result.push({ type: 'text', content: text.slice(lastIndex) });
  }

  return result;
}

/**
 * Renders inline backticks (`code`), bold (**text**), and HTTPS markdown links safely as pure React nodes.
 * Never interprets or executes raw HTML or scripts.
 */
function renderInlineSafe(line: string, highlightQuery?: string): React.ReactNode {
  const parts = line.split(LINK_OR_INLINE_REGEX);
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
    const linkMatch = part.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-cyan-300 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-200"
        >
          <span>{highlightText(linkMatch[1], highlightQuery)}</span>
          <ExternalLink className="h-3 w-3 inline" />
        </a>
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

function PendingChatGptImageCard({
  meta,
  onAttachFile,
}: {
  meta: PendingImageMeta;
  onAttachFile?: (file: File) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="my-2 rounded-xl border border-cyan-500/35 bg-gradient-to-br from-cyan-950/25 via-[#070D1B] to-violet-950/25 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
            <ImageIcon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">
              {meta.title || 'ChatGPT Generated Image'}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {meta.width && meta.height ? `${meta.width} × ${meta.height} px • ` : ''}
              {meta.fileId ? `Asset ${meta.fileId.slice(0, 16)}…` : 'Generated inside ChatGPT'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAttachFile && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onAttachFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/45 bg-violet-600/20 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-600/35 transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Attach Image Here</span>
              </button>
            </>
          )}

          {meta.shareUrl && meta.shareUrl.startsWith('https://') && (
            <a
              href={meta.shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors"
            >
              <span>View Image on ChatGPT</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        ChatGPT protects generated image files behind a dynamic client session token so they are not exposed as static URLs in shared HTML.
        {onAttachFile
          ? ' Click "Attach Image Here" to upload the saved image so judges see it directly inside this app.'
          : ' Judges can click "View Image on ChatGPT" to inspect the rendered image.'}
      </p>
    </div>
  );
}

function ImageBlock({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  if (failed) {
    return (
      <div className="my-2.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-[#050811] p-3.5 text-xs">
        <div className="flex items-center gap-2.5 text-slate-300 min-w-0">
          <ImageOff className="h-4 w-4 shrink-0 text-amber-400" />
          <div className="min-w-0">
            <p className="font-medium text-slate-200 truncate">{alt}</p>
            <p className="text-[11px] text-slate-400">
              Image preview blocked by source host or expired link.
            </p>
          </div>
        </div>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20"
        >
          <span>Open Image</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    );
  }

  return (
    <>
      <div className="my-2.5 overflow-hidden rounded-xl border border-slate-700/80 bg-[#050811]">
        <div className="relative group flex justify-center bg-black/40 p-2">
          <img
            src={url}
            alt={alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            onClick={() => setLightboxOpen(true)}
            className="max-h-[420px] w-auto max-w-full rounded-lg object-contain cursor-zoom-in"
          />
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="absolute right-3 top-3 rounded-lg border border-slate-700 bg-slate-900/85 p-1.5 text-slate-200 opacity-0 group-hover:opacity-100 transition-opacity"
            title="View full size"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 bg-slate-900/60 px-3.5 py-2 text-[11px] text-slate-400">
          <span className="truncate">{alt}</span>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 text-cyan-300 hover:text-cyan-200"
          >
            <span>Open Original</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute right-4 top-4 rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-200 hover:text-white"
            aria-label="Close image preview"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={url}
            alt={alt}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[92vw] rounded-xl border border-slate-700 object-contain shadow-2xl"
          />
        </div>
      )}
    </>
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
  onAttachImageFile?: (file: File) => void;
}

export function MessageRenderer({
  content,
  collapsible = true,
  collapseThreshold = 900,
  highlightQuery,
  onAttachImageFile,
}: MessageRendererProps) {
  const isLong = collapsible && content.length > collapseThreshold;
  const [expanded, setExpanded] = useState(!isLong);

  // Extract any images in the full message so images are never truncated away when collapsed
  const allImages: Array<{ alt: string; url: string }> = [];
  if (isLong && !expanded) {
    let m: RegExpExecArray | null;
    IMAGE_MARKDOWN_REGEX.lastIndex = 0;
    while ((m = IMAGE_MARKDOWN_REGEX.exec(content)) !== null) {
      allImages.push({ alt: m[1] || 'Generated Image', url: m[2] });
    }
  }

  let displayContent = content;
  if (isLong && !expanded) {
    let sliceEnd = collapseThreshold;
    // Avoid slicing inside an image markdown tag
    const openImg = content.lastIndexOf('![', sliceEnd);
    const closeImg = content.indexOf(')', openImg);
    if (openImg !== -1 && closeImg > sliceEnd) {
      sliceEnd = openImg;
    }
    displayContent = `${content.slice(0, sliceEnd)}…`;
  }

  const segments = splitCodeBlocks(displayContent);

  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-200 break-words">
      {segments.map((seg, idx) =>
        seg.type === 'code' ? (
          <CodeBlock key={idx} language={seg.language || 'text'} content={seg.content} />
        ) : (
          <div key={idx} className="space-y-2">
            {splitTextAndImages(seg.content).map((chunk, cIdx) =>
              chunk.type === 'image' && chunk.url ? (
                <ImageBlock key={cIdx} url={chunk.url} alt={chunk.alt || 'Generated Image'} />
              ) : chunk.type === 'pending_image' && chunk.pendingMeta ? (
                <PendingChatGptImageCard
                  key={cIdx}
                  meta={chunk.pendingMeta}
                  onAttachFile={onAttachImageFile}
                />
              ) : (
                <div key={cIdx} className="space-y-1.5 whitespace-pre-wrap">
                  {chunk.content.split('\n').map((line, lineIdx) => {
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
          </div>
        )
      )}

      {isLong && !expanded && allImages.length > 0 && (
        <div className="space-y-2">
          {allImages
            .filter((img) => !displayContent.includes(img.url))
            .map((img, i) => (
              <ImageBlock key={i} url={img.url} alt={img.alt} />
            ))}
        </div>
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
