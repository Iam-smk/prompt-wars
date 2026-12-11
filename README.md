# PROMPT WARS — Intercollegiate AI Prompting Arena

A production-grade competition platform for **PROMPT WARS** where participating teams submit ChatGPT shared conversation links across multiple rounds, the server automatically extracts and structures user prompts and AI outputs, and judges evaluate submissions against configurable rubrics.

---

## Core Capabilities

- **Server-Side ChatGPT Extraction Engine (`/api/extract-chatgpt`)**
  - Validates approved `https://chatgpt.com/share/...` and `https://chat.openai.com/share/...` URLs.
  - Protects against SSRF, unsafe redirects, oversized payloads, and abuse via rate limiting.
  - Multi-strategy parser (`api/parser/chatgptParser.ts`): decodes React Router `turbo-stream` (`streamController.enqueue`), `__NEXT_DATA__`, embedded JSON `mapping`/`linear_conversation`, and semantic HTML DOM fallbacks.
  - **Compulsory Fallback**: Includes a full **Paste Conversation Manually** transcript parser (`You said:` / `ChatGPT said:`, `User:` / `Assistant:`) with inline role editing before submission.
- **Multi-Conversation Management**
  - Teams can submit multiple separate ChatGPT conversations per round, reorder them, inspect extracted prompts/outputs, and lock submissions with a confirmation receipt.
- **Role-Based Security & Firestore Rules**
  - Default-deny `firestore.rules` enforce strict team isolation (`teamId`), prevent client-side privilege escalation to `admin`, lock submitted rounds unless reopened by an admin, and hide marks until released.
- **Admin Control Room & Judging Desk**
  - Live KPIs and round progress charts, Team provisioning & disablement, Dynamic Rounds & per-round Rubric builder, Duplicate shared-link detection, Dedicated Team Conversation Viewer (stacked or side-by-side + paginated message loading), Rubric Scoring with Audit Logs, Public/Private Leaderboard control, and 7 CSV export reports.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React, React Router
- **Backend API**: Vercel Serverless Functions (`api/extract-chatgpt.ts`, Node.js + TypeScript + Cheerio)
- **Database & Auth**: Google Firebase Authentication & Cloud Firestore

---

## Quick Start (Local Development)

### 1. Clone & Install

```bash
git clone https://github.com/Iam-smk/prompt-wars.git
cd prompt-wars
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your Firebase Web SDK credentials:

```bash
cp .env.example .env
```

> **Never commit `.env` or `serviceAccountKey.json` to Git.**

### 3. Run Locally

```bash
npm run dev
```

Vite runs the frontend and mounts `/api/extract-chatgpt` locally via the built-in middleware in `vite.config.ts`.

### 4. Provision the First Admin Account

See [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md) for deploying `firestore.rules`, `firestore.indexes.json`, and running:

```bash
npx tsx scripts/provision-admin.ts --email admin@yourdomain.com --password "StrongPassword123!" --name "Chief Organizer"
```

### 5. Run Tests & Production Build

```bash
npm test
npm run typecheck
npm run build
```

---

## Documentation

- [Firebase Setup & Admin Provisioning](docs/FIREBASE_SETUP.md)
- [Firestore Database Schema](docs/DATABASE_SCHEMA.md)
- [Vercel Deployment & Cost Breakdown](docs/DEPLOYMENT.md)
