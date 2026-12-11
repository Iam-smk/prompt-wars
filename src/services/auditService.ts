import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type { AuditLogRecord } from '@/types';
import { tsToIso } from './firestoreHelpers';

export async function recordAuditLog(params: {
  action: string;
  actorUid: string;
  actorEmail: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<void> {
  await addDoc(collection(db, 'auditLogs'), {
    ...params,
    timestamp: serverTimestamp(),
  });
}

export async function fetchRecentAuditLogs(maxLogs = 50): Promise<AuditLogRecord[]> {
  const q = query(
    collection(db, 'auditLogs'),
    orderBy('timestamp', 'desc'),
    limit(maxLogs)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      logId: d.id,
      action: data.action || '',
      actorUid: data.actorUid || '',
      actorEmail: data.actorEmail || '',
      targetType: data.targetType || '',
      targetId: data.targetId || '',
      details: data.details || '',
      timestamp: tsToIso(data.timestamp) || undefined,
    };
  });
}
