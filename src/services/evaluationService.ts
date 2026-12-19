import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type {
  EvaluationRecord,
  EvaluationStatus,
  LeaderboardEntry,
  PublicApiMemberEntry,
  PublicApiResultsPayload,
  PublicApiTeamEntry,
  RoundRecord,
  TeamRecord,
} from '@/types';
import { findLotIdentity } from '@/data/lotIdentities';
import { tsToIso } from './firestoreHelpers';

export function makeEvaluationId(teamId: string, roundId: string): string {
  return `${teamId}_${roundId}`;
}

function mapEvaluationDoc(docSnap: { id: string; data: () => Record<string, unknown> }): EvaluationRecord {
  const d = docSnap.data();
  return {
    evaluationId: docSnap.id,
    teamId: String(d.teamId || ''),
    teamName: String(d.teamName || ''),
    roundId: String(d.roundId || ''),
    roundName: String(d.roundName || ''),
    submissionId: String(d.submissionId || ''),
    criteriaScores: (d.criteriaScores as Record<string, number>) || {},
    totalScore: Number(d.totalScore || 0),
    maxTotalScore: Number(d.maxTotalScore || 100),
    judgeComments: String(d.judgeComments || ''),
    evaluationStatus: d.evaluationStatus === 'finalized' ? 'finalized' : 'draft',
    releasedToTeam: Boolean(d.releasedToTeam),
    evaluatedBy: String(d.evaluatedBy || ''),
    evaluatedByEmail: String(d.evaluatedByEmail || ''),
    evaluatedAt: tsToIso(d.evaluatedAt),
    updatedAt: tsToIso(d.updatedAt) || undefined,
  };
}

export async function fetchEvaluation(
  teamId: string,
  roundId: string
): Promise<EvaluationRecord | null> {
  const snap = await getDoc(doc(db, 'evaluations', makeEvaluationId(teamId, roundId)));
  if (!snap.exists()) return null;
  return mapEvaluationDoc(snap);
}

export async function fetchAllEvaluations(): Promise<EvaluationRecord[]> {
  const snap = await getDocs(collection(db, 'evaluations'));
  return snap.docs.map(mapEvaluationDoc);
}

/**
 * Fetches ONLY finalized & released evaluations for the logged-in team.
 * Matches Firestore rules so unauthorized queries never fail.
 */
export async function fetchTeamReleasedEvaluations(
  teamId: string
): Promise<EvaluationRecord[]> {
  const q = query(
    collection(db, 'evaluations'),
    where('teamId', '==', teamId),
    where('evaluationStatus', '==', 'finalized'),
    where('releasedToTeam', '==', true)
  );
  const snap = await getDocs(q);
  return snap.docs.map(mapEvaluationDoc);
}

export async function saveEvaluation(params: {
  teamId: string;
  teamName: string;
  roundId: string;
  roundName: string;
  submissionId: string;
  criteriaScores: Record<string, number>;
  maxTotalScore: number;
  judgeComments: string;
  evaluationStatus: EvaluationStatus;
  releasedToTeam: boolean;
  evaluatedBy: string;
  evaluatedByEmail: string;
}): Promise<EvaluationRecord> {
  const evaluationId = makeEvaluationId(params.teamId, params.roundId);
  const totalScore = Object.values(params.criteriaScores).reduce(
    (sum, v) => sum + Number(v || 0),
    0
  );

  await setDoc(
    doc(db, 'evaluations', evaluationId),
    {
      evaluationId,
      teamId: params.teamId,
      teamName: params.teamName,
      roundId: params.roundId,
      roundName: params.roundName,
      submissionId: params.submissionId,
      criteriaScores: params.criteriaScores,
      totalScore,
      maxTotalScore: params.maxTotalScore,
      judgeComments: params.judgeComments,
      evaluationStatus: params.evaluationStatus,
      releasedToTeam: params.releasedToTeam,
      evaluatedBy: params.evaluatedBy,
      evaluatedByEmail: params.evaluatedByEmail,
      evaluatedAt: params.evaluationStatus === 'finalized' ? serverTimestamp() : null,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  if (params.evaluationStatus === 'finalized') {
    await setDoc(
      doc(db, 'submissions', params.submissionId),
      {
        status: 'evaluated',
        evaluatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  return (await fetchEvaluation(params.teamId, params.roundId))!;
}

/**
 * Releases or hides all finalized evaluations for a specific round and updates published leaderboard.
 */
export async function setRoundEvaluationsReleaseState(
  roundId: string,
  releaseToTeams: boolean
): Promise<number> {
  const q = query(collection(db, 'evaluations'), where('roundId', '==', roundId));
  const snap = await getDocs(q);
  const batch = writeBatch(db);
  let count = 0;

  for (const d of snap.docs) {
    if (d.data().evaluationStatus === 'finalized') {
      batch.update(d.ref, {
        releasedToTeam: releaseToTeams,
        updatedAt: serverTimestamp(),
      });
      count += 1;
    }
  }

  if (count > 0) {
    await batch.commit();
  }
  return count;
}

/**
 * Computes and publishes sanitized leaderboard snapshots from actual finalized Firestore evaluations.
 */
export async function syncPublishedLeaderboard(params: {
  teams: TeamRecord[];
  rounds: RoundRecord[];
  evaluations: EvaluationRecord[];
}): Promise<LeaderboardEntry[]> {
  const { teams, rounds, evaluations } = params;
  const visibleRoundIds = new Set(
    rounds.filter((r) => r.resultsVisibility === 'public').map((r) => r.roundId)
  );

  const entries: LeaderboardEntry[] = teams
    .filter((t) => t.status === 'active')
    .map((team) => {
      const roundScores: Record<string, number> = {};
      let totalScore = 0;

      for (const r of rounds) {
        if (visibleRoundIds.size > 0 && !visibleRoundIds.has(r.roundId)) continue;
        const evalItem = evaluations.find(
          (e) =>
            e.teamId === team.teamId &&
            e.roundId === r.roundId &&
            e.evaluationStatus === 'finalized'
        );
        if (evalItem) {
          roundScores[r.roundId] = evalItem.totalScore;
          totalScore += evalItem.totalScore;
        }
      }

      return {
        teamId: team.teamId,
        teamName: team.teamName,
        collegeName: team.collegeName,
        roundScores,
        totalScore,
        rank: 0,
      };
    });

  entries.sort((a, b) => b.totalScore - a.totalScore || a.teamName.localeCompare(b.teamName));
  entries.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });

  // Persist snapshots in batches
  for (let i = 0; i < entries.length; i += 400) {
    const batch = writeBatch(db);
    for (const entry of entries.slice(i, i + 400)) {
      batch.set(doc(db, 'leaderboard', entry.teamId), {
        ...entry,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  return entries;
}

export async function fetchPublishedLeaderboard(): Promise<LeaderboardEntry[]> {
  const snap = await getDocs(collection(db, 'leaderboard'));
  const rows = snap.docs.map((d) => {
    const data = d.data();
    return {
      teamId: String(data.teamId || d.id),
      teamName: String(data.teamName || ''),
      collegeName: String(data.collegeName || ''),
      roundScores: (data.roundScores as Record<string, number>) || {},
      totalScore: Number(data.totalScore || 0),
      rank: Number(data.rank || 0),
      updatedAt: tsToIso(data.updatedAt) || undefined,
    };
  });
  return rows.sort((a, b) => a.rank - b.rank || b.totalScore - a.totalScore);
}

function toTeamKey(team: TeamRecord): string {
  if (team.logoId && team.logoId.trim()) return team.logoId.trim().toLowerCase();
  const lot = findLotIdentity(team.teamName);
  if (lot) return lot.id;
  return (
    team.teamName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || team.teamId.toLowerCase()
  );
}

function buildPublicApiMembers(team: TeamRecord): PublicApiMemberEntry[] {
  if (team.participantDetails && team.participantDetails.length > 0) {
    return team.participantDetails.map((d, idx) => ({
      name: d.name,
      email: idx === 0 ? team.captainEmail || null : null,
      programme: d.individualProgramme || team.programme || null,
      role: null,
    }));
  }

  const fallbackNames = [
    team.participants?.participant1,
    team.participants?.participant2,
    team.participants?.participant3,
  ]
    .map((n) => (n || '').trim())
    .filter(Boolean);

  return fallbackNames.map((name, idx) => ({
    name,
    email: idx === 0 ? team.captainEmail || null : null,
    programme: team.programme || null,
    role: null,
  }));
}

export interface PublicApiBuildParams {
  teams: TeamRecord[];
  evaluations: EvaluationRecord[];
  winnerTeamId: string | null;
  runnerTeamId: string | null;
  eventId?: string;
  eventName?: string;
  organizer?: string;
  confirmedAt?: string | null;
}

/**
 * Builds the canonical schemaVersion 1 JSON results payload for /api/results and JSON export.
 */
export function buildPublicApiResultsPayload(
  params: PublicApiBuildParams
): PublicApiResultsPayload {
  const { teams, evaluations, winnerTeamId, runnerTeamId } = params;
  const exportedAt = new Date().toISOString();
  const hasWinnerOrRunner = Boolean(winnerTeamId || runnerTeamId);
  const confirmedAt = hasWinnerOrRunner
    ? params.confirmedAt || exportedAt
    : null;

  const teamMaxTotals = teams.map((team) =>
    evaluations
      .filter((e) => e.teamId === team.teamId)
      .reduce((sum, e) => sum + Number(e.maxTotalScore || 0), 0)
  );
  const competitionMaxScore = Math.max(100, ...teamMaxTotals);

  const rankedItems = teams.map((team) => {
    const teamEvals = evaluations.filter((e) => e.teamId === team.teamId);
    const judgeScore = teamEvals.reduce((sum, e) => sum + Number(e.totalScore || 0), 0);

    const roundScores: Record<string, number> = {};
    const criteriaScores: Record<string, number> = {};
    for (const ev of teamEvals) {
      if (ev.roundId) {
        roundScores[ev.roundId] = Number(ev.totalScore || 0);
      }
      for (const [k, v] of Object.entries(ev.criteriaScores || {})) {
        criteriaScores[k] = Number(criteriaScores[k] || 0) + Number(v || 0);
      }
    }

    const timestamps = teamEvals
      .map((e) => e.evaluatedAt || e.updatedAt || null)
      .filter((t): t is string => Boolean(t))
      .sort()
      .reverse();
    const completionTimestamp = timestamps[0] || null;

    const hasFinalized = teamEvals.some((e) => e.evaluationStatus === 'finalized');
    const scoringStatus: 'completed' | 'in_progress' | 'pending' = hasFinalized
      ? 'completed'
      : teamEvals.length > 0
      ? 'in_progress'
      : 'pending';

    const isWinner = Boolean(winnerTeamId && winnerTeamId === team.teamId);
    const isRunner = Boolean(runnerTeamId && runnerTeamId === team.teamId);
    const prizePosition: 'first' | 'second' | null = isWinner
      ? 'first'
      : isRunner
      ? 'second'
      : null;
    const overallPoints = isWinner ? 20 : isRunner ? 10 : 0;
    const department =
      team.programme || team.participantDetails?.[0]?.individualProgramme || '';

    const entry: PublicApiTeamEntry = {
      teamName: team.teamName,
      teamKey: toTeamKey(team),
      registration: {
        collegeName: team.collegeName || '',
        department,
        registrationStatus: team.status === 'disabled' ? 'disabled' : 'registered',
      },
      members: buildPublicApiMembers(team),
      judging: {
        judgeScore,
        maximumJudgeScore: competitionMaxScore,
        rank: 0,
        scoringStatus,
        detailsAvailable: teamEvals.length > 0,
        roundScores,
        criteriaScores,
        completionTimestamp,
      },
      award: {
        prizePosition,
        overallPoints,
        winnerConfirmed: isWinner || isRunner,
        confirmedAt: isWinner || isRunner ? confirmedAt : null,
      },
    };

    return { isWinner, isRunner, judgeScore, teamName: team.teamName, entry };
  });

  rankedItems.sort((a, b) => {
    if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
    if (a.isRunner !== b.isRunner) return a.isRunner ? -1 : 1;
    return b.judgeScore - a.judgeScore || a.teamName.localeCompare(b.teamName);
  });

  const entries = rankedItems.map((item, idx) => {
    item.entry.judging.rank = idx + 1;
    return item.entry;
  });

  return {
    schemaVersion: 1,
    eventId: (params.eventId || 'prompt-wars').trim() || 'prompt-wars',
    eventName: (params.eventName || 'PROMPT WARS').trim() || 'PROMPT WARS',
    organizer: (params.organizer || 'DEXUS').trim() || 'DEXUS',
    resultStatus: hasWinnerOrRunner ? 'confirmed' : 'pending',
    exportedAt,
    competition: {
      totalTeams: entries.length,
      maximumJudgeScore: competitionMaxScore,
      prizes: {
        first: 20,
        second: 10,
        others: 0,
      },
    },
    teams: entries,
  };
}

/**
 * Publishes the canonical JSON API snapshot (publicApi/results) matching
 * the external main app consumption schema.
 */
export async function syncPublicApiResults(
  params: PublicApiBuildParams
): Promise<PublicApiResultsPayload> {
  const payload = buildPublicApiResultsPayload(params);
  await setDoc(doc(db, 'publicApi', 'results'), payload);
  return payload;
}
