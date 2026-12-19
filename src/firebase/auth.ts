import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  collection,
} from 'firebase/firestore';
import { auth, db, getSecondaryAuth } from './config';
import type { ParticipantDetail, TeamParticipants, TeamRecord, UserProfile } from '@/types';
import { generateTeamCode } from '@/utils/formatters';
import { findLotIdentity } from '@/data/lotIdentities';

export async function loginWithEmail(email: string, password: string) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function logoutUser() {
  await firebaseSignOut(auth);
}

/**
 * Registers a new Team participant account and creates its isolated team document.
 * Firestore rules strictly enforce role === 'team' on client-side creation.
 */
export async function registerTeamAccount(params: {
  email: string;
  password: string;
  teamName: string;
  collegeName: string;
  captainName: string;
  participants?: Partial<TeamParticipants>;
}): Promise<{ user: UserProfile; team: TeamRecord }> {
  const cred = await createUserWithEmailAndPassword(
    auth,
    params.email.trim(),
    params.password
  );
  const uid = cred.user.uid;
  await updateProfile(cred.user, { displayName: params.captainName.trim() });

  const teamRef = doc(collection(db, 'teams'));
  const teamId = teamRef.id;
  const teamCode = generateTeamCode(params.teamName);
  const logoId = findLotIdentity(params.teamName)?.id || '';
  const participants: TeamParticipants = {
    participant1: (params.participants?.participant1 || params.captainName).trim(),
    participant2: (params.participants?.participant2 || '').trim(),
    participant3: (params.participants?.participant3 || '').trim(),
  };

  const teamData = {
    teamId,
    teamName: params.teamName.trim(),
    teamCode,
    collegeName: params.collegeName.trim(),
    logoId,
    captainUserId: uid,
    captainEmail: params.email.trim(),
    participants,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const userData = {
    uid,
    email: params.email.trim(),
    displayName: params.captainName.trim(),
    role: 'team' as const,
    teamId,
    disabled: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Write user doc first so team rules can verify user membership if needed
  await setDoc(doc(db, 'users', uid), userData);
  await setDoc(teamRef, teamData);

  return {
    user: {
      uid,
      email: userData.email,
      displayName: userData.displayName,
      role: 'team',
      teamId,
      disabled: false,
    },
    team: {
      teamId,
      teamName: teamData.teamName,
      teamCode,
      collegeName: teamData.collegeName,
      captainUserId: uid,
      captainEmail: teamData.captainEmail,
      participants,
      status: 'active',
    },
  };
}

/**
 * Admin-only helper: provisions a new Team Auth account + Firestore Team + User docs
 * without interrupting the Admin's own signed-in session.
 */
export async function adminProvisionTeamAccount(params: {
  email: string;
  password: string;
  teamName: string;
  collegeName: string;
  captainName: string;
  teamCode?: string;
  customTeamId?: string;
  programme?: string;
  logoId?: string;
  participants?: Partial<TeamParticipants>;
  participantDetails?: ParticipantDetail[];
}): Promise<TeamRecord> {
  const customId = params.customTeamId?.trim();
  if (customId) {
    const existingSnap = await getDoc(doc(db, 'teams', customId));
    if (existingSnap.exists()) {
      throw new Error(`Team ID "${customId}" already exists in Firestore.`);
    }
  }

  const secondaryAuth = getSecondaryAuth();
  let uid = '';
  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      params.email.trim(),
      params.password
    );
    uid = cred.user.uid;
    await updateProfile(cred.user, { displayName: params.captainName.trim() });
  } finally {
    await firebaseSignOut(secondaryAuth).catch(() => undefined);
  }

  const teamRef = customId ? doc(db, 'teams', customId) : doc(collection(db, 'teams'));
  const teamId = teamRef.id;
  const teamCode = params.teamCode?.trim() || generateTeamCode(params.teamName);
  const logoId =
    params.logoId?.trim() || findLotIdentity(params.teamName)?.id || '';
  const participants: TeamParticipants = {
    participant1: (params.participants?.participant1 || params.captainName).trim(),
    participant2: (params.participants?.participant2 || '').trim(),
    participant3: (params.participants?.participant3 || '').trim(),
  };

  await setDoc(doc(db, 'users', uid), {
    uid,
    email: params.email.trim(),
    displayName: params.captainName.trim(),
    role: 'team',
    teamId,
    disabled: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const teamPayload: Record<string, unknown> = {
    teamId,
    teamName: params.teamName.trim(),
    teamCode,
    collegeName: params.collegeName.trim(),
    logoId,
    captainUserId: uid,
    captainEmail: params.email.trim(),
    participants,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.programme?.trim()) {
    teamPayload.programme = params.programme.trim();
  }
  if (params.participantDetails && params.participantDetails.length > 0) {
    teamPayload.participantDetails = params.participantDetails;
  }

  await setDoc(teamRef, teamPayload);

  return {
    teamId,
    teamName: params.teamName.trim(),
    teamCode,
    collegeName: params.collegeName.trim(),
    programme: params.programme?.trim(),
    logoId: logoId || undefined,
    captainUserId: uid,
    captainEmail: params.email.trim(),
    participants,
    participantDetails: params.participantDetails,
    status: 'active',
  };
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const d = snap.data();
  return {
    uid: d.uid || uid,
    email: d.email || '',
    displayName: d.displayName || '',
    role: d.role === 'admin' ? 'admin' : 'team',
    teamId: d.teamId,
    disabled: Boolean(d.disabled),
  };
}
