const ALLOWED_HOSTS = new Set([
  'chatgpt.com',
  'www.chatgpt.com',
  'chat.openai.com',
]);

// Supports /share/<id> and /share/e/<id>
const SHARE_PATH_REGEX = /^\/share\/(?:e\/)?([a-zA-Z0-9_-]{8,128})\/?$/;

export interface UrlValidationResult {
  valid: boolean;
  canonicalUrl?: string;
  shareId?: string;
  error?: string;
}

/**
 * Validates that a URL is an approved, public ChatGPT shared conversation URL.
 * Rejects private IPs, localhost, non-HTTPS protocols, arbitrary domains, and non-share paths.
 */
export function validateChatGptShareUrl(rawUrl: string): UrlValidationResult {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a ChatGPT shared conversation URL.' };
  }

  if (trimmed.length > 512) {
    return { valid: false, error: 'URL exceeds maximum allowed length (512 characters).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Invalid URL format. Expected https://chatgpt.com/share/<conversation-id>.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Only secure HTTPS ChatGPT shared links are accepted.',
    };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URLs containing credentials are not permitted.' };
  }

  if (parsed.port && parsed.port !== '443') {
    return { valid: false, error: 'Custom ports are not permitted.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    return {
      valid: false,
      error: `Unsupported domain "${host}". Only chatgpt.com/share/... or chat.openai.com/share/... links are accepted.`,
    };
  }

  const match = parsed.pathname.match(SHARE_PATH_REGEX);
  if (!match) {
    return {
      valid: false,
      error:
        'Invalid ChatGPT share path. Make sure you clicked "Share" in ChatGPT and copied the /share/... link.',
    };
  }

  const shareId = match[1];
  const canonicalHost = host === 'www.chatgpt.com' ? 'chatgpt.com' : host;
  const canonicalUrl = `https://${canonicalHost}${parsed.pathname.replace(/\/$/, '')}`;

  return {
    valid: true,
    canonicalUrl,
    shareId,
  };
}
