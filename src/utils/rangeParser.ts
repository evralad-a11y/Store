export type ParsedRangeResult =
  | {
      hasRange: false;
    }
  | {
      hasRange: true;
      valid: true;
      start: number;
      end: number;
      chunkLength: number;
      contentRange: string;
    }
  | {
      hasRange: true;
      valid: false;
    };

/**
 * Parses an HTTP `Range: bytes=...` header against a known total byte length.
 */
export function parseHttpRange(
  rangeHeader: string | undefined,
  totalSize: number
): ParsedRangeResult {
  if (!rangeHeader || !rangeHeader.trim()) {
    return { hasRange: false };
  }

  const trimmed = rangeHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bytes=') || totalSize <= 0) {
    return { hasRange: true, valid: false };
  }

  const spec = trimmed.slice('bytes='.length).split(',')[0].trim();
  const dashIndex = spec.indexOf('-');
  if (dashIndex === -1) {
    return { hasRange: true, valid: false };
  }

  const startStr = spec.slice(0, dashIndex).trim();
  const endStr = spec.slice(dashIndex + 1).trim();

  let start: number;
  let end: number;

  if (startStr === '') {
    // Suffix byte range: bytes=-500
    const suffixLen = Number(endStr);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) {
      return { hasRange: true, valid: false };
    }
    start = Math.max(0, totalSize - suffixLen);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    if (!Number.isInteger(start) || start < 0 || start >= totalSize) {
      return { hasRange: true, valid: false };
    }
    if (endStr === '') {
      end = totalSize - 1;
    } else {
      end = Number(endStr);
      if (!Number.isInteger(end) || end < start) {
        return { hasRange: true, valid: false };
      }
      end = Math.min(end, totalSize - 1);
    }
  }

  return {
    hasRange: true,
    valid: true,
    start,
    end,
    chunkLength: end - start + 1,
    contentRange: `bytes ${start}-${end}/${totalSize}`,
  };
}

/**
 * Formats an RFC 6266 Content-Disposition attachment header safely for any APK filename.
 */
export function buildContentDisposition(fileName: string): string {
  const asciiSafe =
    fileName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]/g, '-') || 'application.apk';
  const encoded = encodeURIComponent(fileName);
  return `attachment; filename="${asciiSafe}"; filename*=UTF-8''${encoded}`;
}
