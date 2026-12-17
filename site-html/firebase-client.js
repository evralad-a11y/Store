import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

export const FIREBASE_CONFIG = {
  projectId: 'responsive-aviary-dvg3r',
  appId: '1:856994387790:web:45d7abcd65b75de4b7301f',
  apiKey: 'AIzaSyAFTXUqWPLhTlAhXbMYroC4bjehwASFZ1U',
  authDomain: 'responsive-aviary-dvg3r.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-e0379941-32ea-4024-b06c-d6a8594afa44',
  storageBucket: 'responsive-aviary-dvg3r.firebasestorage.app',
  messagingSenderId: '856994387790',
  measurementId: '',
  oAuthClientId: '856994387790-6g8tvocg4lsr1dkqbvl2ib9him722urt.apps.googleusercontent.com',
  recaptchaSiteKey: '',
};

export const ADMIN_EMAIL = 'evralad@gmail.com';

export const APP_CATEGORIES = [
  'Jeux',
  'Productivité',
  'Utilitaires',
  'Musique & Audio',
  'Sécurité',
  'Réseaux Sociaux',
  'Photographie',
];

export const ICON_THEMES = ['emerald', 'cobalt', 'amber', 'slate', 'indigo', 'rose'];

const firebaseApp = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp, FIREBASE_CONFIG.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Impossible de joindre Firebase Firestore. Vérifiez la configuration.');
    }
  }
}

export function translateFirebaseAuthError(err) {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code || '') : '';
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'auth/email-already-in-use' || rawMessage.includes('email-already-in-use')) {
    return {
      message: 'Un compte existe déjà avec cette adresse e-mail. Cliquez sur « Se connecter ».',
      suggestLoginTab: true,
    };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    rawMessage.includes('invalid-credential') ||
    rawMessage.includes('wrong-password') ||
    rawMessage.includes('user-not-found')
  ) {
    return { message: 'Adresse e-mail ou mot de passe incorrect.' };
  }
  if (code === 'auth/invalid-email' || rawMessage.includes('invalid-email')) {
    return { message: 'Veuillez saisir une adresse e-mail valide.' };
  }
  if (code === 'auth/weak-password' || rawMessage.includes('weak-password')) {
    return { message: 'Le mot de passe doit contenir au moins 6 caractères.' };
  }
  if (code === 'auth/operation-not-allowed' || rawMessage.includes('operation-not-allowed')) {
    return {
      message:
        'L’inscription par e-mail n’est pas encore activée dans Firebase Console. Utilisez le bouton Google ci-dessous.',
      suggestGoogle: true,
    };
  }
  if (code === 'auth/unauthorized-domain' || rawMessage.includes('unauthorized-domain')) {
    return {
      message:
        'Ce nom de domaine doit être ajouté aux domaines autorisés dans Firebase Authentication (Paramètres > Domaines autorisés).',
    };
  }
  if (code === 'auth/too-many-requests' || rawMessage.includes('too-many-requests')) {
    return {
      message: 'Trop de tentatives. Patientez quelques instants ou utilisez Google.',
      suggestGoogle: true,
    };
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return {
      message:
        'La fenêtre Google a été bloquée par votre navigateur. Autorisez les pop-ups pour ce site et réessayez.',
    };
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    rawMessage.includes('popup-closed-by-user')
  ) {
    return { message: 'Connexion annulée avant la fin.' };
  }
  if (code === 'auth/network-request-failed' || rawMessage.includes('network-request-failed')) {
    return {
      message: 'Connexion réseau impossible. Vérifiez votre accès internet et réessayez.',
    };
  }
  return {
    message: 'Impossible de finaliser l’authentification. Vérifiez vos informations ou utilisez Google.',
    suggestGoogle: true,
  };
}

export function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function toMillis(val) {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export function formatDownloads(count) {
  const n = Number(count || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.0', '')} M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.0', '')} k`;
  return String(n);
}

export function formatFileSize(mb) {
  const n = Number(mb || 0);
  if (n < 1) return `${Math.round(n * 1024)} Ko`;
  return `${n.toFixed(1).replace('.0', '')} Mo`;
}

export function computeRankScore(app) {
  const priorMean = 4.1;
  const priorWeight = 12;
  const bayesianRating =
    (app.averageRating * app.ratingCount + priorMean * priorWeight) /
    (app.ratingCount + priorWeight);
  const downloadFactor = Math.log10(Math.max(1, app.downloadsCount) + 1) * 0.42;
  return Number((bayesianRating + downloadFactor).toFixed(4));
}

export function filterAndSortApps(apps, options = {}) {
  const {
    query: searchText = '',
    category = 'Toutes',
    sortBy = 'top',
    includeUnpublished = false,
  } = options;
  const normalizedQuery = searchText.trim().toLowerCase();

  const byCategoryRank = new Map();
  for (const cat of APP_CATEGORIES) {
    const catApps = apps
      .filter((a) => (includeUnpublished || a.published) && a.category === cat)
      .sort((a, b) => computeRankScore(b) - computeRankScore(a));
    catApps.forEach((app, idx) => byCategoryRank.set(app.id, idx + 1));
  }

  const filtered = apps.filter((app) => {
    if (!includeUnpublished && !app.published) return false;
    if (category !== 'Toutes' && app.category !== category) return false;
    if (!normalizedQuery) return true;
    return (
      app.name.toLowerCase().includes(normalizedQuery) ||
      app.developer.toLowerCase().includes(normalizedQuery) ||
      app.packageName.toLowerCase().includes(normalizedQuery) ||
      app.tagline.toLowerCase().includes(normalizedQuery) ||
      app.category.toLowerCase().includes(normalizedQuery)
    );
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === 'rating') {
      if (b.averageRating !== a.averageRating) return b.averageRating - a.averageRating;
      return b.ratingCount - a.ratingCount;
    }
    if (sortBy === 'downloads') return b.downloadsCount - a.downloadsCount;
    if (sortBy === 'recent') return b.updatedAtMs - a.updatedAtMs;
    return computeRankScore(b) - computeRankScore(a);
  });

  return sorted.map((app) => ({
    ...app,
    categoryRank: byCategoryRank.get(app.id) ?? 1,
  }));
}

export function computeUpdatedRatingStats(current, previousUserScore, newScore) {
  const clampedNew = Math.max(1, Math.min(5, Math.round(newScore)));
  let nextSum = current.ratingSum;
  let nextCount = current.ratingCount;

  if (previousUserScore !== null && previousUserScore >= 1 && previousUserScore <= 5) {
    nextSum = Math.max(0, current.ratingSum - previousUserScore + clampedNew);
  } else {
    nextSum = current.ratingSum + clampedNew;
    nextCount = current.ratingCount + 1;
  }

  const averageRating = nextCount > 0 ? Number((nextSum / nextCount).toFixed(2)) : 0;
  return { ratingSum: nextSum, ratingCount: nextCount, averageRating };
}

export function computeRatingDistribution(averageRating, ratingCount) {
  if (ratingCount <= 0) {
    return [5, 4, 3, 2, 1].map((stars) => ({ stars, percentage: 0 }));
  }
  const clampedAvg = Math.max(1, Math.min(5, averageRating));
  const rawWeights = [5, 4, 3, 2, 1].map((star) => {
    const dist = Math.abs(star - clampedAvg);
    return { stars: star, weight: Math.exp(-dist * dist * 1.45) };
  });
  const total = rawWeights.reduce((sum, item) => sum + item.weight, 0);
  return rawWeights.map((item) => ({
    stars: item.stars,
    percentage: Math.round((item.weight / total) * 100),
  }));
}

export function sanitizeApkFileName(name) {
  const cleaned = String(name || 'application')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  return cleaned.toLowerCase().endsWith('.apk') ? cleaned : `${cleaned || 'application'}.apk`;
}

export function generatePackageName(appName, developer = 'appstorepro') {
  const cleanSeg = (raw, fallback) => {
    const cleaned = String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!cleaned) return fallback;
    return /^[a-z]/.test(cleaned) ? cleaned : `a_${cleaned}`;
  };
  return `com.${cleanSeg(developer, 'appstorepro').slice(0, 24)}.${cleanSeg(appName, 'mobileapp').slice(0, 32)}`;
}

export function generateDeterministicSha256(seed) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const block = `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
  return block.repeat(4).slice(0, 64);
}

export function buildSafeDocId(raw) {
  return String(raw || 'item')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';
}

export {
  collection,
  createUserWithEmailAndPassword,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onAuthStateChanged,
  onSnapshot,
  orderBy,
  query,
  sendEmailVerification,
  serverTimestamp,
  setDoc,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateDoc,
  updateProfile,
  where,
  writeBatch,
};
