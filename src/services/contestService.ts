import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/firebase/config';
import type { ContestSettings } from '@/types';
import { tsToIso } from './firestoreHelpers';

const DEFAULT_SETTINGS: ContestSettings = {
  eventId: 'prompt-wars',
  eventName: 'PROMPT WARS',
  organizer: 'DEXUS',
  title: 'PROMPT WARS',
  tagline: 'Intercollegiate AI Prompt Engineering Arena',
  publicLeaderboardEnabled: false,
  allowSelfRegistration: true,
  winnerTeamId: null,
  runnerTeamId: null,
  winnerConfirmedAt: null,
};

export async function fetchContestSettings(): Promise<ContestSettings> {
  try {
    const snap = await getDoc(doc(db, 'contests', 'default'));
    if (!snap.exists()) return DEFAULT_SETTINGS;
    const d = snap.data();
    return {
      eventId: typeof d.eventId === 'string' && d.eventId.trim() ? d.eventId.trim() : DEFAULT_SETTINGS.eventId,
      eventName:
        typeof d.eventName === 'string' && d.eventName.trim()
          ? d.eventName.trim()
          : d.title || DEFAULT_SETTINGS.eventName,
      organizer:
        typeof d.organizer === 'string' && d.organizer.trim()
          ? d.organizer.trim()
          : DEFAULT_SETTINGS.organizer,
      title: d.title || DEFAULT_SETTINGS.title,
      tagline: d.tagline || DEFAULT_SETTINGS.tagline,
      publicLeaderboardEnabled: Boolean(d.publicLeaderboardEnabled),
      allowSelfRegistration: d.allowSelfRegistration !== false,
      winnerTeamId: typeof d.winnerTeamId === 'string' ? d.winnerTeamId : null,
      runnerTeamId: typeof d.runnerTeamId === 'string' ? d.runnerTeamId : null,
      winnerConfirmedAt:
        typeof d.winnerConfirmedAt === 'string' ? d.winnerConfirmedAt : null,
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
