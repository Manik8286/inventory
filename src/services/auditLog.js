import {
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';

const COL = 'auditLogs';

export async function addAuditLog(data) {
  return addDoc(collection(db, COL), {
    ...data,
    performedAt: serverTimestamp(),
  });
}

export async function getAuditLogs(count = 200) {
  const q = query(collection(db, COL), orderBy('performedAt', 'desc'), limit(count));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getAssetAuditLogs(assetId) {
  const q = query(
    collection(db, COL),
    where('assetId', '==', assetId),
    orderBy('performedAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
