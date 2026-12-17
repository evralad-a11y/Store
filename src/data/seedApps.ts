import type { AppComment, MobileApp } from '../types/app';

export const HERO_BANNER_IMAGE = '/src/assets/images/hero_featured_app_1797458413989.jpg';

/**
 * Legacy demo / initial test document IDs to exclude and purge once from Firestore
 * so the storefront starts genuinely empty for the administrator's real apps.
 */
export const LEGACY_SEEDED_DOC_IDS = new Set<string>([
  'lumix-raw',
  'tactik-chess',
  'meteo-radar-fr',
  'movie-mxqqpsbn',
  'chronoquest-rpg',
  'aegis-vault',
  'pulse-circle',
  'veloce-note',
  'sonora-studio',
  'apex-rally-pro',
]);

export const SEED_APPS: MobileApp[] = [];

export const SEED_COMMENTS: Record<string, AppComment[]> = {};
