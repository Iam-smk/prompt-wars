export type ExtractedRole = 'user' | 'assistant';

export interface ExtractedMessage {
  sequenceNumber: number;
  role: ExtractedRole;
  content: string;
  createdAt?: string | null;
  modelSlug?: string | null;
  associatedPromptSequence?: number | null;
}

export type ExtractionErrorCode =
  | 'INVALID_URL'
  | 'RESTRICTED_OR_PRIVATE'
  | 'NOT_FOUND'
  | 'BOT_CHALLENGE'
  | 'UNSUPPORTED_STRUCTURE'
  | 'NETWORK_ERROR'
  | 'NO_MESSAGES_DETECTED'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'METHOD_NOT_ALLOWED';

export interface ExtractionResult {
  ok: boolean;
  canonicalUrl: string;
  conversationTitle: string;
  messages: ExtractedMessage[];
  promptCount: number;
  outputCount: number;
  warnings: string[];
  parserStrategy?: string;
  errorCode?: ExtractionErrorCode;
  errorMessage?: string;
}
