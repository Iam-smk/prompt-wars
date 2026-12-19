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

function toSlugKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

export function formatPublicResultsJson(raw: Record<string, unknown>) {
  const rawTeams = Array.isArray(raw.teams) ? raw.teams : [];
  const rawCompetition = asObj(raw.competition);
  const rawPrizes = asObj(rawCompetition.prizes);
  const defaultMaxScore = Number(rawCompetition.maximumJudgeScore || 100);

  const teams = rawTeams.map((entry, idx) => {
    const t = asObj(entry);
    const teamName = String(t.teamName || '');
    const teamKey =
      typeof t.teamKey === 'string' && t.teamKey.trim()
        ? t.teamKey.trim()
        : toSlugKey(teamName || String(t.teamId || ''));

    // Support both canonical nested format and legacy flat format
    const rawReg = asObj(t.registration);
    const registration = {
      collegeName: String(rawReg.collegeName || t.collegeName || ''),
      department: String(rawReg.department || t.programme || ''),
      registrationStatus:
        rawReg.registrationStatus === 'disabled' ? 'disabled' : 'registered',
    };

    let members: Array<{
      name: string;
      email: string | null;
      programme: string | null;
      role: string | null;
    }> = [];

    if (Array.isArray(t.members)) {
      members = t.members.map((m) => {
        const mo = asObj(m);
        return {
          name: String(mo.name || ''),
          email: typeof mo.email === 'string' && mo.email ? mo.email : null,
          programme:
            typeof mo.programme === 'string' && mo.programme ? mo.programme : null,
          role: typeof mo.role === 'string' && mo.role ? mo.role : null,
        };
      });
    } else {
      const p = asObj(t.participants);
      members = [p.participant1, p.participant2, p.participant3]
        .map((name) => String(name || '').trim())
        .filter(Boolean)
        .map((name) => ({
          name,
          email: null,
          programme: registration.department || null,
          role: null,
        }));
    }

    const rawJudging = asObj(t.judging);
    const judgeScore = Number(rawJudging.judgeScore ?? t.score ?? 0);
    const maximumJudgeScore = Number(
      rawJudging.maximumJudgeScore ?? defaultMaxScore
    );
    const rank = Number(rawJudging.rank || idx + 1);
    const scoringStatus =
      rawJudging.scoringStatus === 'completed' ||
      rawJudging.scoringStatus === 'in_progress' ||
      rawJudging.scoringStatus === 'pending'
        ? rawJudging.scoringStatus
        : judgeScore > 0
        ? 'completed'
        : 'pending';

    const judging: Record<string, unknown> = {
      judgeScore,
      maximumJudgeScore,
      rank,
      scoringStatus,
      detailsAvailable: Boolean(
        rawJudging.detailsAvailable ?? scoringStatus !== 'pending'
      ),
      ...(rawJudging.roundScores && typeof rawJudging.roundScores === 'object'
        ? { roundScores: rawJudging.roundScores }
        : {}),
      ...(rawJudging.criteriaScores && typeof rawJudging.criteriaScores === 'object'
        ? { criteriaScores: rawJudging.criteriaScores }
        : {}),
      completionTimestamp:
        typeof rawJudging.completionTimestamp === 'string'
          ? rawJudging.completionTimestamp
          : null,
    };

    const rawAward = asObj(t.award);
    const legacyIsWinner = Boolean(t.isWinner ?? t.winner);
    const legacyIsRunner = Boolean(t.isRunner ?? t.runner);
    const prizePosition =
      rawAward.prizePosition === 'first' || rawAward.prizePosition === 'second'
        ? rawAward.prizePosition
        : legacyIsWinner
        ? 'first'
        : legacyIsRunner
        ? 'second'
        : null;
    const overallPoints =
      typeof rawAward.overallPoints === 'number'
        ? rawAward.overallPoints
        : prizePosition === 'first'
        ? Number(rawPrizes.first ?? 20)
        : prizePosition === 'second'
        ? Number(rawPrizes.second ?? 10)
        : Number(rawPrizes.others ?? 0);
    const winnerConfirmed = Boolean(
      rawAward.winnerConfirmed ?? (prizePosition !== null)
    );
    const confirmedAt =
      typeof rawAward.confirmedAt === 'string'
        ? rawAward.confirmedAt
        : null;

    return {
      teamName,
      teamKey,
      registration,
      members,
      judging,
      award: {
        prizePosition,
        overallPoints,
        winnerConfirmed,
        confirmedAt,
      },
    };
  });

  const hasConfirmedWinner = teams.some((t) => t.award.winnerConfirmed);
  const resultStatus =
    raw.resultStatus === 'confirmed' || hasConfirmedWinner
      ? 'confirmed'
      : 'pending';

  const exportedAt =
    typeof raw.exportedAt === 'string'
      ? raw.exportedAt
      : typeof raw.updatedAt === 'string'
      ? raw.updatedAt
      : new Date().toISOString();

  return {
    schemaVersion: Number(raw.schemaVersion || 1),
    eventId:
      typeof raw.eventId === 'string' && raw.eventId.trim()
        ? raw.eventId.trim()
        : 'prompt-wars',
    eventName:
      typeof raw.eventName === 'string' && raw.eventName.trim()
        ? raw.eventName.trim()
        : 'PROMPT WARS',
    organizer:
      typeof raw.organizer === 'string' && raw.organizer.trim()
        ? raw.organizer.trim()
        : 'DEXUS',
    resultStatus,
    exportedAt,
    competition: {
      totalTeams: Number(rawCompetition.totalTeams ?? teams.length),
      maximumJudgeScore: defaultMaxScore,
      prizes: {
        first: Number(rawPrizes.first ?? 20),
        second: Number(rawPrizes.second ?? 10),
        others: Number(rawPrizes.others ?? 0),
      },
    },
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
      let fallbackMeta: Record<string, unknown> = {};
      try {
        const contestUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          projectId
        )}/databases/(default)/documents/contests/default`;
        const cRes = await fetch(contestUrl, { method: 'GET' });
        if (cRes.ok) {
          const cJson = (await cRes.json()) as { fields?: Record<string, FirestoreRestValue> };
          const decodedContest = decodeFirestoreRestValue({
            mapValue: { fields: cJson.fields || {} },
          });
          if (decodedContest && typeof decodedContest === 'object') {
            fallbackMeta = decodedContest as Record<string, unknown>;
          }
        }
      } catch {
        // Ignore fallback lookup errors
      }
      res.status(200).json(
        formatPublicResultsJson({
          eventId: fallbackMeta.eventId,
          eventName: fallbackMeta.eventName || fallbackMeta.title,
          organizer: fallbackMeta.organizer,
          teams: [],
        })
      );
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
