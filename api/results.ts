import type { VercelRequest, VercelResponse } from '@vercel/node';

interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
  arrayValue?: { values?: FirestoreRestValue[] };
}

export function decodeFirestoreRestValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue ?? '';
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue ?? null;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((item) => decodeFirestoreRestValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return null;
}

export function formatPublicResultsJson(raw: Record<string, unknown>) {
  const rawTeams = Array.isArray(raw.teams) ? raw.teams : [];
  const teams = rawTeams.map((entry) => {
    const t = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const p = (t.participants && typeof t.participants === 'object'
      ? t.participants
      : {}) as Record<string, unknown>;
    return {
      teamId: String(t.teamId || ''),
      teamName: String(t.teamName || ''),
      participants: {
        participant1: String(p.participant1 || ''),
        participant2: String(p.participant2 || ''),
        participant3: String(p.participant3 || ''),
      },
      score: Number(t.score || 0),
      winner: Boolean(t.isWinner ?? t.winner),
      runner: Boolean(t.isRunner ?? t.runner),
    };
  });

  const winnerTeam = teams.find((t) => t.winner) || null;
  const runnerTeam = teams.find((t) => t.runner) || null;

  return {
    ok: true,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    winner: winnerTeam
      ? {
          teamId: winnerTeam.teamId,
          teamName: winnerTeam.teamName,
          participants: winnerTeam.participants,
          score: winnerTeam.score,
        }
      : null,
    runner: runnerTeam
      ? {
          teamId: runnerTeam.teamId,
          teamName: runnerTeam.teamName,
          participants: runnerTeam.participants,
          score: runnerTeam.score,
        }
      : null,
    teams,
  };
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed. Use GET /api/results.' });
    return;
  }

  const projectId =
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    'prompt-wars-5043b';

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/publicApi/results`;

  try {
    const response = await fetch(endpoint, { method: 'GET' });
    if (response.status === 404) {
      res.status(200).json({
        ok: true,
        updatedAt: null,
        winner: null,
        runner: null,
        teams: [],
        message: 'No scores published yet. Open Host -> All Members Score and click Sync JSON API.',
      });
      return;
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      res.status(502).json({
        ok: false,
        error: `Firestore returned HTTP ${response.status}. Ensure firestore.rules allows public read on publicApi/results.`,
        details: errText.slice(0, 300),
      });
      return;
    }

    const docJson = (await response.json()) as { fields?: Record<string, FirestoreRestValue> };
    const decoded = decodeFirestoreRestValue({ mapValue: { fields: docJson.fields || {} } });
    const formatted = formatPublicResultsJson(
      (decoded && typeof decoded === 'object' ? decoded : {}) as Record<string, unknown>
    );

    res.status(200).json(formatted);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to fetch results JSON.',
    });
  }
}
