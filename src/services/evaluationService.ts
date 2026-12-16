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
  PublicApiResultsPayload,
  PublicApiTeamEntry,
  RoundRecord,
  TeamRecord,
} from '@/types';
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

/**
 * Publishes the sanitized JSON API snapshot (publicApi/results) containing
 * all teams' teamName, participants (participant1, participant2, participant3),
 * total score, and host-selected winner (1st) and runner (2nd).
 */
export async function syncPublicApiResults(params: {
  teams: TeamRecord[];
  evaluations: EvaluationRecord[];
  winnerTeamId: string | null;
  runnerTeamId: string | null;
}): Promise<PublicApiResultsPayload> {
  const { teams, evaluations, winnerTeamId, runnerTeamId } = params;

  const entries: PublicApiTeamEntry[] = teams.map((team) => {
    const teamEvals = evaluations.filter((e) => e.teamId === team.teamId);
    const totalScore = teamEvals.reduce((sum, e) => sum + Number(e.totalScore || 0), 0);
    const p = team.participants;

    return {
      teamId: team.teamId,
      teamName: team.teamName,
      participants: {
        participant1: p?.participant1 || '',
        participant2: p?.participant2 || '',
        participant3: p?.participant3 || '',
      },
      score: totalScore,
      isWinner: Boolean(winnerTeamId && winnerTeamId === team.teamId),
      isRunner: Boolean(runnerTeamId && runnerTeamId === team.teamId),
    };
  });

  entries.sort((a, b) => {
    if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
    if (a.isRunner !== b.isRunner) return a.isRunner ? -1 : 1;
    return b.score - a.score || a.teamName.localeCompare(b.teamName);
  });

  const winner = entries.find((e) => e.isWinner) || null;
  const runner = entries.find((e) => e.isRunner) || null;
  const updatedAt = new Date().toISOString();

  const payload: PublicApiResultsPayload = {
    updatedAt,
    winner,
    runner,
    teams: entries,
  };

  await setDoc(doc(db, 'publicApi', 'results'), payload);
  return payload;
}
