interface RateEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateEntry>();

export function checkRateLimit(
  identifier: string,
  maxRequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 30),
  windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000)
): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  // Opportunistic cleanup to keep memory bounded
  if (rateBuckets.size > 1000) {
    for (const [key, entry] of rateBuckets.entries()) {
      if (entry.resetAt <= now) rateBuckets.delete(key);
    }
  }

  const existing = rateBuckets.get(identifier);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(identifier, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true };
}

/**
 * Reads a fetch Response body up to maxBytes to prevent memory exhaustion on oversized responses.
 */
export async function readResponseTextWithLimit(
  response: Response,
  maxBytes = Number(process.env.EXTRACTION_MAX_BYTES || 5 * 1024 * 1024)
): Promise<{ text: string; tooLarge: boolean }> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (!Number.isNaN(declared) && declared > maxBytes) {
      return { text: '', tooLarge: true };
    }
  }

  if (!response.body) {
    const text = await response.text();
    return { text, tooLarge: Buffer.byteLength(text, 'utf8') > maxBytes };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { text: '', tooLarge: true };
      }
      chunks.push(value);
    }
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return {
    text: new TextDecoder('utf-8', { fatal: false }).decode(combined),
    tooLarge: false,
  };
}

/**
 * Normalizes untrusted message text without executing or interpreting HTML.
 * Strips null bytes and non-printable control characters while preserving newlines and tabs.
 */
export function sanitizeExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
}
