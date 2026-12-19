import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type {
  ParticipantDetail,
  TeamParticipants,
  TeamRecord,
  TeamStatus,
} from '@/types';
import { tsToIso } from './firestoreHelpers';

function mapParticipants(raw: unknown): TeamParticipants {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    participant1: typeof p.participant1 === 'string' ? p.participant1 : '',
    participant2: typeof p.participant2 === 'string' ? p.participant2 : '',
    participant3: typeof p.participant3 === 'string' ? p.participant3 : '',
  };
}

function mapParticipantDetails(raw: unknown): ParticipantDetail[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      participantId:
        typeof item.participantId === 'string' ? item.participantId : undefined,
      name: String(item.name || ''),
      mobile: typeof item.mobile === 'string' ? item.mobile : undefined,
      individualProgramme:
        typeof item.individualProgramme === 'string'
          ? item.individualProgramme
          : undefined,
    }));
}

export async function fetchTeamById(teamId: string): Promise<TeamRecord | null> {
  const snap = await getDoc(doc(db, 'teams', teamId));
  if (!snap.exists()) return null;
  const d = snap.data();
  return {
    teamId: snap.id,
    teamName: d.teamName || '',
    teamCode: d.teamCode || '',
    collegeName: d.collegeName || '',
    programme: typeof d.programme === 'string' ? d.programme : undefined,
    logoId: typeof d.logoId === 'string' && d.logoId ? d.logoId : undefined,
    captainUserId: d.captainUserId || '',
    captainEmail: d.captainEmail || '',
    participants: mapParticipants(d.participants),
    participantDetails: mapParticipantDetails(d.participantDetails),
    status: d.status === 'disabled' ? 'disabled' : 'active',
    createdAt: tsToIso(d.createdAt) || undefined,
    updatedAt: tsToIso(d.updatedAt) || undefined,
  };
}

export async function fetchAllTeams(): Promise<TeamRecord[]> {
  const q = query(collection(db, 'teams'), orderBy('teamName', 'asc'));
  const snap = await getDocs(q);
  return snap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      teamId: docSnap.id,
      teamName: d.teamName || '',
      teamCode: d.teamCode || '',
      collegeName: d.collegeName || '',
      programme: typeof d.programme === 'string' ? d.programme : undefined,
      logoId: typeof d.logoId === 'string' && d.logoId ? d.logoId : undefined,
      captainUserId: d.captainUserId || '',
      captainEmail: d.captainEmail || '',
      participants: mapParticipants(d.participants),
      participantDetails: mapParticipantDetails(d.participantDetails),
      status: d.status === 'disabled' ? 'disabled' : 'active',
      createdAt: tsToIso(d.createdAt) || undefined,
      updatedAt: tsToIso(d.updatedAt) || undefined,
    };
  });
}

export async function updateTeamRecord(
  teamId: string,
  updates: Partial<
    Pick<
      TeamRecord,
      'teamName' | 'collegeName' | 'programme' | 'logoId' | 'status' | 'teamCode' | 'participants'
    >
  >
): Promise<void> {
  await updateDoc(doc(db, 'teams', teamId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function setTeamStatus(
  teamId: string,
  captainUserId: string,
  status: TeamStatus
): Promise<void> {
  await updateDoc(doc(db, 'teams', teamId), {
    status,
    updatedAt: serverTimestamp(),
  });
  if (captainUserId) {
    await updateDoc(doc(db, 'users', captainUserId), {
      disabled: status === 'disabled',
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }
}

/**
 * Permanently deletes a team and all associated Firestore records
 * (conversations, messages, submissions, evaluations, leaderboard entry, and user profile).
 */
export async function deleteTeamAndData(team: TeamRecord): Promise<void> {
  const { teamId, captainUserId } = team;

  // 1. Delete conversations and their message subcollections
  const convSnap = await getDocs(
    query(collection(db, 'conversations'), where('teamId', '==', teamId))
  );
  for (const convDoc of convSnap.docs) {
    const msgsSnap = await getDocs(
      collection(db, 'conversations', convDoc.id, 'messages')
    );
    for (let i = 0; i < msgsSnap.docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const m of msgsSnap.docs.slice(i, i + 400)) {
        batch.delete(m.ref);
      }
      await batch.commit();
    }
    await deleteDoc(convDoc.ref);
  }

  // 2. Delete submissions
  const subSnap = await getDocs(
    query(collection(db, 'submissions'), where('teamId', '==', teamId))
  );
  for (let i = 0; i < subSnap.docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const s of subSnap.docs.slice(i, i + 400)) {
      batch.delete(s.ref);
    }
    await batch.commit();
  }

  // 3. Delete evaluations
  const evalSnap = await getDocs(
    query(collection(db, 'evaluations'), where('teamId', '==', teamId))
  );
  for (let i = 0; i < evalSnap.docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const e of evalSnap.docs.slice(i, i + 400)) {
      batch.delete(e.ref);
    }
    await batch.commit();
  }

  // 4. Delete leaderboard snapshot & user profile
  await deleteDoc(doc(db, 'leaderboard', teamId)).catch(() => undefined);
  if (captainUserId) {
    await deleteDoc(doc(db, 'users', captainUserId)).catch(() => undefined);
  }

  // 5. Clear winner/runner pointers if this team was selected
  const contestRef = doc(db, 'contests', 'default');
  const contestSnap = await getDoc(contestRef).catch(() => null);
  if (contestSnap?.exists()) {
    const cData = contestSnap.data();
    const contestUpdates: Record<string, unknown> = {};
    if (cData.winnerTeamId === teamId) contestUpdates.winnerTeamId = null;
    if (cData.runnerTeamId === teamId) contestUpdates.runnerTeamId = null;
    if (Object.keys(contestUpdates).length > 0) {
      await updateDoc(contestRef, {
        ...contestUpdates,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  // 6. Delete team document
  await deleteDoc(doc(db, 'teams', teamId));
}
