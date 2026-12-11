import type { VercelRequest, VercelResponse } from '@vercel/node';
import { validateChatGptShareUrl } from './validation/urlValidator.js';
import { checkRateLimit, readResponseTextWithLimit } from './_lib/security.js';
import { parseChatGptShareHtml } from './parser/chatgptParser.js';
import type { ExtractionResult } from './parser/types.js';

const MAX_REDIRECTS = 3;

async function fetchSharePageSafely(
  initialUrl: string,
  timeoutMs: number
): Promise<{ status: number; html: string; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Sec-CH-UA':
            '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
          'Sec-CH-UA-Mobile': '?0',
          'Sec-CH-UA-Platform': '"Windows"',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Sec-Fetch-User': '?1',
          'Upgrade-Insecure-Requests': '1',
          'Cache-Control': 'no-cache',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Redirect response missing Location header.');
        }
        const resolved = new URL(location, currentUrl).toString();
        const check = validateChatGptShareUrl(resolved);
        if (!check.valid || !check.canonicalUrl) {
          throw new Error(
            `Blocked unsafe redirect target outside approved ChatGPT share URLs.`
          );
        }
        currentUrl = check.canonicalUrl;
        continue;
      }

      const { text, tooLarge } = await readResponseTextWithLimit(response);
      if (tooLarge) {
        const err = new Error('Response exceeded maximum allowed size.');
        (err as Error & { code?: string }).code = 'PAYLOAD_TOO_LARGE';
        throw err;
      }

      return { status: response.status, html: text, finalUrl: currentUrl };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects while fetching ChatGPT shared link.');
}

function getClientIp(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  try {
    await handleRequest(req, res);
  } catch (fatalErr) {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    const payload: ExtractionResult = {
      ok: false,
      canonicalUrl: '',
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'NETWORK_ERROR',
      errorMessage:
        fatalErr instanceof Error
          ? fatalErr.message
          : 'Unexpected server error while handling extraction request.',
    };
    res.status(500).json(payload);
  }
}

async function handleRequest(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    const payload: ExtractionResult = {
      ok: false,
      canonicalUrl: '',
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'METHOD_NOT_ALLOWED',
      errorMessage: 'Method not allowed. Use POST /api/extract-chatgpt.',
    };
    res.status(405).json(payload);
    return;
  }

  const clientIp = getClientIp(req);
  const rate = checkRateLimit(clientIp);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec || 60));
    const payload: ExtractionResult = {
      ok: false,
      canonicalUrl: '',
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'RATE_LIMITED',
      errorMessage: `Too many extraction requests. Try again in ${rate.retryAfterSec}s.`,
    };
    res.status(429).json(payload);
    return;
  }

  let body: Record<string, unknown> = {};
  if (typeof req.body === 'string') {
    try {
      body = JSON.parse(req.body || '{}');
    } catch {
      body = {};
    }
  } else if (req.body && typeof req.body === 'object') {
    body = req.body as Record<string, unknown>;
  }
  const rawUrl = typeof body.url === 'string' ? body.url : '';

  const validation = validateChatGptShareUrl(rawUrl);
  if (!validation.valid || !validation.canonicalUrl) {
    const payload: ExtractionResult = {
      ok: false,
      canonicalUrl: rawUrl,
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'INVALID_URL',
      errorMessage: validation.error || 'Invalid ChatGPT shared link.',
    };
    res.status(400).json(payload);
    return;
  }

  const timeoutMs = Number(process.env.EXTRACTION_TIMEOUT_MS || 15000);

  try {
    const { status, html, finalUrl } = await fetchSharePageSafely(
      validation.canonicalUrl,
      timeoutMs
    );
    const result = parseChatGptShareHtml(html, finalUrl, status);

    if (!result.ok) {
      const httpStatus =
        result.errorCode === 'NOT_FOUND'
          ? 404
          : result.errorCode === 'RESTRICTED_OR_PRIVATE' || result.errorCode === 'BOT_CHALLENGE'
          ? 422
          : 422;
      res.status(httpStatus).json(result);
      return;
    }

    res.status(200).json(result);
  } catch (err) {
    const error = err as Error & { code?: string; name?: string };
    const isTooLarge = error.code === 'PAYLOAD_TOO_LARGE';
    const isAbort = error.name === 'AbortError';

    const payload: ExtractionResult = {
      ok: false,
      canonicalUrl: validation.canonicalUrl,
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: isTooLarge ? 'PAYLOAD_TOO_LARGE' : 'NETWORK_ERROR',
      errorMessage: isTooLarge
        ? 'Shared conversation page exceeded the maximum allowed size (5 MB).'
        : isAbort
        ? 'Timed out while fetching the ChatGPT shared link. Please retry or paste the conversation manually.'
        : error.message || 'Network error while fetching the ChatGPT shared link.',
    };
    res.status(isTooLarge ? 413 : 502).json(payload);
  }
}
