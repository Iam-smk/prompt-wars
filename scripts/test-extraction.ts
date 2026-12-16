/**
 * CLI Verification Script for Live ChatGPT Shared Conversation Extraction
 *
 * Usage:
 *   npx tsx scripts/test-extraction.ts https://chatgpt.com/share/<share-id>
 */

import * as cheerio from 'cheerio';
import { validateChatGptShareUrl } from '../api/validation/urlValidator';
import { parseChatGptShareHtml } from '../api/parser/chatgptParser';

async function main() {
  const url = process.argv[2];
  const debug = process.argv.includes('--debug');
  if (!url) {
    console.error('Usage: npx tsx scripts/test-extraction.ts <chatgpt-share-url>');
    process.exit(1);
  }

  const check = validateChatGptShareUrl(url);
  if (!check.valid || !check.canonicalUrl) {
    console.error('URL validation failed:', check.error);
    process.exit(1);
  }

  console.log(`Fetching: ${check.canonicalUrl}`);
  const response = await fetch(check.canonicalUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'Sec-Fetch-User': '?1',
      'Upgrade-Insecure-Requests': '1',
    },
  });

  const html = await response.text();
  console.log(`HTTP ${response.status} • Received ${html.length} bytes`);

  if (debug) {
    const $ = cheerio.load(html);
    console.log('Total <script> tags:', $('script').length);
    console.log('[data-message-author-role] count:', $('[data-message-author-role]').length);
    console.log('<article> count:', $('article').length);
    $('script').each((i, el) => {
      const txt = $(el).html() || '';
      if (txt.includes('conversationSourceProtocol')) {
        try {
          const j = JSON.parse(txt);
          console.log('Script 32 top keys:', Object.keys(j));
          if (typeof j.serializedConversationState === 'string') {
            try {
              const state = JSON.parse(j.serializedConversationState);
              console.log('serializedConversationState keys:', Object.keys(state));
              if (Array.isArray(state.messages)) {
                console.log('state.messages len:', state.messages.length);
                state.messages.forEach((m: Record<string, unknown>, idx: number) => {
                  console.log(`  msg[${idx}] keys=[${Object.keys(m).join(',')}] role=${m.role} attachments=${JSON.stringify(m.attachments || m.images || null)}`);
                });
              }
            } catch {}
          }
        } catch {}
      }
      if (txt.includes('"rows"') && txt.includes('"frame"')) {
        try {
          const parsed = JSON.parse(txt);
          console.log(`Octane Script #${i} top keys:`, Object.keys(parsed));
          if (Array.isArray(parsed.rows)) {
            console.log('Rows count:', parsed.rows.length);
            parsed.rows.forEach((row: Record<string, unknown>, idx: number) => {
              const frame = (row.frame || {}) as Record<string, unknown>;
              const src = (row.source || {}) as Record<string, unknown>;
              const dil = (src.dil || {}) as Record<string, unknown>;
              console.log(`Row ${idx}: role=${frame.role} frameKeys=[${Object.keys(frame).join(',')}] srcKeys=[${Object.keys(src).join(',')}] markdownLen=${String(src.markdown || '').length} dilKeys=[${Object.keys(dil).join(',')}]`);
              if (frame.publicGeneratedImages) {
                console.log(`  frame.publicGeneratedImages:`, JSON.stringify(frame.publicGeneratedImages, null, 2));
              }
              if (dil && Object.keys(dil).length > 0) {
                console.log(`  dil.fallbackMarkdown len=${String(dil.fallbackMarkdown || '').length}:`, String(dil.fallbackMarkdown || '').slice(0, 400));
              }
            });
          }
        } catch {}
      }
      if (txt.length > 200) {
        const hasKeys = ['mapping', 'linear_conversation', 'streamController', 'enqueue', 'parts', 'author', 'messages', '__reactRouter'].filter((k) => txt.includes(k));
        if (hasKeys.length > 0 || txt.length > 5000) {
          console.log(`Script #${i} len=${txt.length} keys=[${hasKeys.join(',')}] preview=${txt.slice(0, 180).replace(/\s+/g, ' ')}`);
        }
      }
    });
    const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
    console.log('Body text len:', bodyText.length, 'preview:', bodyText.slice(0, 300));
  }

  const result = parseChatGptShareHtml(html, check.canonicalUrl, response.status);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
