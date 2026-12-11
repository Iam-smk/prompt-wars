/**
 * CLI Verification Script for Live ChatGPT Shared Conversation Extraction
 *
 * Usage:
 *   npx tsx scripts/test-extraction.ts https://chatgpt.com/share/<share-id>
 */

import { validateChatGptShareUrl } from '../api/validation/urlValidator';
import { parseChatGptShareHtml } from '../api/parser/chatgptParser';

async function main() {
  const url = process.argv[2];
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
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  });

  const html = await response.text();
  console.log(`HTTP ${response.status} • Received ${html.length} bytes`);

  const result = parseChatGptShareHtml(html, check.canonicalUrl, response.status);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
