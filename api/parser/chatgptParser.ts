import * as cheerio from 'cheerio';
import { sanitizeExtractedText } from '../_lib/security.js';
import type { ExtractedMessage, ExtractedRole, ExtractionResult } from './types.js';

interface RawConversationNode {
  id?: string;
  parent?: string | null;
  children?: string[];
  message?: {
    id?: string;
    author?: { role?: string; name?: string };
    content?: {
      content_type?: string;
      parts?: unknown[];
      text?: string;
      language?: string;
    };
    create_time?: number | string | null;
    metadata?: {
      model_slug?: string;
      is_visually_hidden_from_conversation?: boolean;
    };
  } | null;
}

interface ExtractedRawData {
  title?: string;
  linearConversation?: RawConversationNode[];
  mapping?: Record<string, RawConversationNode>;
  currentNode?: string;
  strategy: string;
}

/**
 * Decodes React Router / Remix turbo-stream flat pool serialization safely.
 */
function decodeTurboStreamPool(pool: unknown[]): unknown {
  if (!Array.isArray(pool) || pool.length === 0) return null;

  const cache = new Map<number, unknown>();
  const active = new Set<number>();

  const resolve = (val: unknown, depth = 0): unknown => {
    if (depth > 80) return undefined;
    if (typeof val === 'number') {
      if (val < 0) return undefined;
      if (val >= pool.length || !Number.isInteger(val)) return val;
      if (cache.has(val)) return cache.get(val);
      if (active.has(val)) return undefined;

      active.add(val);
      const raw = pool[val];
      let decoded: unknown;

      if (raw === null || typeof raw !== 'object') {
        decoded = raw;
      } else if (Array.isArray(raw)) {
        // Check special tagged tuples in turbo-stream (e.g. ["D", timestamp], ["M", ...])
        if (raw[0] === 'D' && raw.length === 2 && typeof raw[1] === 'number') {
          decoded = new Date(raw[1]).toISOString();
        } else if (raw[0] === 'M') {
          const obj: Record<string, unknown> = {};
          for (let i = 1; i + 1 < raw.length; i += 2) {
            const k = resolve(raw[i], depth + 1);
            const v = resolve(raw[i + 1], depth + 1);
            if (typeof k === 'string') obj[k] = v;
          }
          decoded = obj;
        } else if (raw[0] === 'S') {
          decoded = raw.slice(1).map((item) => resolve(item, depth + 1));
        } else {
          decoded = raw.map((item) =>
            typeof item === 'number' ? resolve(item, depth + 1) : resolveRaw(item, depth + 1)
          );
        }
      } else {
        decoded = resolveObject(raw as Record<string, unknown>, depth + 1);
      }

      active.delete(val);
      cache.set(val, decoded);
      return decoded;
    }
    return resolveRaw(val, depth);
  };

  const resolveRaw = (val: unknown, depth: number): unknown => {
    if (depth > 80 || val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) {
      return val.map((item) => resolve(item, depth + 1));
    }
    return resolveObject(val as Record<string, unknown>, depth + 1);
  };

  const resolveObject = (obj: Record<string, unknown>, depth: number): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      let keyName = k;
      if (/^_\d+$/.test(k)) {
        const keyIdx = Number(k.slice(1));
        const resolvedKey = pool[keyIdx];
        if (typeof resolvedKey === 'string') {
          keyName = resolvedKey;
        }
      }
      out[keyName] = resolve(v, depth + 1);
    }
    return out;
  };

  return resolve(0, 0);
}

/**
 * Recursively searches an arbitrary decoded JSON tree for conversation structures.
 */
function findConversationPayload(
  root: unknown,
  strategy: string,
  depth = 0
): ExtractedRawData | null {
  if (!root || typeof root !== 'object' || depth > 25) return null;

  if (Array.isArray(root)) {
    for (const item of root) {
      const found = findConversationPayload(item, strategy, depth + 1);
      if (found) return found;
    }
    return null;
  }

  const record = root as Record<string, unknown>;

  // Check if this object directly has linear_conversation or mapping
  if (Array.isArray(record.linear_conversation) && record.linear_conversation.length > 0) {
    return {
      title: typeof record.title === 'string' ? record.title : undefined,
      linearConversation: record.linear_conversation as RawConversationNode[],
      strategy,
    };
  }

  if (
    record.mapping &&
    typeof record.mapping === 'object' &&
    !Array.isArray(record.mapping) &&
    Object.keys(record.mapping as object).length > 0
  ) {
    const mappingValues = Object.values(record.mapping as Record<string, unknown>);
    const looksLikeMapping = mappingValues.some(
      (v) => v && typeof v === 'object' && ('message' in v || 'children' in v || 'parent' in v)
    );
    if (looksLikeMapping) {
      return {
        title: typeof record.title === 'string' ? record.title : undefined,
        mapping: record.mapping as Record<string, RawConversationNode>,
        currentNode: typeof record.current_node === 'string' ? record.current_node : undefined,
        strategy,
      };
    }
  }

  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') {
      const found = findConversationPayload(value, strategy, depth + 1);
      if (found) return found;
    }
  }

  return null;
}

const IGNORED_IMAGE_PATTERNS = [
  'share-og.png',
  'favicon',
  'apple-touch-icon',
  '/assets/',
  'icon-',
];

function isLikelyImageUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (IGNORED_IMAGE_PATTERNS.some((p) => lower.includes(p))) return false;
  if (
    lower.includes('oaiusercontent.com') ||
    lower.includes('oaidalleapiprod') ||
    lower.includes('/backend-api/estuary/content') ||
    lower.includes('dalle') ||
    /\.(png|jpe?g|webp|gif)(\?|$)/i.test(lower)
  ) {
    return true;
  }
  return false;
}

function resolveImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/backend-api/estuary/content')) {
    return `https://chatgpt.com${trimmed}`;
  }
  const pointerMatch = trimmed.match(/^(?:sediment|file-service):\/\/(file[_-][a-zA-Z0-9_-]+)/i);
  if (pointerMatch) {
    return `https://chatgpt.com/backend-api/estuary/content?id=${encodeURIComponent(pointerMatch[1])}`;
  }
  return null;
}

function formatImageMarkdown(url: string, alt?: string): string {
  const safeAlt = (alt || 'Generated Image')
    .replace(/[\[\]\r\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return `![${safeAlt || 'Generated Image'}](${url})`;
}

/**
 * Recursively collects unique image attachments/URLs from an Octane row or message object.
 */
function collectImagesFromStructure(
  root: unknown,
  found: Map<string, string>,
  depth = 0
): void {
  if (!root || typeof root !== 'object' || depth > 12) return;

  if (Array.isArray(root)) {
    for (const item of root) {
      collectImagesFromStructure(item, found, depth + 1);
    }
    return;
  }

  const obj = root as Record<string, unknown>;
  const altHint =
    typeof obj.alt === 'string'
      ? obj.alt
      : typeof obj.prompt === 'string'
      ? obj.prompt
      : typeof obj.name === 'string'
      ? obj.name
      : typeof obj.title === 'string'
      ? obj.title
      : undefined;

  const candidateKeys = [
    'image_url',
    'imageUrl',
    'download_url',
    'downloadUrl',
    'thumbnail_url',
    'thumbnailUrl',
    'preview_url',
    'previewUrl',
    'asset_pointer',
    'assetPointer',
    'url',
    'src',
  ];

  for (const key of candidateKeys) {
    const val = obj[key];
    if (typeof val === 'string') {
      const resolved = resolveImageUrl(val);
      if (resolved && (key !== 'url' && key !== 'src' ? true : isLikelyImageUrl(resolved))) {
        if (!found.has(resolved)) {
          found.set(resolved, altHint || 'Generated Image');
        }
      }
    } else if (val && typeof val === 'object') {
      const nestedUrl = (val as Record<string, unknown>).url;
      const resolved = resolveImageUrl(nestedUrl);
      if (resolved && !found.has(resolved)) {
        found.set(resolved, altHint || 'Generated Image');
      }
    }
  }

  const skipKeys = new Set([
    'approvedUrls',
    'canonicalApprovedUrls',
    'deniedUrls',
    'references',
    'actions',
    'templates',
    'code',
  ]);

  for (const [k, v] of Object.entries(obj)) {
    if (skipKeys.has(k)) continue;
    if (v && typeof v === 'object') {
      collectImagesFromStructure(v, found, depth + 1);
    } else if (typeof v === 'string' && v.includes('https://') && isLikelyImageUrl(v)) {
      const urlMatches = v.match(/https:\/\/[^\s"'<>)]+/g) || [];
      for (const m of urlMatches) {
        if (isLikelyImageUrl(m) && !found.has(m)) {
          found.set(m, altHint || 'Generated Image');
        }
      }
    }
  }
}

/**
 * Extracts text content from a ChatGPT message content object.
 */
function extractContentText(content: NonNullable<RawConversationNode['message']>['content']): string {
  if (!content) return '';

  if (content.content_type === 'code' && typeof content.text === 'string') {
    const lang = content.language ? content.language : '';
    return `\`\`\`${lang}\n${content.text}\n\`\`\``;
  }

  if (typeof content.text === 'string' && content.text.trim()) {
    return sanitizeExtractedText(content.text);
  }

  if (Array.isArray(content.parts)) {
    const chunks: string[] = [];
    for (const part of content.parts) {
      if (typeof part === 'string') {
        chunks.push(part);
      } else if (part && typeof part === 'object') {
        const p = part as Record<string, unknown>;
        if (typeof p.text === 'string') {
          chunks.push(p.text);
        } else if (p.content_type === 'image_asset_pointer') {
          const meta = (p.metadata && typeof p.metadata === 'object'
            ? p.metadata
            : {}) as Record<string, unknown>;
          const dalle = (meta.dalle && typeof meta.dalle === 'object'
            ? meta.dalle
            : {}) as Record<string, unknown>;
          const rawUrl =
            p.url ||
            (p.image_url as Record<string, unknown> | undefined)?.url ||
            dalle.url ||
            p.asset_pointer;
          const resolved = resolveImageUrl(rawUrl);
          const alt =
            typeof dalle.prompt === 'string'
              ? dalle.prompt
              : typeof p.alt === 'string'
              ? p.alt
              : 'Generated Image';
          if (resolved) {
            chunks.push(formatImageMarkdown(resolved, alt));
          } else {
            chunks.push('[Image Attachment]');
          }
        } else if (p.content_type === 'audio_transcription' && typeof p.text === 'string') {
          chunks.push(p.text);
        }
      }
    }
    return sanitizeExtractedText(chunks.join('\n'));
  }

  return '';
}

/**
 * Reconstructs an ordered linear sequence of user & assistant messages from raw nodes.
 */
function normalizeNodesToMessages(data: ExtractedRawData): {
  messages: ExtractedMessage[];
  warnings: string[];
} {
  let orderedNodes: RawConversationNode[] = [];

  if (data.linearConversation && data.linearConversation.length > 0) {
    orderedNodes = data.linearConversation;
  } else if (data.mapping) {
    const mapping = data.mapping;
    let leafId: string | undefined = data.currentNode;

    if (!leafId || !mapping[leafId]) {
      // Find leaf node (prefer the deepest leaf with a message)
      const candidates = Object.entries(mapping)
        .filter(([, node]) => !node.children || node.children.length === 0)
        .map(([id]) => id);
      leafId = candidates[candidates.length - 1] || Object.keys(mapping).pop();
    }

    const walked: RawConversationNode[] = [];
    const seen = new Set<string>();
    let cur: string | null | undefined = leafId;

    while (cur && mapping[cur] && !seen.has(cur)) {
      seen.add(cur);
      walked.push(mapping[cur]);
      cur = mapping[cur].parent;
    }

    walked.reverse();
    orderedNodes = walked;
  }

  const messages: ExtractedMessage[] = [];
  const warnings: string[] = [];
  let lastUserSequence: number | null = null;
  let seq = 1;

  for (const node of orderedNodes) {
    const msg = node?.message;
    if (!msg) continue;
    if (msg.metadata?.is_visually_hidden_from_conversation) continue;

    const rawRole = msg.author?.role;
    if (rawRole !== 'user' && rawRole !== 'assistant') continue;

    const contentType = msg.content?.content_type;
    if (contentType === 'thoughts' || contentType === 'reasoning_recap') continue;

    const text = extractContentText(msg.content);
    if (!text) continue;

    const role: ExtractedRole = rawRole;
    let createdAt: string | null = null;
    if (typeof msg.create_time === 'number' && msg.create_time > 0) {
      createdAt = new Date(msg.create_time * 1000).toISOString();
    } else if (typeof msg.create_time === 'string') {
      createdAt = msg.create_time;
    }

    if (role === 'user') {
      lastUserSequence = seq;
      messages.push({
        sequenceNumber: seq,
        role,
        content: text,
        createdAt,
        modelSlug: msg.metadata?.model_slug || null,
        associatedPromptSequence: null,
      });
    } else {
      if (lastUserSequence === null) {
        warnings.push(`Assistant message #${seq} has no preceding user prompt.`);
      }
      messages.push({
        sequenceNumber: seq,
        role,
        content: text,
        createdAt,
        modelSlug: msg.metadata?.model_slug || null,
        associatedPromptSequence: lastUserSequence,
      });
    }

    seq += 1;
  }

  // Check for trailing or consecutive unmatched prompts
  for (let i = 0; i < messages.length; i++) {
    const current = messages[i];
    if (current.role === 'user') {
      const next = messages[i + 1];
      if (!next || next.role !== 'assistant') {
        warnings.push(
          `Prompt #${current.sequenceNumber} does not have a paired AI output immediately following it.`
        );
      }
    }
  }

  return { messages, warnings };
}

/**
 * Unescapes JS string literal contents extracted from streamController.enqueue("...").
 */
function unescapeJsStringLiteral(inner: string): string | null {
  try {
    return JSON.parse(`"${inner}"`);
  } catch {
    return null;
  }
}

function cleanOctaneMarkdown(raw: string): string {
  const decodeEntities = (s: string) =>
    s
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");

  const fenceRegex = /(```[\s\S]*?```)/g;
  const parts = raw.split(fenceRegex);
  const cleaned = parts
    .map((part) => {
      if (part.startsWith('```') && part.endsWith('```')) {
        return decodeEntities(part);
      }
      return decodeEntities(part).replace(/\\([.!:\-_()[\]#>+*`~|&])/g, '$1');
    })
    .join('');

  return sanitizeExtractedText(cleaned);
}

/**
 * Strategy 0: Parse OpenAI Octane SSR JSON payload ({"label":"Conversation","rows":[...]}).
 */
function tryParseOctaneConversation(
  $: cheerio.CheerioAPI,
  canonicalUrl = ''
): {
  title?: string;
  messages: ExtractedMessage[];
  warnings: string[];
} | null {
  const scripts = $('script')
    .map((_, el) => $(el).html() || '')
    .get();

  // Optional enrichment map from serializedConversationState by message id
  const stateById = new Map<string, Record<string, unknown>>();
  for (const script of scripts) {
    if (!script.includes('serializedConversationState')) continue;
    try {
      const parsed = JSON.parse(script) as Record<string, unknown>;
      if (typeof parsed.serializedConversationState === 'string') {
        const state = JSON.parse(parsed.serializedConversationState) as Record<string, unknown>;
        if (Array.isArray(state.messages)) {
          for (const msg of state.messages) {
            if (msg && typeof msg === 'object' && typeof (msg as Record<string, unknown>).id === 'string') {
              stateById.set(String((msg as Record<string, unknown>).id), msg as Record<string, unknown>);
            }
          }
        }
      }
    } catch {
      // Ignore malformed enrichment payload
    }
  }

  for (const script of scripts) {
    if (!script.includes('"rows"') || !script.includes('"frame"')) continue;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(script);
    } catch {
      continue;
    }

    if (!Array.isArray(parsed.rows) || parsed.rows.length === 0) continue;

    const messages: ExtractedMessage[] = [];
    const warnings: string[] = [];
    let seq = 1;
    let lastUserSequence: number | null = null;

    for (const rawRow of parsed.rows) {
      if (!rawRow || typeof rawRow !== 'object') continue;
      const row = rawRow as Record<string, unknown>;
      const frame = (row.frame && typeof row.frame === 'object'
        ? row.frame
        : {}) as Record<string, unknown>;
      const source = (row.source && typeof row.source === 'object'
        ? row.source
        : {}) as Record<string, unknown>;
      const dil = (source.dil && typeof source.dil === 'object'
        ? source.dil
        : {}) as Record<string, unknown>;

      const roleAttr = String(frame.role || '').toLowerCase();
      if (roleAttr !== 'user' && roleAttr !== 'assistant') continue;

      let text = '';
      if (typeof source.markdown === 'string' && source.markdown.trim()) {
        text = cleanOctaneMarkdown(source.markdown);
      } else if (typeof dil.fallbackMarkdown === 'string' && dil.fallbackMarkdown.trim()) {
        text = cleanOctaneMarkdown(dil.fallbackMarkdown);
      } else if (typeof frame.text === 'string' && frame.text.trim()) {
        text = sanitizeExtractedText(frame.text);
      } else if (typeof frame.markdownHtml === 'string' && frame.markdownHtml.trim()) {
        text = sanitizeExtractedText(cheerio.load(frame.markdownHtml).text());
      } else if (dil.constants && typeof dil.constants === 'object') {
        const vals = Object.values(dil.constants as Record<string, unknown>)
          .filter((v): v is string => typeof v === 'string')
          .join(' ');
        text = sanitizeExtractedText(vals);
      }

      // Collect any generated or attached images for this turn
      const foundImages = new Map<string, string>();
      const pendingImagePlaceholders: string[] = [];

      if (Array.isArray(frame.publicGeneratedImages)) {
        for (const rawGen of frame.publicGeneratedImages) {
          if (!rawGen || typeof rawGen !== 'object') continue;
          const gen = rawGen as Record<string, unknown>;
          const directUrl = resolveImageUrl(
            gen.url || gen.src || gen.imageUrl || gen.image_url
          );
          const title = typeof gen.title === 'string' && gen.title.trim()
            ? gen.title.trim()
            : 'ChatGPT Generated Image';
          if (directUrl) {
            foundImages.set(directUrl, title);
          } else {
            const fileObj = (gen.file && typeof gen.file === 'object'
              ? gen.file
              : {}) as Record<string, unknown>;
            const fileId = typeof fileObj.fileId === 'string' ? fileObj.fileId : '';
            const shareId = typeof fileObj.publicShareId === 'string' ? fileObj.publicShareId : '';
            const width = typeof gen.width === 'number' ? gen.width : '';
            const height = typeof gen.height === 'number' ? gen.height : '';
            const shareUrl =
              canonicalUrl || (shareId ? `https://chatgpt.com/share/${shareId}` : '');
            const safeTitle = title.replace(/[|\[\]\r\n]/g, ' ').trim();
            pendingImagePlaceholders.push(
              `[[CHATGPT_IMAGE|fileId=${fileId}|width=${width}|height=${height}|shareUrl=${shareUrl}|title=${safeTitle}]]`
            );
          }
        }
      }

      collectImagesFromStructure(frame, foundImages);
      collectImagesFromStructure(source, foundImages);
      const rowId = typeof row.key === 'string' ? row.key : typeof frame.id === 'string' ? frame.id : '';
      if (rowId && stateById.has(rowId)) {
        collectImagesFromStructure(stateById.get(rowId), foundImages);
      }
      if (typeof frame.markdownHtml === 'string' && frame.markdownHtml.includes('<img')) {
        const $frag = cheerio.load(frame.markdownHtml);
        $frag('img').each((_, img) => {
          const resolved = resolveImageUrl($frag(img).attr('src'));
          if (resolved && !foundImages.has(resolved)) {
            foundImages.set(resolved, $frag(img).attr('alt') || 'Generated Image');
          }
        });
      }

      if (foundImages.size > 0) {
        const imageMdLines: string[] = [];
        for (const [imgUrl, alt] of foundImages.entries()) {
          if (!text.includes(imgUrl)) {
            imageMdLines.push(formatImageMarkdown(imgUrl, alt));
          }
        }
        if (imageMdLines.length > 0) {
          text = text ? `${text}\n\n${imageMdLines.join('\n\n')}` : imageMdLines.join('\n\n');
        }
      }

      if (pendingImagePlaceholders.length > 0) {
        const placeholderBlock = pendingImagePlaceholders.join('\n\n');
        text = text ? `${text}\n\n${placeholderBlock}` : placeholderBlock;
        warnings.push(
          'This conversation includes a ChatGPT-generated image whose direct CDN URL is protected behind ChatGPT client hydration. You can attach the image directly in Preview or view it via the original share link.'
        );
      }

      if (!text) continue;

      const role: ExtractedRole = roleAttr;
      if (role === 'user') {
        lastUserSequence = seq;
        messages.push({
          sequenceNumber: seq,
          role,
          content: text,
          associatedPromptSequence: null,
        });
      } else {
        if (lastUserSequence === null) {
          warnings.push(`Assistant message #${seq} has no preceding user prompt.`);
        }
        messages.push({
          sequenceNumber: seq,
          role,
          content: text,
          associatedPromptSequence: lastUserSequence,
        });
      }
      seq += 1;
    }

    if (messages.length > 0) {
      for (let i = 0; i < messages.length; i++) {
        const cur = messages[i];
        if (cur.role === 'user') {
          const next = messages[i + 1];
          if (!next || next.role !== 'assistant') {
            warnings.push(
              `Prompt #${cur.sequenceNumber} does not have a paired AI output immediately following it.`
            );
          }
        }
      }
      return { messages, warnings };
    }
  }

  return null;
}

/**
 * Strategy 1: Parse React Router / Remix streamController.enqueue(...) payloads.
 */
function tryParseTurboStream($: cheerio.CheerioAPI): ExtractedRawData | null {
  const scripts = $('script')
    .map((_, el) => $(el).html() || '')
    .get();

  const enqueuedPayloads: string[] = [];
  const enqueuePattern = /streamController\.enqueue\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g;

  for (const scriptContent of scripts) {
    if (!scriptContent.includes('streamController.enqueue')) continue;
    let match: RegExpExecArray | null;
    enqueuePattern.lastIndex = 0;
    while ((match = enqueuePattern.exec(scriptContent)) !== null) {
      const unescaped = unescapeJsStringLiteral(match[1]);
      if (unescaped) enqueuedPayloads.push(unescaped);
    }
  }

  if (enqueuedPayloads.length === 0) return null;

  const combined = enqueuedPayloads.join('');
  const lines = combined.split('\n').filter((l) => l.trim().startsWith('['));

  for (const line of lines) {
    try {
      const parsed = JSON.parse(line);
      if (Array.isArray(parsed)) {
        const decoded = decodeTurboStreamPool(parsed);
        const found = findConversationPayload(decoded, 'react-router-turbo-stream');
        if (found) return found;
      }
    } catch {
      // Ignore malformed chunk lines
    }
  }

  // Also try parsing each enqueued payload directly as JSON
  for (const chunk of enqueuedPayloads) {
    try {
      const parsed = JSON.parse(chunk);
      const decoded = Array.isArray(parsed) ? decodeTurboStreamPool(parsed) : parsed;
      const found = findConversationPayload(decoded, 'react-router-turbo-stream-direct');
      if (found) return found;
    } catch {
      // Ignore
    }
  }

  return null;
}

/**
 * Strategy 2: Parse __NEXT_DATA__ script tag.
 */
function tryParseNextData($: cheerio.CheerioAPI): ExtractedRawData | null {
  const nextDataText = $('#__NEXT_DATA__').html();
  if (!nextDataText) return null;

  try {
    const json = JSON.parse(nextDataText);
    return findConversationPayload(json, 'next-data');
  } catch {
    return null;
  }
}

/**
 * Strategy 3: Scan inline scripts for embedded JSON containing linear_conversation or mapping.
 */
function tryParseEmbeddedJsonScripts($: cheerio.CheerioAPI): ExtractedRawData | null {
  const scripts = $('script')
    .map((_, el) => $(el).html() || '')
    .get();

  for (const script of scripts) {
    if (!script.includes('linear_conversation') && !script.includes('"mapping"')) {
      continue;
    }

    // Attempt direct JSON parse if script type is application/json
    try {
      const parsed = JSON.parse(script);
      const found = findConversationPayload(parsed, 'embedded-json-script');
      if (found) return found;
    } catch {
      // Not pure JSON; scan for JSON object boundaries
    }

    const startIdx = script.indexOf('{"');
    if (startIdx >= 0) {
      const lastBrace = script.lastIndexOf('}');
      if (lastBrace > startIdx) {
        try {
          const candidate = JSON.parse(script.slice(startIdx, lastBrace + 1));
          const found = findConversationPayload(candidate, 'embedded-json-slice');
          if (found) return found;
        } catch {
          // Ignore
        }
      }
    }
  }

  return null;
}

/**
 * Strategy 4: Safe HTML DOM fallback using semantic ChatGPT turn attributes.
 */
function tryParseDomFallback($: cheerio.CheerioAPI): {
  title?: string;
  messages: ExtractedMessage[];
  warnings: string[];
} | null {
  const authorNodes = $('[data-message-author-role]');
  if (authorNodes.length === 0) return null;

  const messages: ExtractedMessage[] = [];
  const warnings: string[] = [];
  let seq = 1;
  let lastUserSequence: number | null = null;

  authorNodes.each((_, el) => {
    const roleAttr = ($(el).attr('data-message-author-role') || '').toLowerCase();
    if (roleAttr !== 'user' && roleAttr !== 'assistant') return;

    // Convert <pre><code> blocks into fenced code blocks before extracting text
    const clone = $(el).clone();
    clone.find('pre').each((__, pre) => {
      const codeEl = $(pre).find('code').first();
      const langClass = (codeEl.attr('class') || '').match(/language-([a-zA-Z0-9_-]+)/);
      const lang = langClass ? langClass[1] : '';
      const codeText = (codeEl.length ? codeEl.text() : $(pre).text()).trim();
      $(pre).replaceWith(`\n\`\`\`${lang}\n${codeText}\n\`\`\`\n`);
    });

    // Convert <img> tags into safe Markdown image syntax before extracting text
    clone.find('img').each((__, img) => {
      const resolved = resolveImageUrl($(img).attr('src'));
      if (resolved) {
        const alt = $(img).attr('alt') || 'Generated Image';
        $(img).replaceWith(`\n${formatImageMarkdown(resolved, alt)}\n`);
      }
    });

    const text = sanitizeExtractedText(clone.text());
    if (!text) return;

    const role: ExtractedRole = roleAttr;
    if (role === 'user') {
      lastUserSequence = seq;
      messages.push({
        sequenceNumber: seq,
        role,
        content: text,
        associatedPromptSequence: null,
      });
    } else {
      if (lastUserSequence === null) {
        warnings.push(`Assistant message #${seq} has no preceding user prompt.`);
      }
      messages.push({
        sequenceNumber: seq,
        role,
        content: text,
        associatedPromptSequence: lastUserSequence,
      });
    }

    seq += 1;
  });

  if (messages.length === 0) return null;

  const title = $('title').text().replace(/\s*\|\s*ChatGPT\s*$/i, '').trim() || undefined;
  return { title, messages, warnings };
}

/**
 * Detects Cloudflare / anti-bot gates, login walls, or missing-conversation pages.
 */
function detectPageBlockers(html: string, statusCode: number): ExtractionResult | null {
  const lower = html.toLowerCase();

  if (statusCode === 204 || !html.trim()) {
    return {
      ok: false,
      canonicalUrl: '',
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'BOT_CHALLENGE',
      errorMessage:
        `ChatGPT returned an empty response (HTTP ${statusCode}). OpenAI's edge protection blocks automated server-side extraction on this link — please open your shared link in your browser, copy the conversation, and use "Paste Conversation Manually" below.`,
    };
  }

  if (statusCode === 404 || lower.includes("can't find shared conversation") || lower.includes('shared conversation not found')) {
    return {
      ok: false,
      canonicalUrl: '',
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'NOT_FOUND',
      errorMessage:
        'Conversation unavailable (404). Verify the shared link was created and has not been deleted in ChatGPT.',
    };
  }

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes('just a moment...') ||
    lower.includes('cf-browser-verification') ||
    lower.includes('challenge-platform') ||
    lower.includes('enable javascript and cookies to continue')
  ) {
    const isBot =
      lower.includes('just a moment') ||
      lower.includes('challenge-platform') ||
      lower.includes('cf-browser-verification') ||
      lower.includes('enable javascript and cookies');

    return {
      ok: false,
      canonicalUrl: '',
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: isBot ? 'BOT_CHALLENGE' : 'RESTRICTED_OR_PRIVATE',
      errorMessage: isBot
        ? 'ChatGPT edge protection (anti-bot / Cloudflare challenge) blocked automated server extraction for this request. Please use the "Paste Conversation Manually" tab below to submit your transcript.'
        : 'Private or restricted conversation. Ensure the link is publicly shared, or paste the conversation manually.',
    };
  }

  return null;
}

/**
 * Main parser entry point: takes raw HTML fetched from a ChatGPT share page and extracts messages.
 */
export function parseChatGptShareHtml(
  html: string,
  canonicalUrl: string,
  statusCode = 200
): ExtractionResult {
  const blocker = detectPageBlockers(html, statusCode);
  if (blocker) {
    return { ...blocker, canonicalUrl };
  }

  const $ = cheerio.load(html);
  const pageTitle = $('title')
    .text()
    .replace(/\s*[-|]\s*ChatGPT\s*$/i, '')
    .trim();

  // Strategy 0: OpenAI Octane SSR rows payload
  const octane = tryParseOctaneConversation($, canonicalUrl);
  if (octane && octane.messages.length > 0) {
    const promptCount = octane.messages.filter((m) => m.role === 'user').length;
    const outputCount = octane.messages.filter((m) => m.role === 'assistant').length;
    return {
      ok: true,
      canonicalUrl,
      conversationTitle: pageTitle || 'ChatGPT Conversation',
      messages: octane.messages,
      promptCount,
      outputCount,
      warnings: octane.warnings,
      parserStrategy: 'octane-ssr',
    };
  }

  const rawData =
    tryParseTurboStream($) ||
    tryParseNextData($) ||
    tryParseEmbeddedJsonScripts($);

  if (rawData) {
    const { messages, warnings } = normalizeNodesToMessages(rawData);
    if (messages.length === 0) {
      return {
        ok: false,
        canonicalUrl,
        conversationTitle: rawData.title || pageTitle || 'Untitled Conversation',
        messages: [],
        promptCount: 0,
        outputCount: 0,
        warnings,
        parserStrategy: rawData.strategy,
        errorCode: 'NO_MESSAGES_DETECTED',
        errorMessage:
          'No user prompts or assistant outputs were detected in this shared link. Please paste the conversation manually.',
      };
    }

    const promptCount = messages.filter((m) => m.role === 'user').length;
    const outputCount = messages.filter((m) => m.role === 'assistant').length;

    return {
      ok: true,
      canonicalUrl,
      conversationTitle: rawData.title || pageTitle || 'ChatGPT Conversation',
      messages,
      promptCount,
      outputCount,
      warnings,
      parserStrategy: rawData.strategy,
    };
  }

  // Fallback to semantic DOM parsing
  const domFallback = tryParseDomFallback($);
  if (domFallback && domFallback.messages.length > 0) {
    const promptCount = domFallback.messages.filter((m) => m.role === 'user').length;
    const outputCount = domFallback.messages.filter((m) => m.role === 'assistant').length;
    return {
      ok: true,
      canonicalUrl,
      conversationTitle: domFallback.title || pageTitle || 'ChatGPT Conversation',
      messages: domFallback.messages,
      promptCount,
      outputCount,
      warnings: domFallback.warnings,
      parserStrategy: 'dom-fallback',
    };
  }

  // Detect ChatGPT minimal OpenGraph metadata-only shell (served to non-browser HTTP clients)
  const isChatGptShell =
    $('meta[property="og:site_name"]').attr('content')?.toLowerCase() === 'chatgpt' &&
    $('script').length === 0 &&
    $('[data-message-author-role]').length === 0;

  if (isChatGptShell) {
    return {
      ok: false,
      canonicalUrl,
      conversationTitle: pageTitle || '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'RESTRICTED_OR_PRIVATE',
      errorMessage:
        'ChatGPT served a metadata-only preview shell without conversation messages to the server request. OpenAI restricts automated server-side extraction on this link — please open your shared link in a browser, copy the conversation, and use "Paste Conversation Manually" below.',
    };
  }

  return {
    ok: false,
    canonicalUrl,
    conversationTitle: pageTitle || '',
    messages: [],
    promptCount: 0,
    outputCount: 0,
    warnings: [],
    errorCode: 'UNSUPPORTED_STRUCTURE',
    errorMessage:
      'Unsupported page structure or client-rendered share page: no conversation transcript could be extracted automatically. Please use "Paste Conversation Manually" below.',
  };
}
