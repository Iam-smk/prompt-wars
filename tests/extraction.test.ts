import { describe, expect, it } from 'vitest';
import { validateChatGptShareUrl } from '../api/validation/urlValidator';
import { parseChatGptShareHtml } from '../api/parser/chatgptParser';
import { parseManualTranscript } from '../api/parser/manualParser';
import { buildCsv } from '../src/utils/csv';

describe('ChatGPT Share URL Validator', () => {
  it('accepts valid chatgpt.com and chat.openai.com share URLs', () => {
    const r1 = validateChatGptShareUrl('https://chatgpt.com/share/67a1b2c3-d4e5-6789-abcd-ef0123456789');
    expect(r1.valid).toBe(true);
    expect(r1.canonicalUrl).toBe('https://chatgpt.com/share/67a1b2c3-d4e5-6789-abcd-ef0123456789');

    const r2 = validateChatGptShareUrl('https://chat.openai.com/share/e/67a1b2c3-d4e5-6789-abcd-ef0123456789/');
    expect(r2.valid).toBe(true);
    expect(r2.canonicalUrl).toBe('https://chat.openai.com/share/e/67a1b2c3-d4e5-6789-abcd-ef0123456789');
  });

  it('rejects non-HTTPS, SSRF localhost/IPs, and non-share paths', () => {
    expect(validateChatGptShareUrl('http://chatgpt.com/share/12345678').valid).toBe(false);
    expect(validateChatGptShareUrl('https://127.0.0.1/share/12345678').valid).toBe(false);
    expect(validateChatGptShareUrl('https://evil.com/share/12345678').valid).toBe(false);
    expect(validateChatGptShareUrl('https://chatgpt.com/c/12345678-90ab-cdef').valid).toBe(false);
    expect(validateChatGptShareUrl('javascript:alert(1)').valid).toBe(false);
  });
});

describe('ChatGPT HTML Extraction Parser', () => {
  it('extracts 5 prompts and 5 outputs in order from __NEXT_DATA__ mapping tree', () => {
    const mapping: Record<string, unknown> = {
      root: { id: 'root', parent: null, children: ['u1'], message: null },
    };
    let parent = 'root';
    for (let i = 1; i <= 5; i++) {
      const uid = `u${i}`;
      const aid = `a${i}`;
      mapping[uid] = {
        id: uid,
        parent,
        children: [aid],
        message: {
          id: uid,
          author: { role: 'user' },
          content: { content_type: 'text', parts: [`User prompt ${i}`] },
        },
      };
      mapping[aid] = {
        id: aid,
        parent: uid,
        children: i < 5 ? [`u${i + 1}`] : [],
        message: {
          id: aid,
          author: { role: 'assistant' },
          content: { content_type: 'text', parts: [`Assistant response ${i}`] },
        },
      };
      parent = aid;
    }

    const html = `
      <html>
        <head><title>Self-Stirring Coffee Cup | ChatGPT</title></head>
        <body>
          <script id="__NEXT_DATA__" type="application/json">
            ${JSON.stringify({
              props: {
                pageProps: {
                  serverResponse: {
                    data: {
                      title: 'Self-Stirring Coffee Cup',
                      current_node: 'a5',
                      mapping,
                    },
                  },
                },
              },
            })}
          </script>
        </body>
      </html>
    `;

    const res = parseChatGptShareHtml(html, 'https://chatgpt.com/share/test-5-turns', 200);
    expect(res.ok).toBe(true);
    expect(res.conversationTitle).toBe('Self-Stirring Coffee Cup');
    expect(res.promptCount).toBe(5);
    expect(res.outputCount).toBe(5);
    expect(res.messages).toHaveLength(10);
    expect(res.messages[0]).toMatchObject({ sequenceNumber: 1, role: 'user', content: 'User prompt 1' });
    expect(res.messages[1]).toMatchObject({
      sequenceNumber: 2,
      role: 'assistant',
      content: 'Assistant response 1',
      associatedPromptSequence: 1,
    });
    expect(res.messages[9]).toMatchObject({
      sequenceNumber: 10,
      role: 'assistant',
      content: 'Assistant response 5',
      associatedPromptSequence: 9,
    });
  });

  it('extracts conversations from React Router turbo-stream streamController.enqueue', () => {
    const pool = [
      { _1: 2, _3: 4 },
      'title',
      'Turbo Coffee Chat',
      'linear_conversation',
      [5, 8],
      { _6: 7 },
      'message',
      { _9: 10, _11: 12 },
      { _6: 13 },
      'author',
      { _14: 15 },
      'content',
      { _16: 17 },
      { _9: 18, _11: 19 },
      'role',
      'user',
      'parts',
      [20],
      { _14: 21 },
      { _16: 22 },
      'Write a haiku about prompts.',
      'assistant',
      [23],
      'Silent words align,\nModels wake to clarity,\nAnswers bloom in code.',
    ];

    const poolLine = JSON.stringify(pool) + '\n';
    const html = `
      <html><head><title>ChatGPT</title></head><body>
      <script>window.__reactRouterContext.streamController.enqueue(${JSON.stringify(poolLine)});</script>
      </body></html>
    `;

    const res = parseChatGptShareHtml(html, 'https://chatgpt.com/share/turbo-test', 200);
    expect(res.ok).toBe(true);
    expect(res.parserStrategy).toBe('react-router-turbo-stream');
    expect(res.conversationTitle).toBe('Turbo Coffee Chat');
    expect(res.promptCount).toBe(1);
    expect(res.outputCount).toBe(1);
    expect(res.messages[0].content).toBe('Write a haiku about prompts.');
    expect(res.messages[1].content).toContain('Silent words align');
  });

  it('extracts conversations from OpenAI Octane SSR rows JSON', () => {
    const octanePayload = {
      label: 'Conversation',
      rows: [
        {
          key: 'u1',
          frame: { role: 'user', text: 'Explain prompt chaining.' },
        },
        {
          key: 'a1',
          frame: { role: 'assistant' },
          source: {
            markdown: '',
            dil: {
              fallbackMarkdown: 'Prompt chaining breaks tasks into **sequential steps**\\.',
            },
          },
        },
      ],
    };
    const html = `<html><head><title>Prompt Chaining</title></head><body><script type="application/json">${JSON.stringify(octanePayload)}</script></body></html>`;
    const res = parseChatGptShareHtml(html, 'https://chatgpt.com/share/octane-test', 200);
    expect(res.ok).toBe(true);
    expect(res.parserStrategy).toBe('octane-ssr');
    expect(res.conversationTitle).toBe('Prompt Chaining');
    expect(res.promptCount).toBe(1);
    expect(res.outputCount).toBe(1);
    expect(res.messages[0].content).toBe('Explain prompt chaining.');
    expect(res.messages[1].content).toBe('Prompt chaining breaks tasks into **sequential steps**.');
  });

  it('extracts generated image URLs from Octane SSR attachments and sediment pointers', () => {
    const octaneWithImage = {
      label: 'Conversation',
      rows: [
        {
          key: 'u1',
          frame: { role: 'user', text: 'Create an image of a futuristic neon prompt arena' },
        },
        {
          key: 'a1',
          frame: {
            role: 'assistant',
            attachments: [
              {
                name: 'Neon Prompt Arena',
                image_url: 'https://files.oaiusercontent.com/file-abc123/arena.png',
              },
            ],
          },
          source: {
            markdown: 'Here is your futuristic neon prompt arena.',
          },
        },
        {
          key: 'u2',
          frame: { role: 'user', text: 'Make another version' },
        },
        {
          key: 'a2',
          frame: { role: 'assistant' },
          source: {
            markdown: 'Generated a second version.',
            dil: {
              appData: {
                image: {
                  asset_pointer: 'sediment://file_000000009999',
                  prompt: 'Cyberpunk arena v2',
                },
              },
            },
          },
        },
      ],
    };
    const html = `<html><head><title>Image Gen</title></head><body><script type="application/json">${JSON.stringify(octaneWithImage)}</script></body></html>`;
    const res = parseChatGptShareHtml(html, 'https://chatgpt.com/share/img-test', 200);
    expect(res.ok).toBe(true);
    expect(res.messages[1].content).toContain('![Neon Prompt Arena](https://files.oaiusercontent.com/file-abc123/arena.png)');
    expect(res.messages[3].content).toContain('![Cyberpunk arena v2](https://chatgpt.com/backend-api/estuary/content?id=file_000000009999)');
  });

  it('captures publicGeneratedImages metadata turns without direct CDN URLs', () => {
    const octanePublicGen = {
      label: 'Conversation',
      rows: [
        {
          key: 'u1',
          frame: { role: 'user', text: 'Create forest image' },
        },
        {
          key: 'a1',
          frame: {
            role: 'assistant',
            publicGeneratedImages: [
              {
                width: 1672,
                height: 941,
                title: '',
                file: {
                  fileId: 'file_00000000cb848210ae3ee3300ebd58b4',
                  publicShareId: '6b20c86a-f33c-83ee-8e0c-3638b707a409',
                },
              },
            ],
          },
        },
        {
          key: 'a2',
          frame: { role: 'assistant' },
          source: {
            markdown: 'A green forest with a flowing river.',
          },
        },
      ],
    };
    const html = `<html><head><title>Create forest image</title></head><body><script type="application/json">${JSON.stringify(octanePublicGen)}</script></body></html>`;
    const res = parseChatGptShareHtml(
      html,
      'https://chatgpt.com/share/6b20c86a-f33c-83ee-8e0c-3638b707a409',
      200
    );
    expect(res.ok).toBe(true);
    expect(res.promptCount).toBe(1);
    expect(res.outputCount).toBe(2);
    expect(res.messages[1].content).toContain('[[CHATGPT_IMAGE|fileId=file_00000000cb848210ae3ee3300ebd58b4');
    expect(res.messages[1].content).toContain('width=1672|height=941');
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('extracts code blocks cleanly in DOM fallback mode without executing HTML', () => {
    const html = `
      <html>
        <head><title>DOM Chat | ChatGPT</title></head>
        <body>
          <div data-message-author-role="user">Give me a JS hello world</div>
          <div data-message-author-role="assistant">Here it is:<pre><code class="language-javascript">console.log("hi");</code></pre><script>alert("xss")</script></div>
        </body>
      </html>
    `;
    const res = parseChatGptShareHtml(html, 'https://chatgpt.com/share/dom-test', 200);
    expect(res.ok).toBe(true);
    expect(res.messages[1].content).toContain('```javascript\nconsole.log("hi");\n```');
  });

  it('detects Cloudflare challenge & 404 pages without hallucinating messages', () => {
    const botHtml = '<html><title>Just a moment...</title><body>cf-browser-verification</body></html>';
    const botRes = parseChatGptShareHtml(botHtml, 'https://chatgpt.com/share/abc12345', 403);
    expect(botRes.ok).toBe(false);
    expect(botRes.errorCode).toBe('BOT_CHALLENGE');
    expect(botRes.messages).toHaveLength(0);

    const notFound = parseChatGptShareHtml("Can't find shared conversation", 'https://chatgpt.com/share/missing1', 404);
    expect(notFound.ok).toBe(false);
    expect(notFound.errorCode).toBe('NOT_FOUND');

    const ogShell =
      '<html><head><title>Check out this chat</title><meta property="og:site_name" content="ChatGPT"></head><body><a href="https://chatgpt.com/share/x">Check out this chat</a></body></html>';
    const ogRes = parseChatGptShareHtml(ogShell, 'https://chatgpt.com/share/x', 200);
    expect(ogRes.ok).toBe(false);
    expect(ogRes.errorCode).toBe('RESTRICTED_OR_PRIVATE');
    expect(ogRes.messages).toHaveLength(0);
  });
});

describe('Manual Transcript Fallback Parser', () => {
  it('parses You said / ChatGPT said format and protects code fences', () => {
    const raw = `
You said:
Create a python script.

ChatGPT said:
Sure! Here is a script:
\`\`\`python
# User: this comment inside code should NOT split the turn
print("hello")
\`\`\`

You said:
Make it shorter.

ChatGPT said:
\`print("hi")\`
`;
    const res = parseManualTranscript(raw, 'Python Helper');
    expect(res.ok).toBe(true);
    expect(res.promptCount).toBe(2);
    expect(res.outputCount).toBe(2);
    expect(res.messages[1].content).toContain('# User: this comment inside code');
  });
});

describe('CSV Export Escaping', () => {
  it('neutralizes spreadsheet formula injection and quotes commas', () => {
    const csv = buildCsv(['Team', 'Prompt'], [['Team, Alpha', '=CMD("calc")']]);
    expect(csv).toContain('"Team, Alpha"');
    expect(csv).toContain(`"'=CMD(""calc"")"`);
  });
});
