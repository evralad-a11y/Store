import {
  generateDeterministicSha256,
  generatePackageName,
  sanitizeApkFileName,
} from './catalogLogic';

export interface InspectedApkMetadata {
  apkFileName: string;
  guessedName: string;
  guessedVersion: string | null;
  guessedPackageName: string;
  fileSizeMb: number;
  fallbackSha256: string;
}

const VERSION_REGEX = /(?:^|[-_.vV])(\d+\.\d+(?:\.\d+)?)(?=$|[-_.a-zA-Z])/;

/**
 * Synchronously extracts clean metadata (name, version, package ID, size)
 * from a user-selected .apk File so the UI updates instantaneously.
 */
export function inspectApkFileMetadata(
  fileName: string,
  fileSizeBytes: number,
  developer = 'AppStore Pro Studio'
): InspectedApkMetadata {
  const apkFileName = sanitizeApkFileName(fileName);
  const withoutExt = apkFileName.replace(/\.apk$/i, '');

  const versionMatch = withoutExt.match(VERSION_REGEX);
  const guessedVersion = versionMatch ? versionMatch[1] : null;

  let baseTitle = withoutExt;
  if (versionMatch) {
    baseTitle = withoutExt
      .replace(new RegExp(`[-_.vV]*${versionMatch[1].replace(/\./g, '\\.')}.*$`, 'i'), '')
      .trim();
  }
  baseTitle = baseTitle
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const guessedName = (baseTitle || withoutExt || 'Application Mobile')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .slice(0, 80);

  const fileSizeMb = Number(Math.max(0.01, fileSizeBytes / (1024 * 1024)).toFixed(2));
  const guessedPackageName = generatePackageName(guessedName, developer);
  const fallbackSha256 = generateDeterministicSha256(
    `${apkFileName}:${fileSizeBytes}:${guessedVersion ?? '1.0.0'}`
  );

  return {
    apkFileName,
    guessedName,
    guessedVersion,
    guessedPackageName,
    fileSizeMb,
    fallbackSha256,
  };
}

/**
 * Computes real SHA-256 hex digest in the browser via Web Crypto API.
 * Skips reading huge files (>80 MB) into a single ArrayBuffer to avoid browser memory spikes;
 * the server computes the authoritative SHA-256 during chunked assembly.
 */
export async function computeBrowserSha256(file: File): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle || file.size > 80 * 1024 * 1024) {
    return null;
  }
  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}
