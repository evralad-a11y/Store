import type { AppCategory, AppFormPayload, MobileApp, SortOption } from '../types/app';
import { APP_CATEGORIES, ICON_THEMES } from '../types/app';

export const PACKAGE_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
export const APK_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.apk$/;
export const SHA256_REGEX = /^[a-fA-F0-9]{64}$/;

/**
 * Computes a deterministic composite ranking score combining Bayesian rating
 * and logarithmic download volume so newly published quality apps rank fairly.
 */
export function computeRankScore(app: Pick<MobileApp, 'averageRating' | 'ratingCount' | 'downloadsCount'>): number {
  const priorMean = 4.1;
  const priorWeight = 12;
  const bayesianRating =
    (app.averageRating * app.ratingCount + priorMean * priorWeight) /
    (app.ratingCount + priorWeight);
  const downloadFactor = Math.log10(Math.max(1, app.downloadsCount) + 1) * 0.42;
  return Number((bayesianRating + downloadFactor).toFixed(4));
}

export interface RankedApp extends MobileApp {
  categoryRank: number;
}

export function filterAndSortApps(
  apps: MobileApp[],
  options: {
    query?: string;
    category?: AppCategory | 'Toutes';
    sortBy?: SortOption;
    includeUnpublished?: boolean;
  } = {}
): RankedApp[] {
  const {
    query = '',
    category = 'Toutes',
    sortBy = 'top',
    includeUnpublished = false,
  } = options;

  const normalizedQuery = query.trim().toLowerCase();

  // Group by category first to compute accurate per-category ranks
  const byCategoryRank = new Map<string, number>();
  for (const cat of APP_CATEGORIES) {
    const catApps = apps
      .filter((a) => (includeUnpublished || a.published) && a.category === cat)
      .sort((a, b) => computeRankScore(b) - computeRankScore(a));
    catApps.forEach((app, idx) => {
      byCategoryRank.set(app.id, idx + 1);
    });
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
    if (sortBy === 'downloads') {
      return b.downloadsCount - a.downloadsCount;
    }
    if (sortBy === 'recent') {
      return b.updatedAtMs - a.updatedAtMs;
    }
    // 'top'
    return computeRankScore(b) - computeRankScore(a);
  });

  return sorted.map((app) => ({
    ...app,
    categoryRank: byCategoryRank.get(app.id) ?? 1,
  }));
}

export function computeUpdatedRatingStats(
  current: { ratingSum: number; ratingCount: number },
  previousUserScore: number | null,
  newScore: number
): { ratingSum: number; ratingCount: number; averageRating: number } {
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
  return {
    ratingSum: nextSum,
    ratingCount: nextCount,
    averageRating,
  };
}

export function formatDownloads(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace('.0', '')} M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace('.0', '')} k`;
  }
  return String(count);
}

export function formatFileSize(mb: number): string {
  if (mb < 1) {
    return `${Math.round(mb * 1024)} Ko`;
  }
  return `${mb.toFixed(1).replace('.0', '')} Mo`;
}

export function validateAppInput(payload: Partial<AppFormPayload>): string[] {
  const errors: string[] = [];
  const name = (payload.name ?? '').trim();
  const developer = (payload.developer ?? '').trim();
  const packageName = (payload.packageName ?? '').trim();
  const tagline = (payload.tagline ?? '').trim();
  const description = (payload.description ?? '').trim();
  const version = (payload.version ?? '').trim();
  const minAndroid = (payload.minAndroid ?? '').trim();
  const apkFileName = (payload.apkFileName ?? '').trim();
  const apkUrl = (payload.apkUrl ?? '').trim();
  const sha256 = (payload.sha256 ?? '').trim();

  if (!name || name.length > 80) errors.push('Le nom doit contenir entre 1 et 80 caractères.');
  if (!developer || developer.length > 80) errors.push('Le développeur doit contenir entre 1 et 80 caractères.');
  if (!PACKAGE_NAME_REGEX.test(packageName) || packageName.length > 120) {
    errors.push('Identifiant de package invalide (ex. com.studio.monapp).');
  }
  if (!payload.category || !APP_CATEGORIES.includes(payload.category)) {
    errors.push('Catégorie invalide.');
  }
  if (!tagline || tagline.length > 140) errors.push('Le slogan doit contenir entre 1 et 140 caractères.');
  if (!description || description.length > 4000) errors.push('La description est requise (max 4000 caractères).');
  if (!version || version.length > 32) errors.push('La version est requise (max 32 caractères).');
  if (!minAndroid || minAndroid.length > 32) errors.push('La version Android minimale est requise.');
  if (!APK_FILENAME_REGEX.test(apkFileName) || apkFileName.length > 160) {
    errors.push('Le nom du fichier APK doit se terminer par .apk sans espaces.');
  }
  if (!apkUrl || apkUrl.length > 500) errors.push('Le lien ou fichier APK est requis.');
  if (typeof payload.fileSizeMb !== 'number' || payload.fileSizeMb <= 0 || payload.fileSizeMb > 4096) {
    errors.push('La taille du fichier APK doit être comprise entre 0.01 Mo et 4096 Mo.');
  }
  if (!SHA256_REGEX.test(sha256)) {
    errors.push('La signature SHA-256 doit contenir exactement 64 caractères hexadécimaux.');
  }
  if (payload.iconTheme && !ICON_THEMES.includes(payload.iconTheme)) {
    errors.push('Thème d’icône invalide.');
  }
  if (payload.screenshots && payload.screenshots.length > 8) {
    errors.push('Maximum 8 captures d’écran autorisées.');
  }
  return errors;
}

export function generatePackageName(appName: string, developer = 'appstorepro'): string {
  const cleanSegment = (raw: string, fallback: string) => {
    const cleaned = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!cleaned) return fallback;
    return /^[a-z]/.test(cleaned) ? cleaned : `a_${cleaned}`;
  };
  const devSeg = cleanSegment(developer, 'appstorepro').slice(0, 24);
  const appSeg = cleanSegment(appName, 'mobileapp').slice(0, 32);
  return `com.${devSeg}.${appSeg}`;
}

export function generateDeterministicSha256(seed: string): string {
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

export function sanitizeApkFileName(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  if (!cleaned.toLowerCase().endsWith('.apk')) {
    return `${cleaned || 'application'}.apk`;
  }
  return cleaned;
}

export interface RatingBar {
  stars: 5 | 4 | 3 | 2 | 1;
  percentage: number;
}

export function computeRatingDistribution(averageRating: number, ratingCount: number): RatingBar[] {
  if (ratingCount <= 0) {
    return [5, 4, 3, 2, 1].map((s) => ({ stars: s as 5 | 4 | 3 | 2 | 1, percentage: 0 }));
  }
  const clampedAvg = Math.max(1, Math.min(5, averageRating));
  const rawWeights = ([5, 4, 3, 2, 1] as const).map((star) => {
    const dist = Math.abs(star - clampedAvg);
    const weight = Math.exp(-dist * dist * 1.45);
    return { stars: star, weight };
  });
  const total = rawWeights.reduce((sum, item) => sum + item.weight, 0);
  return rawWeights.map((item) => ({
    stars: item.stars,
    percentage: Math.round((item.weight / total) * 100),
  }));
}

export function validateAnnouncementInput(
  payload: Partial<import('../types/app').AnnouncementFormPayload>
): string[] {
  const errors: string[] = [];
  const title = (payload.title ?? '').trim();
  const badge = (payload.badge ?? '').trim();
  const message = (payload.message ?? '').trim();
  const imageUrl = (payload.imageUrl ?? '').trim();
  const linkedAppId = (payload.linkedAppId ?? '').trim();
  const linkedAppName = (payload.linkedAppName ?? '').trim();
  const ctaLabel = (payload.ctaLabel ?? '').trim();

  if (title.length < 2 || title.length > 100) {
    errors.push('Le titre de l’annonce doit contenir entre 2 et 100 caractères.');
  }
  if (badge.length < 1 || badge.length > 32) {
    errors.push('Le libellé du badge doit contenir entre 1 et 32 caractères.');
  }
  if (message.length < 2 || message.length > 600) {
    errors.push('Le message de l’annonce doit contenir entre 2 et 600 caractères.');
  }
  if (imageUrl.length > 500) {
    errors.push('Le lien de l’image ne doit pas dépasser 500 caractères.');
  }
  if (linkedAppId.length > 128) {
    errors.push('L’identifiant de l’application liée est invalide.');
  }
  if (linkedAppName.length > 80) {
    errors.push('Le nom de l’application liée ne doit pas dépasser 80 caractères.');
  }
  if (ctaLabel.length > 40) {
    errors.push('Le texte du bouton ne doit pas dépasser 40 caractères.');
  }
  return errors;
}

export const MAX_CARD_STAGGER_INDEX = 8;

export function getCardStaggerClass(index: number): string {
  if (!Number.isFinite(index) || index <= 0) {
    return 'stagger-0';
  }
  const clamped = Math.min(MAX_CARD_STAGGER_INDEX, Math.floor(index));
  return `stagger-${clamped}`;
}


