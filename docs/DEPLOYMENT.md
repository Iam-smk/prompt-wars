# Deployment & Cost Architecture

## Recommended Hosting Stack (Zero Fixed Monthly Cost)

| Component | Service | Plan | Notes |
|---|---|---|---|
| Frontend SPA | **Vercel** | Hobby (Free) | Serves Vite React build (`dist/`) |
| Extraction API (`/api/extract-chatgpt`) | **Vercel Serverless Functions** | Hobby (Free) | Node.js runtime configured in `vercel.json` (`maxDuration: 30s`) |
| Auth & Database | **Google Firebase** | Spark (Free) | Email/Password Auth + Cloud Firestore |

> **Why no Firebase Cloud Functions?**
> Firebase Cloud Functions require upgrading to the **Blaze (pay-as-you-go)** billing plan. By hosting `/api/extract-chatgpt` on Vercel Serverless Functions alongside the frontend, the entire platform runs on free tiers during initial deployment while keeping all credentials server-side.

### Paid Upgrade Considerations (Large Events)
- **Vercel Pro** (\$20/mo): Needed only if concurrent extraction bursts exceed Hobby function limits or 10s-30s execution quotas, or for commercial organization teams.
- **Firebase Blaze**: Required only if Firestore daily free quotas (50K reads / 20K writes per day) are exceeded during a massive multi-thousand-user event.

---

## Deploying to Vercel

1. Push your repository to GitHub (`https://github.com/Iam-smk/prompt-wars`):
   ```bash
   git push -u origin main
   ```
2. Import the repository in [Vercel](https://vercel.com/new).
3. Configure the **Environment Variables** in Vercel Project Settings:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_MEASUREMENT_ID`
   - `EXTRACTION_TIMEOUT_MS=15000`
   - `EXTRACTION_MAX_BYTES=5242880`
4. Deploy. Vercel automatically builds `dist/` and deploys `api/extract-chatgpt.ts` at `/api/extract-chatgpt`.

---

## ChatGPT Extraction Limitation & Built-In Fallback

Public `chatgpt.com/share/...` pages sit behind OpenAI's edge CDN / Cloudflare protection. When tested from Node.js server-side `fetch`, `chatgpt.com/share/...` currently returns either a Cloudflare anti-bot challenge (`403`) or a minimal ~2.9 KB OpenGraph metadata-only preview shell (`og:site_name="ChatGPT"`, zero `<script>` payload or message turns).

In those cases, `/api/extract-chatgpt` detects the restriction honestly (`BOT_CHALLENGE`, `RESTRICTED_OR_PRIVATE`, or `UNSUPPORTED_STRUCTURE`)—never fabricating messages—and prompts the team to click **Paste Conversation Manually**, which parses copied ChatGPT transcripts (`You said:` / `ChatGPT said:`) and lets teams review and adjust roles before submission.
