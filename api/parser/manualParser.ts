import type { ExtractedMessage, ExtractedRole, ExtractionResult } from './types.js';

const ROLE_HEADER_REGEX =
  /^(?:#{1,4}\s*)?(?:\*\*|__)?\s*(you said|you|user|prompt|participant|chatgpt said|chatgpt|assistant|ai output|ai|model)\s*(?:\*\*|__)?\s*[:：]?\s*(.*)$/i;

function mapHeaderToRole(label: string): ExtractedRole {
  const lower = label.toLowerCase();
  if (
    lower === 'you said' ||
    lower === 'you' ||
    lower === 'user' ||
    lower === 'prompt' ||
    lower === 'participant'
  ) {
    return 'user';
  }
  return 'assistant';
}

/**
 * Parses a manually pasted ChatGPT transcript (e.g., "You said: ... ChatGPT said: ...").
 * Respects fenced code blocks (```) so role-like labels inside code are not split.
 */
export function parseManualTranscript(
  rawText: string,
  title = 'Manual Transcript',
  sourceUrl = ''
): ExtractionResult {
  const normalized = (rawText || '').replace(/\u0000/g, '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return {
      ok: false,
      canonicalUrl: sourceUrl,
      conversationTitle: title,
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'NO_MESSAGES_DETECTED',
      errorMessage: 'Transcript text is empty. Paste your ChatGPT conversation first.',
    };
  }

  const lines = normalized.split('\n');
  const buckets: { role: ExtractedRole; lines: string[] }[] = [];
  let inCodeFence = false;
  let current: { role: ExtractedRole; lines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence;
    }

    if (!inCodeFence) {
      const match = line.match(ROLE_HEADER_REGEX);
      // Require either a colon or standalone role header (like "You said:" or "### User")
      const hasDelimiter =
        match &&
        (line.includes(':') ||
          line.includes('：') ||
          trimmed.startsWith('#') ||
          trimmed.startsWith('**') ||
          /^(you said|chatgpt said|user|assistant)$/i.test(trimmed));

      if (match && hasDelimiter) {
        if (current) {
          buckets.push(current);
        }
        const role = mapHeaderToRole(match[1]);
        const inlineRemainder = (match[2] || '').trim();
        current = {
          role,
          lines: inlineRemainder ? [inlineRemainder] : [],
        };
        continue;
      }
    }

    if (!current) {
      current = { role: 'user', lines: [line] };
    } else {
      current.lines.push(line);
    }
  }

  if (current) {
    buckets.push(current);
  }

  const messages: ExtractedMessage[] = [];
  const warnings: string[] = [];
  let seq = 1;
  let lastUserSequence: number | null = null;

  for (const bucket of buckets) {
    const content = bucket.lines.join('\n').trim();
    if (!content) continue;

    if (bucket.role === 'user') {
      lastUserSequence = seq;
      messages.push({
        sequenceNumber: seq,
        role: 'user',
        content,
        associatedPromptSequence: null,
      });
    } else {
      if (lastUserSequence === null) {
        warnings.push(`Assistant message #${seq} has no preceding user prompt.`);
      }
      messages.push({
        sequenceNumber: seq,
        role: 'assistant',
        content,
        associatedPromptSequence: lastUserSequence,
      });
    }
    seq += 1;
  }

  if (messages.length === 0) {
    return {
      ok: false,
      canonicalUrl: sourceUrl,
      conversationTitle: title,
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'NO_MESSAGES_DETECTED',
      errorMessage:
        'Could not detect messages. Prefix turns with "User:" and "Assistant:" (or "You said:" / "ChatGPT said:").',
    };
  }

  if (buckets.length === 1 && !ROLE_HEADER_REGEX.test(lines[0])) {
    warnings.push(
      'No explicit "User:" / "Assistant:" headers were found; the pasted text was grouped as a single prompt. You can edit roles in the preview.'
    );
  }

  const promptCount = messages.filter((m) => m.role === 'user').length;
  const outputCount = messages.filter((m) => m.role === 'assistant').length;

  return {
    ok: true,
    canonicalUrl: sourceUrl,
    conversationTitle: title || 'Manual Transcript',
    messages,
    promptCount,
    outputCount,
    warnings,
    parserStrategy: 'manual-transcript',
  };
}
