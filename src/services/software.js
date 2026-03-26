import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

export async function getSoftwareInventory(assetId) {
  const snap = await getDoc(doc(db, 'softwareInventory', assetId));
  console.log('softwareInventory exists:', snap.exists(), '| apps count:', snap.exists() ? (snap.data().apps || []).length : 'N/A', '| first item:', snap.exists() && snap.data().apps?.[0]);
  if (!snap.exists()) return [];
  return snap.data().apps || [];
}
