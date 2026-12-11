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
import type { TeamRecord, UserProfile } from '@/types';
import { generateTeamCode } from '@/utils/formatters';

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

  const teamData = {
    teamId,
    teamName: params.teamName.trim(),
    teamCode,
    collegeName: params.collegeName.trim(),
    captainUserId: uid,
    captainEmail: params.email.trim(),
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
}): Promise<TeamRecord> {
  const secondaryAuth = getSecondaryAuth();
  const cred = await createUserWithEmailAndPassword(
    secondaryAuth,
    params.email.trim(),
    params.password
  );
  const uid = cred.user.uid;
  await updateProfile(cred.user, { displayName: params.captainName.trim() });
  await firebaseSignOut(secondaryAuth);

  const teamRef = doc(collection(db, 'teams'));
  const teamId = teamRef.id;
  const teamCode = params.teamCode?.trim() || generateTeamCode(params.teamName);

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

  await setDoc(teamRef, {
    teamId,
    teamName: params.teamName.trim(),
    teamCode,
    collegeName: params.collegeName.trim(),
    captainUserId: uid,
    captainEmail: params.email.trim(),
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    teamId,
    teamName: params.teamName.trim(),
    teamCode,
    collegeName: params.collegeName.trim(),
    captainUserId: uid,
    captainEmail: params.email.trim(),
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
