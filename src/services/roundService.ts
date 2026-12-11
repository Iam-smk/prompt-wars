import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type { RoundRecord, RubricCriterion, RubricRecord } from '@/types';
import { tsToIso } from './firestoreHelpers';
import { slugifyId } from '@/utils/formatters';

export const DEFAULT_RUBRIC_CRITERIA: RubricCriterion[] = [
  {
    id: 'prompt-clarity',
    name: 'Prompt Clarity',
    description: 'Precision, structure, and lack of ambiguity in instructions.',
    maxMarks: 20,
  },
  {
    id: 'creativity',
    name: 'Creativity',
    description: 'Originality of framing, persona design, or problem-solving angle.',
    maxMarks: 20,
  },
  {
    id: 'prompt-engineering',
    name: 'Prompt Engineering Skills',
    description: 'Effective use of constraints, few-shot examples, iteration, or chain-of-thought.',
    maxMarks: 20,
  },
  {
    id: 'output-quality',
    name: 'Output Quality',
    description: 'Coherence, accuracy, depth, and polish of AI responses.',
    maxMarks: 20,
  },
  {
    id: 'task-completion',
    name: 'Task Completion',
    description: 'Degree to which final outputs satisfy all challenge requirements.',
    maxMarks: 20,
  },
];

export async function fetchAllRounds(): Promise<RoundRecord[]> {
  const q = query(collection(db, 'rounds'), orderBy('order', 'asc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      roundId: d.id,
      name: data.name || '',
      description: data.description || '',
      order: Number(data.order || 1),
      status: data.status || 'draft',
      submissionOpen: Boolean(data.submissionOpen),
      maxConversations: Number(data.maxConversations || 5),
      maxAttempts: Number(data.maxAttempts || 1),
      resultsVisibility: data.resultsVisibility || 'hidden',
      startTime: data.startTime || null,
      endTime: data.endTime || null,
      rubricId: data.rubricId || d.id,
      createdAt: tsToIso(data.createdAt) || undefined,
      updatedAt: tsToIso(data.updatedAt) || undefined,
    };
  });
}

export async function fetchRubric(rubricId: string): Promise<RubricRecord | null> {
  const snap = await getDoc(doc(db, 'rubrics', rubricId));
  if (!snap.exists()) return null;
  const d = snap.data();
  const criteria: RubricCriterion[] = Array.isArray(d.criteria) ? d.criteria : [];
  return {
    rubricId: snap.id,
    roundId: d.roundId || snap.id,
    title: d.title || 'Evaluation Rubric',
    criteria,
    totalMaxMarks:
      Number(d.totalMaxMarks) ||
      criteria.reduce((acc, c) => acc + Number(c.maxMarks || 0), 0),
    updatedAt: tsToIso(d.updatedAt) || undefined,
  };
}

export async function saveRoundAndRubric(
  round: Omit<RoundRecord, 'createdAt' | 'updatedAt'>,
  criteria: RubricCriterion[]
): Promise<void> {
  const totalMaxMarks = criteria.reduce((sum, c) => sum + Number(c.maxMarks || 0), 0);
  const rubricId = round.rubricId || round.roundId;

  await setDoc(
    doc(db, 'rubrics', rubricId),
    {
      rubricId,
      roundId: round.roundId,
      title: `${round.name} Rubric`,
      criteria,
      totalMaxMarks,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  await setDoc(
    doc(db, 'rounds', round.roundId),
    {
      ...round,
      rubricId,
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function updateRoundFields(
  roundId: string,
  updates: Partial<RoundRecord>
): Promise<void> {
  await updateDoc(doc(db, 'rounds', roundId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteRound(roundId: string): Promise<void> {
  await deleteDoc(doc(db, 'rounds', roundId));
  await deleteDoc(doc(db, 'rubrics', roundId)).catch(() => undefined);
}

/**
 * Seeds the three initial competition rounds ("Prompt Sprint", "Reverse Prompt", "Prompt Overload")
 * when an admin sets up the competition for the first time.
 */
export async function seedInitialRounds(): Promise<void> {
  const initialRounds: Array<Omit<RoundRecord, 'createdAt' | 'updatedAt'>> = [
    {
      roundId: 'prompt-sprint',
      name: 'Prompt Sprint',
      description:
        'Rapid-fire creative and technical prompting under strict clarity and constraint goals.',
      order: 1,
      status: 'open',
      submissionOpen: true,
      maxConversations: 5,
      maxAttempts: 2,
      resultsVisibility: 'hidden',
      startTime: null,
      endTime: null,
      rubricId: 'prompt-sprint',
    },
    {
      roundId: 'reverse-prompt',
      name: 'Reverse Prompt',
      description:
        'Reconstruct exact system/user prompts capable of reproducing target AI outputs.',
      order: 2,
      status: 'open',
      submissionOpen: true,
      maxConversations: 5,
      maxAttempts: 2,
      resultsVisibility: 'hidden',
      startTime: null,
      endTime: null,
      rubricId: 'reverse-prompt',
    },
    {
      roundId: 'prompt-overload',
      name: 'Prompt Overload',
      description:
        'Multi-turn complex workflow synthesis combining reasoning, formatting, and edge-case control.',
      order: 3,
      status: 'draft',
      submissionOpen: false,
      maxConversations: 8,
      maxAttempts: 1,
      resultsVisibility: 'hidden',
      startTime: null,
      endTime: null,
      rubricId: 'prompt-overload',
    },
  ];

  for (const r of initialRounds) {
    await saveRoundAndRubric(r, DEFAULT_RUBRIC_CRITERIA);
  }

  await setDoc(
    doc(db, 'contests', 'default'),
    {
      title: 'PROMPT WARS',
      tagline: 'Intercollegiate AI Prompt Engineering Arena',
      publicLeaderboardEnabled: false,
      allowSelfRegistration: true,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function makeNewRoundId(name: string): string {
  const base = slugifyId(name) || 'round';
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base}-${rand}`;
}
