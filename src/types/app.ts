export const APP_CATEGORIES = [
  'Jeux',
  'Productivité',
  'Utilitaires',
  'Musique & Audio',
  'Sécurité',
  'Réseaux Sociaux',
  'Photographie',
] as const;

export type AppCategory = (typeof APP_CATEGORIES)[number];

export const ICON_THEMES = [
  'emerald',
  'cobalt',
  'amber',
  'slate',
  'indigo',
  'rose',
] as const;

export type IconTheme = (typeof ICON_THEMES)[number];

export type SortOption = 'top' | 'rating' | 'downloads' | 'recent';

export interface MobileApp {
  id: string;
  name: string;
  developer: string;
  packageName: string;
  category: AppCategory;
  tagline: string;
  description: string;
  version: string;
  minAndroid: string;
  apkFileName: string;
  apkUrl: string;
  fileSizeMb: number;
  sha256: string;
  iconUrl: string;
  screenshots: string[];
  iconTheme: IconTheme;
  changelog: string;
  featured: boolean;
  published: boolean;
  downloadsCount: number;
  ratingSum: number;
  ratingCount: number;
  averageRating: number;
  commentsCount: number;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AppComment {
  id: string;
  appId: string;
  userId: string;
  userName: string;
  userPhotoUrl: string;
  text: string;
  rating: number;
  createdAtMs: number;
}

export interface AppRating {
  appId: string;
  userId: string;
  userName: string;
  score: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AppFormPayload {
  name: string;
  developer: string;
  packageName: string;
  category: AppCategory;
  tagline: string;
  description: string;
  version: string;
  minAndroid: string;
  apkFileName: string;
  apkUrl: string;
  fileSizeMb: number;
  sha256: string;
  iconUrl: string;
  screenshots: string[];
  iconTheme: IconTheme;
  changelog: string;
  featured: boolean;
  published: boolean;
}

export interface AdminFeedbackItem {
  id: string;
  appId: string;
  appName: string;
  appCategory: AppCategory;
  appIconUrl: string;
  appIconTheme: IconTheme;
  userId: string;
  userName: string;
  rating: number;
  text: string;
  createdAtMs: number;
  kind: 'comment' | 'rating';
}

export interface DownloadProgressState {
  appId: string;
  appName: string;
  apkFileName: string;
  iconUrl: string;
  iconTheme: IconTheme;
  category: AppCategory;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  status: 'downloading' | 'completed' | 'error';
  error?: string;
}

export const ANNOUNCEMENT_BADGES = [
  'Annonce',
  'Nouveau',
  'Mise à jour',
  'Promotion',
  'À la une',
] as const;

export type AnnouncementBadge = (typeof ANNOUNCEMENT_BADGES)[number];

export interface AppAnnouncement {
  id: string;
  title: string;
  badge: string;
  message: string;
  imageUrl: string;
  linkedAppId: string;
  linkedAppName: string;
  ctaLabel: string;
  active: boolean;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AnnouncementFormPayload {
  title: string;
  badge: string;
  message: string;
  imageUrl: string;
  linkedAppId: string;
  linkedAppName: string;
  ctaLabel: string;
  active: boolean;
}

