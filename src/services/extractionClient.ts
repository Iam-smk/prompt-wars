import type { ExtractionResult } from '../../api/parser/types';
import { parseManualTranscript } from '../../api/parser/manualParser';

const API_BASE = (import.meta.env.VITE_PARSER_API_BASE_URL || '').replace(/\/$/, '');

export async function extractChatGptLink(url: string): Promise<ExtractionResult> {
  try {
    const response = await fetch(`${API_BASE}/api/extract-chatgpt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url }),
    });

    const rawText = await response.text();
    try {
      const data = JSON.parse(rawText) as ExtractionResult;
      return data;
    } catch {
      return {
        ok: false,
        canonicalUrl: url,
        conversationTitle: '',
        messages: [],
        promptCount: 0,
        outputCount: 0,
        warnings: [],
        errorCode: 'NETWORK_ERROR',
        errorMessage: `Extraction server returned an unexpected non-JSON response (HTTP ${response.status}). Please use "Paste Conversation Manually" below.`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      canonicalUrl: url,
      conversationTitle: '',
      messages: [],
      promptCount: 0,
      outputCount: 0,
      warnings: [],
      errorCode: 'NETWORK_ERROR',
      errorMessage:
        err instanceof Error
          ? `Extraction API unreachable (${err.message}). Verify the backend is running or use "Paste Conversation Manually".`
          : 'Extraction API unreachable. Please use "Paste Conversation Manually".',
    };
  }
}

export function parseManualTranscriptText(
  rawText: string,
  title?: string,
  sourceUrl?: string
): ExtractionResult {
  return parseManualTranscript(rawText, title, sourceUrl);
}
