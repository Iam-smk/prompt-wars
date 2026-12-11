import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/firebase/config';
import type { ContestSettings } from '@/types';
import { tsToIso } from './firestoreHelpers';

const DEFAULT_SETTINGS: ContestSettings = {
  title: 'PROMPT WARS',
  tagline: 'Intercollegiate AI Prompt Engineering Arena',
  publicLeaderboardEnabled: false,
  allowSelfRegistration: true,
};

export async function fetchContestSettings(): Promise<ContestSettings> {
  try {
    const snap = await getDoc(doc(db, 'contests', 'default'));
    if (!snap.exists()) return DEFAULT_SETTINGS;
    const d = snap.data();
    return {
      title: d.title || DEFAULT_SETTINGS.title,
      tagline: d.tagline || DEFAULT_SETTINGS.tagline,
      publicLeaderboardEnabled: Boolean(d.publicLeaderboardEnabled),
      allowSelfRegistration: d.allowSelfRegistration !== false,
      updatedAt: tsToIso(d.updatedAt) || undefined,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function updateContestSettings(
  settings: Partial<ContestSettings>
): Promise<void> {
  await setDoc(
    doc(db, 'contests', 'default'),
    {
      ...settings,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
