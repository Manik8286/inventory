import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

export async function getSettings() {
  const snap = await getDoc(doc(db, 'settings', 'config'));
  return snap.exists() ? snap.data() : {};
}

export async function saveSettings(data) {
  return setDoc(doc(db, 'settings', 'config'), { ...data, updatedAt: serverTimestamp() }, { merge: true });
}

export function generateApiKey() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 48 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export function getFunctionBaseUrl() {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  return `https://us-central1-${projectId}.cloudfunctions.net`;
}
