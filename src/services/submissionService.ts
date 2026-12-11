import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type {
  ConversationRecord,
  DraftConversationItem,
  MessageRecord,
  SubmissionRecord,
  SubmissionStatus,
} from '@/types';
import { tsToIso } from './firestoreHelpers';
import { sha256Hex } from '@/utils/formatters';

export function makeSubmissionId(teamId: string, roundId: string): string {
  return `${teamId}_${roundId}`;
}

export async function checkUrlDuplicateStatus(url: string): Promise<boolean> {
  if (!url.trim()) return false;
  try {
    const hash = await sha256Hex(url);
    const snap = await getDoc(doc(db, 'urlRegistry', hash));
    return snap.exists() && Number(snap.data().count || 0) > 0;
  } catch {
    return false;
  }
}

async function registerUrlHash(url: string): Promise<string> {
  if (!url.trim()) return '';
  const hash = await sha256Hex(url);
  await setDoc(
    doc(db, 'urlRegistry', hash),
    {
      urlHash: hash,
      count: increment(1),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return hash;
}

function mapSubmissionDoc(docSnap: { id: string; data: () => Record<string, unknown> }): SubmissionRecord {
  const d = docSnap.data();
  return {
    submissionId: docSnap.id,
    teamId: String(d.teamId || ''),
    teamName: String(d.teamName || ''),
    roundId: String(d.roundId || ''),
    roundName: String(d.roundName || ''),
    status: (d.status as SubmissionStatus) || 'draft',
    conversationCount: Number(d.conversationCount || 0),
    promptCount: Number(d.promptCount || 0),
    outputCount: Number(d.outputCount || 0),
    attemptCount: Number(d.attemptCount || 0),
    conversationOrder: Array.isArray(d.conversationOrder)
      ? (d.conversationOrder as string[])
      : [],
    submittedAt: tsToIso(d.submittedAt),
    evaluatedAt: tsToIso(d.evaluatedAt),
    reopenedAt: tsToIso(d.reopenedAt),
    createdAt: tsToIso(d.createdAt) || undefined,
    updatedAt: tsToIso(d.updatedAt) || undefined,
  };
}

function mapConversationDoc(docSnap: { id: string; data: () => Record<string, unknown> }): ConversationRecord {
  const d = docSnap.data();
  return {
    conversationId: docSnap.id,
    submissionId: String(d.submissionId || ''),
    teamId: String(d.teamId || ''),
    roundId: String(d.roundId || ''),
    originalUrl: String(d.originalUrl || ''),
    normalizedUrlHash: String(d.normalizedUrlHash || ''),
    conversationTitle: String(d.conversationTitle || 'Untitled Conversation'),
    sourceType: d.sourceType === 'manual_paste' ? 'manual_paste' : 'chatgpt_share',
    extractionStatus: (d.extractionStatus as ConversationRecord['extractionStatus']) || 'extracted',
    parserStrategy: typeof d.parserStrategy === 'string' ? d.parserStrategy : undefined,
    warnings: Array.isArray(d.warnings) ? (d.warnings as string[]) : [],
    orderIndex: Number(d.orderIndex || 0),
    messageCount: Number(d.messageCount || 0),
    promptCount: Number(d.promptCount || 0),
    outputCount: Number(d.outputCount || 0),
    createdAt: tsToIso(d.createdAt) || undefined,
  };
}

function mapMessageDoc(docSnap: { id: string; data: () => Record<string, unknown> }): MessageRecord {
  const d = docSnap.data();
  return {
    messageId: docSnap.id,
    conversationId: String(d.conversationId || ''),
    submissionId: String(d.submissionId || ''),
    teamId: String(d.teamId || ''),
    sequenceNumber: Number(d.sequenceNumber || 0),
    role: d.role === 'assistant' ? 'assistant' : 'user',
    content: String(d.content || ''),
    createdAt: typeof d.createdAt === 'string' ? d.createdAt : tsToIso(d.createdAt),
    modelSlug: typeof d.modelSlug === 'string' ? d.modelSlug : null,
    associatedPromptSequence:
      typeof d.associatedPromptSequence === 'number' ? d.associatedPromptSequence : null,
    associatedPromptId: typeof d.associatedPromptId === 'string' ? d.associatedPromptId : null,
  };
}

export async function fetchSubmissionById(
  submissionId: string
): Promise<SubmissionRecord | null> {
  const snap = await getDoc(doc(db, 'submissions', submissionId));
  if (!snap.exists()) return null;
  return mapSubmissionDoc(snap);
}

export async function fetchTeamSubmissions(teamId: string): Promise<SubmissionRecord[]> {
  const q = query(
    collection(db, 'submissions'),
    where('teamId', '==', teamId),
    orderBy('submittedAt', 'desc')
  );
  // Fallback without index if draft submissions lack submittedAt
  try {
    const snap = await getDocs(q);
    return snap.docs.map(mapSubmissionDoc);
  } catch {
    const qSimple = query(collection(db, 'submissions'), where('teamId', '==', teamId));
    const snap = await getDocs(qSimple);
    return snap.docs.map(mapSubmissionDoc);
  }
}

export async function fetchAllSubmissions(): Promise<SubmissionRecord[]> {
  const snap = await getDocs(collection(db, 'submissions'));
  return snap.docs.map(mapSubmissionDoc);
}

export async function fetchSubmissionConversations(
  submissionId: string,
  teamId?: string
): Promise<ConversationRecord[]> {
  const baseCol = collection(db, 'conversations');
  const q = teamId
    ? query(baseCol, where('submissionId', '==', submissionId), where('teamId', '==', teamId))
    : query(baseCol, where('submissionId', '==', submissionId));
  const snap = await getDocs(q);
  return snap.docs
    .map(mapConversationDoc)
    .sort((a, b) => a.orderIndex - b.orderIndex);
}

export async function fetchAllConversationsMetadata(): Promise<ConversationRecord[]> {
  const snap = await getDocs(collection(db, 'conversations'));
  return snap.docs.map(mapConversationDoc);
}

/**
 * Paginated fetch for messages inside a single conversation.
 */
export async function fetchConversationMessagesPage(
  conversationId: string,
  pageSize = 30,
  cursor?: QueryDocumentSnapshot | null
): Promise<{
  messages: MessageRecord[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}> {
  const baseCol = collection(db, 'conversations', conversationId, 'messages');
  const q = cursor
    ? query(baseCol, orderBy('sequenceNumber', 'asc'), startAfter(cursor), limit(pageSize + 1))
    : query(baseCol, orderBy('sequenceNumber', 'asc'), limit(pageSize + 1));

  const snap = await getDocs(q);
  const docs = snap.docs;
  const hasMore = docs.length > pageSize;
  const sliced = hasMore ? docs.slice(0, pageSize) : docs;

  return {
    messages: sliced.map(mapMessageDoc),
    lastDoc: sliced.length > 0 ? sliced[sliced.length - 1] : null,
    hasMore,
  };
}

export async function fetchAllConversationMessages(
  conversationId: string
): Promise<MessageRecord[]> {
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('sequenceNumber', 'asc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(mapMessageDoc);
}

async function deleteExistingSubmissionConversations(
  submissionId: string,
  teamId?: string
): Promise<void> {
  const existingConvs = await fetchSubmissionConversations(submissionId, teamId);
  for (const conv of existingConvs) {
    const msgs = await fetchAllConversationMessages(conv.conversationId);
    for (let i = 0; i < msgs.length; i += 400) {
      const batch = writeBatch(db);
      for (const m of msgs.slice(i, i + 400)) {
        batch.delete(doc(db, 'conversations', conv.conversationId, 'messages', m.messageId));
      }
      await batch.commit();
    }
    const convBatch = writeBatch(db);
    convBatch.delete(doc(db, 'conversations', conv.conversationId));
    await convBatch.commit();
  }
}

/**
 * Saves or finalizes a team's submission with multiple separate conversations and per-message docs.
 */
export async function saveTeamRoundSubmission(params: {
  teamId: string;
  teamName: string;
  roundId: string;
  roundName: string;
  items: DraftConversationItem[];
  finalize: boolean;
}): Promise<SubmissionRecord> {
  const { teamId, teamName, roundId, roundName, items, finalize } = params;
  const submissionId = makeSubmissionId(teamId, roundId);
  const existing = await fetchSubmissionById(submissionId).catch(() => null);

  const nextStatus: SubmissionStatus = finalize ? 'submitted' : 'draft';
  const nextAttemptCount = finalize
    ? (existing?.attemptCount || 0) + 1
    : existing?.attemptCount || 0;

  const totalPrompts = items.reduce((acc, item) => acc + item.promptCount, 0);
  const totalOutputs = items.reduce((acc, item) => acc + item.outputCount, 0);

  // Create/update parent submission document first in draft state so child conversation rules pass
  const submissionRef = doc(db, 'submissions', submissionId);
  const parentPayload: Record<string, unknown> = {
    submissionId,
    teamId,
    teamName,
    roundId,
    roundName,
    status: existing?.status === 'reopened' ? 'reopened' : 'draft',
    conversationCount: items.length,
    promptCount: totalPrompts,
    outputCount: totalOutputs,
    attemptCount: existing?.attemptCount || 0,
    conversationOrder: [],
    updatedAt: serverTimestamp(),
  };
  if (!existing) {
    parentPayload.createdAt = serverTimestamp();
  }
  await setDoc(submissionRef, parentPayload, { merge: true });

  // Replace previous draft/reopened conversations cleanly
  await deleteExistingSubmissionConversations(submissionId, teamId);

  const conversationIds: string[] = [];

  for (let idx = 0; idx < items.length; idx += 1) {
    const item = items[idx];
    const convRef = doc(collection(db, 'conversations'));
    const conversationId = convRef.id;
    conversationIds.push(conversationId);

    const urlHash = item.originalUrl
      ? await registerUrlHash(item.originalUrl).catch(() => '')
      : '';

    const extractionStatus =
      item.warnings.length > 0
        ? 'warning'
        : item.sourceType === 'manual_paste'
        ? 'manual'
        : 'extracted';

    await setDoc(convRef, {
      conversationId,
      submissionId,
      teamId,
      roundId,
      originalUrl: item.originalUrl || '',
      normalizedUrlHash: urlHash,
      conversationTitle: item.title || `Conversation ${idx + 1}`,
      sourceType: item.sourceType,
      extractionStatus,
      parserStrategy: item.parserStrategy || 'manual',
      warnings: Array.isArray(item.warnings) ? item.warnings : [],
      orderIndex: idx,
      messageCount: item.messages.length,
      promptCount: item.promptCount,
      outputCount: item.outputCount,
      createdAt: serverTimestamp(),
    });

    // Write each message as an individual document inside conversations/{id}/messages
    const promptIdBySequence = new Map<number, string>();
    const preparedMessages = item.messages.map((m) => {
      const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'));
      if (m.role === 'user') {
        promptIdBySequence.set(m.sequenceNumber, msgRef.id);
      }
      const associatedPromptId =
        m.role === 'assistant' && m.associatedPromptSequence
          ? promptIdBySequence.get(m.associatedPromptSequence) || null
          : null;

      return {
        ref: msgRef,
        data: {
          messageId: msgRef.id,
          conversationId,
          submissionId,
          teamId,
          sequenceNumber: m.sequenceNumber,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt || null,
          modelSlug: m.modelSlug || null,
          associatedPromptSequence: m.associatedPromptSequence ?? null,
          associatedPromptId,
        },
      };
    });

    for (let i = 0; i < preparedMessages.length; i += 400) {
      const batch = writeBatch(db);
      for (const entry of preparedMessages.slice(i, i + 400)) {
        batch.set(entry.ref, entry.data);
      }
      await batch.commit();
    }
  }

  // Finalize submission state & lock if finalize === true
  const finalPayload: Record<string, unknown> = {
    status: nextStatus,
    conversationCount: items.length,
    promptCount: totalPrompts,
    outputCount: totalOutputs,
    attemptCount: nextAttemptCount,
    conversationOrder: conversationIds,
    updatedAt: serverTimestamp(),
  };

  if (finalize) {
    finalPayload.submittedAt = serverTimestamp();
  }

  await updateDoc(submissionRef, finalPayload);

  const saved = await fetchSubmissionById(submissionId);
  return saved!;
}

export async function reopenSubmissionByAdmin(submissionId: string): Promise<void> {
  await updateDoc(doc(db, 'submissions', submissionId), {
    status: 'reopened',
    reopenedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}
