import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRankScore,
  computeRatingDistribution,
  computeUpdatedRatingStats,
  filterAndSortApps,
  formatDownloads,
  formatFileSize,
  generateDeterministicSha256,
  generatePackageName,
  getCardStaggerClass,
  PACKAGE_NAME_REGEX,
  sanitizeApkFileName,
  SHA256_REGEX,
  validateAnnouncementInput,
  validateAppInput,
} from './catalogLogic';
import type { MobileApp } from '../types/app';

const baseApps: MobileApp[] = [
  {
    id: 'app-1',
    name: 'ChronoQuest',
    developer: 'Atelier Nord',
    packageName: 'com.ateliernord.chronoquest',
    category: 'Jeux',
    tagline: 'Aventure tactique hors-ligne',
    description: 'Explorez des cités anciennes et résolvez des énigmes.',
    version: '2.4.1',
    minAndroid: 'Android 10+',
    apkFileName: 'chronoquest-2.4.1.apk',
    apkUrl: '/api/apks/app-1/download',
    fileSizeMb: 84.5,
    sha256: 'a'.repeat(64),
    iconUrl: '',
    screenshots: [],
    iconTheme: 'emerald',
    changelog: 'Nouveaux niveaux alpins.',
    featured: true,
    published: true,
    downloadsCount: 45000,
    ratingSum: 480,
    ratingCount: 100,
    averageRating: 4.8,
    commentsCount: 12,
    createdBy: 'admin-1',
    createdAtMs: 1700000000000,
    updatedAtMs: 1700005000000,
  },
  {
    id: 'app-2',
    name: 'PixelDrift',
    developer: 'Studio Sud',
    packageName: 'com.studiosud.pixeldrift',
    category: 'Jeux',
    tagline: 'Course arcade rétro',
    description: 'Course nerveuse à 60 images par seconde.',
    version: '1.2.0',
    minAndroid: 'Android 9+',
    apkFileName: 'pixeldrift-1.2.0.apk',
    apkUrl: '/api/apks/app-2/download',
    fileSizeMb: 42.0,
    sha256: 'b'.repeat(64),
    iconUrl: '',
    screenshots: [],
    iconTheme: 'indigo',
    changelog: 'Support manette.',
    featured: false,
    published: true,
    downloadsCount: 12000,
    ratingSum: 168,
    ratingCount: 40,
    averageRating: 4.2,
    commentsCount: 4,
    createdBy: 'admin-1',
    createdAtMs: 1700000000000,
    updatedAtMs: 1700010000000,
  },
  {
    id: 'app-3',
    name: 'DraftSecret',
    developer: 'Internal',
    packageName: 'com.internal.draft',
    category: 'Utilitaires',
    tagline: 'Brouillon non publié',
    description: 'Ne doit pas apparaître publiquement.',
    version: '0.1.0',
    minAndroid: 'Android 12+',
    apkFileName: 'draft-0.1.0.apk',
    apkUrl: '/api/apks/app-3/download',
    fileSizeMb: 12.0,
    sha256: 'c'.repeat(64),
    iconUrl: '',
    screenshots: [],
    iconTheme: 'slate',
    changelog: '',
    featured: false,
    published: false,
    downloadsCount: 5,
    ratingSum: 0,
    ratingCount: 0,
    averageRating: 0,
    commentsCount: 0,
    createdBy: 'admin-1',
    createdAtMs: 1700000000000,
    updatedAtMs: 1700020000000,
  },
];

test('filterAndSortApps excludes unpublished apps by default and assigns per-category rank', () => {
  const result = filterAndSortApps(baseApps, { category: 'Jeux', sortBy: 'top' });
  assert.equal(result.length, 2);
  assert.equal(result[0].id, 'app-1');
  assert.equal(result[0].categoryRank, 1);
  assert.equal(result[1].id, 'app-2');
  assert.equal(result[1].categoryRank, 2);
});

test('filterAndSortApps includes unpublished only when requested and matches query', () => {
  const pubSearch = filterAndSortApps(baseApps, { query: 'DraftSecret' });
  assert.equal(pubSearch.length, 0);

  const adminSearch = filterAndSortApps(baseApps, { query: 'DraftSecret', includeUnpublished: true });
  assert.equal(adminSearch.length, 1);
  assert.equal(adminSearch[0].id, 'app-3');
});

test('computeUpdatedRatingStats handles first rating and rating updates accurately', () => {
  const first = computeUpdatedRatingStats({ ratingSum: 20, ratingCount: 5 }, null, 5);
  assert.deepEqual(first, { ratingSum: 25, ratingCount: 6, averageRating: 4.17 });

  const changed = computeUpdatedRatingStats(first, 5, 2);
  assert.deepEqual(changed, { ratingSum: 22, ratingCount: 6, averageRating: 3.67 });
});

test('computeRankScore favors higher rating and download volume', () => {
  const high = computeRankScore({ averageRating: 4.9, ratingCount: 150, downloadsCount: 80000 });
  const low = computeRankScore({ averageRating: 3.8, ratingCount: 10, downloadsCount: 500 });
  assert.ok(high > low);
});

test('formatDownloads and formatFileSize format French units cleanly', () => {
  assert.equal(formatDownloads(1500000), '1.5 M');
  assert.equal(formatDownloads(45200), '45.2 k');
  assert.equal(formatDownloads(850), '850');
  assert.equal(formatFileSize(0.5), '512 Ko');
  assert.equal(formatFileSize(24.0), '24 Mo');
});

test('validateAppInput enforces blueprint constraints and sanitizeApkFileName cleans filenames', () => {
  assert.equal(sanitizeApkFileName('Mon Super App v1'), 'Mon-Super-App-v1.apk');
  const invalidErrors = validateAppInput({
    name: '',
    packageName: 'badpackage',
    apkFileName: 'not-an-apk.zip',
    sha256: 'short',
    fileSizeMb: -1,
  });
  assert.ok(invalidErrors.length >= 5);

  const validErrors = validateAppInput({
    name: 'Veloce Note',
    developer: 'Studio Bleu',
    packageName: 'com.studiobleu.velocenote',
    category: 'Productivité',
    tagline: 'Prise de notes rapide',
    description: 'Notes Markdown locales et synchronisées.',
    version: '3.1.0',
    minAndroid: 'Android 10+',
    apkFileName: 'veloce-note-3.1.0.apk',
    apkUrl: '/api/apks/veloce/download',
    fileSizeMb: 18.4,
    sha256: 'f'.repeat(64),
    iconUrl: '',
    iconTheme: 'cobalt',
    changelog: 'Corrections mineures',
    featured: false,
    published: true,
  });
  assert.deepEqual(validErrors, []);
});

test('computeRatingDistribution returns 5 descending star bars summing near 100%', () => {
  const dist = computeRatingDistribution(4.8, 120);
  assert.equal(dist.length, 5);
  assert.equal(dist[0].stars, 5);
  assert.equal(dist[4].stars, 1);
  assert.ok(dist[0].percentage > dist[4].percentage);

  const empty = computeRatingDistribution(0, 0);
  assert.equal(empty.every((b) => b.percentage === 0), true);
});

test('generatePackageName and generateDeterministicSha256 produce valid Firestore-compliant identifiers', () => {
  const pkg = generatePackageName('Météo & Radar 2026!', 'Studio Éclair');
  assert.equal(PACKAGE_NAME_REGEX.test(pkg), true);

  const sha = generateDeterministicSha256('com.studio.app:1.0.0');
  assert.equal(SHA256_REGEX.test(sha), true);
  assert.equal(sha.length, 64);
});

test('validateAnnouncementInput enforces Firestore announcement field bounds', () => {
  const invalid = validateAnnouncementInput({
    title: 'A',
    badge: '',
    message: 'x',
    ctaLabel: 'a'.repeat(41),
  });
  assert.equal(invalid.length, 4);

  const valid = validateAnnouncementInput({
    title: 'Nouvelle mise à jour disponible',
    badge: 'Nouveau',
    message: 'Découvrez la version 2.0 avec mode hors-ligne amélioré.',
    imageUrl: '',
    linkedAppId: 'my-app-123',
    linkedAppName: 'Mon App',
    ctaLabel: 'Voir l’application',
    active: true,
  });
  assert.deepEqual(valid, []);
});

test('getCardStaggerClass maps indices to bounded stagger utility classes', () => {
  assert.equal(getCardStaggerClass(-2), 'stagger-0');
  assert.equal(getCardStaggerClass(NaN), 'stagger-0');
  assert.equal(getCardStaggerClass(0), 'stagger-0');
  assert.equal(getCardStaggerClass(3.7), 'stagger-3');
  assert.equal(getCardStaggerClass(8), 'stagger-8');
  assert.equal(getCardStaggerClass(25), 'stagger-8');
});

