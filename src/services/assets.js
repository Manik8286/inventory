import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  query,
  orderBy,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { addAuditLog } from './auditLog';

const COL = 'assets';

export async function getAssets() {
  const q = query(collection(db, COL), orderBy('createdAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getAsset(id) {
  const snap = await getDoc(doc(db, COL, id));
  if (!snap.exists()) throw new Error('Asset not found');
  return { id: snap.id, ...snap.data() };
}

export async function createAsset(data, user) {
  const asset = {
    ...data,
    assignedTo: null,
    assignedToName: null,
    assignedAt: null,
    createdBy: user.uid,
    createdByEmail: user.email,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, COL), asset);
  await addAuditLog({
    assetId: ref.id,
    assetName: data.name,
    action: 'created',
    field: null,
    previousValue: null,
    newValue: data.name,
    performedBy: user.uid,
    performedByEmail: user.email,
  });
  return ref.id;
}

export async function updateAsset(id, updates, user, previous) {
  await updateDoc(doc(db, COL, id), { ...updates, updatedAt: serverTimestamp() });
  const changed = Object.keys(updates).filter(
    (k) => !['updatedAt'].includes(k) && String(updates[k]) !== String(previous[k] ?? '')
  );
  for (const field of changed) {
    await addAuditLog({
      assetId: id,
      assetName: updates.name || previous.name,
      action: 'updated',
      field,
      previousValue: String(previous[field] ?? ''),
      newValue: String(updates[field] ?? ''),
      performedBy: user.uid,
      performedByEmail: user.email,
    });
  }
}

export async function assignAsset(id, person, user) {
  const asset = await getAsset(id);
  await updateDoc(doc(db, COL, id), {
    assignedTo: person?.id ?? null,
    assignedToName: person?.name ?? null,
    assignedAt: person ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  });
  await addAuditLog({
    assetId: id,
    assetName: asset.name,
    action: person ? 'assigned' : 'unassigned',
    field: 'assignedTo',
    previousValue: asset.assignedToName ?? null,
    newValue: person?.name ?? null,
    performedBy: user.uid,
    performedByEmail: user.email,
  });
}

export async function deleteAsset(id, user) {
  const asset = await getAsset(id);
  await addAuditLog({
    assetId: id,
    assetName: asset.name,
    action: 'deleted',
    field: null,
    previousValue: asset.name,
    newValue: null,
    performedBy: user.uid,
    performedByEmail: user.email,
  });
  await deleteDoc(doc(db, COL, id));
}

export async function getAssetsByPerson(personId) {
  const q = query(collection(db, COL), where('assignedTo', '==', personId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
