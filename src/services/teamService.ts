import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type { TeamRecord, TeamStatus } from '@/types';
import { tsToIso } from './firestoreHelpers';

export async function fetchTeamById(teamId: string): Promise<TeamRecord | null> {
  const snap = await getDoc(doc(db, 'teams', teamId));
  if (!snap.exists()) return null;
  const d = snap.data();
  return {
    teamId: snap.id,
    teamName: d.teamName || '',
    teamCode: d.teamCode || '',
    collegeName: d.collegeName || '',
    captainUserId: d.captainUserId || '',
    captainEmail: d.captainEmail || '',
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
      captainUserId: d.captainUserId || '',
      captainEmail: d.captainEmail || '',
      status: d.status === 'disabled' ? 'disabled' : 'active',
      createdAt: tsToIso(d.createdAt) || undefined,
      updatedAt: tsToIso(d.updatedAt) || undefined,
    };
  });
}

export async function updateTeamRecord(
  teamId: string,
  updates: Partial<Pick<TeamRecord, 'teamName' | 'collegeName' | 'status' | 'teamCode'>>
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
