import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { buildMinimalApkBuffer, computeSha256Hex } from './src/utils/apkArchive.ts';
import { buildContentDisposition, parseHttpRange } from './src/utils/rangeParser.ts';
import { buildZipBuffer, type ZipEntryInput } from './src/utils/zipArchive.ts';

const PORT = 3000;
const ADMIN_EMAIL = 'evralad@gmail.com';
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads', 'apks');
const CHUNKS_DIR = path.resolve(process.cwd(), 'uploads', 'chunks');
const MEDIA_DIR = path.resolve(process.cwd(), 'uploads', 'media');
const SITE_HTML_DIR = path.resolve(process.cwd(), 'site-html');
const STATS_FILE = path.resolve(process.cwd(), 'uploads', 'download-stats.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(CHUNKS_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseApiKey = '';
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
    firebaseApiKey = parsed.apiKey || '';
  } catch {
    firebaseApiKey = '';
  }
}

// Short-lived in-memory cache for verified admin tokens during chunked uploads
const adminTokenCache = new Map<string, { email: string; expiresAt: number }>();

// Connected SSE clients for real-time server events (live download increments)
const sseClients = new Set<express.Response>();

function broadcastSse(payload: Record<string, unknown>) {
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}

function readDownloadStats(): Record<string, number> {
  try {
    if (!fs.existsSync(STATS_FILE)) return {};
    return JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')) as Record<string, number>;
  } catch {
    return {};
  }
}

function incrementDownloadStat(appId: string): number {
  const stats = readDownloadStats();
  const next = (stats[appId] ?? 0) + 1;
  stats[appId] = next;
  fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2));
  broadcastSse({ type: 'download', appId, delta: 1, serverDownloads: next });
  return next;
}

function sanitizeApkFilename(rawName: string): string {
  const originalName = path.basename(rawName || 'application.apk');
  const cleanName = originalName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  return cleanName.toLowerCase().endsWith('.apk') ? cleanName : `${cleanName || 'app'}.apk`;
}

function computeFileSha256Stream(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function verifyAdminBearer(
  authHeader: string | undefined
): Promise<{ ok: boolean; email?: string; error?: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Jeton d’authentification manquant.' };
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || !firebaseApiKey) {
    return { ok: false, error: 'Configuration d’authentification indisponible.' };
  }

  const cached = adminTokenCache.get(idToken);
  if (cached && cached.expiresAt > Date.now()) {
    return { ok: true, email: cached.email };
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) {
      return { ok: false, error: 'Session administrateur invalide ou expirée.' };
    }
    const data = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean; localId?: string }>;
    };
    const user = data.users?.[0];
    if (!user || !user.emailVerified || user.email !== ADMIN_EMAIL) {
      return { ok: false, error: 'Accès réservé à l’administrateur autorisé.' };
    }
    adminTokenCache.set(idToken, {
      email: user.email,
      expiresAt: Date.now() + 60_000,
    });
    return { ok: true, email: user.email };
  } catch {
    return { ok: false, error: 'Impossible de vérifier le jeton administrateur.' };
  }
}

const uploadChunk = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'AppStore Pro' });
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', stats: readDownloadStats() })}\n\n`);

    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get('/api/apks/stats', (_req, res) => {
    res.json({ downloads: readDownloadStats() });
  });

  // Single-request APK upload (kept for backwards compatibility with small APKs)
  app.post('/api/admin/upload-apk', uploadChunk.single('apk'), async (req, res) => {
    const authResult = await verifyAdminBearer(req.headers.authorization);
    if (!authResult.ok) {
      res.status(403).json({ error: authResult.error });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Aucun fichier APK reçu.' });
      return;
    }

    const finalName = sanitizeApkFilename(file.originalname || 'application.apk');
    const uniqueId = crypto.randomBytes(6).toString('hex');
    const storedName = `${uniqueId}-${finalName}`;
    const destPath = path.join(UPLOADS_DIR, storedName);
    fs.writeFileSync(destPath, file.buffer);

    const sha256 = computeSha256Hex(file.buffer);
    const fileSizeMb = Number(Math.max(0.01, file.size / (1024 * 1024)).toFixed(2));

    res.status(201).json({
      apkFileName: finalName,
      storedFileName: storedName,
      apkUrl: `/api/apks/file/${encodeURIComponent(storedName)}`,
      fileSizeMb,
      sha256,
    });
  });

  // Chunked APK upload (supports arbitrarily large APKs reliably under Cloud Run 32MB request limit)
  app.post('/api/admin/upload-apk-chunk', uploadChunk.single('chunk'), async (req, res) => {
    const authResult = await verifyAdminBearer(req.headers.authorization);
    if (!authResult.ok) {
      res.status(403).json({ error: authResult.error });
      return;
    }

    const file = req.file;
    const rawUploadId = String(req.body?.uploadId ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
    const chunkIndex = Number(req.body?.chunkIndex);
    const totalChunks = Number(req.body?.totalChunks);
    const originalName = String(req.body?.originalName ?? 'application.apk');

    if (
      !file ||
      !rawUploadId ||
      !Number.isInteger(chunkIndex) ||
      !Number.isInteger(totalChunks) ||
      chunkIndex < 0 ||
      totalChunks < 1 ||
      chunkIndex >= totalChunks
    ) {
      res.status(400).json({ error: 'Paramètres de fractionnement APK invalides.' });
      return;
    }

    const partPath = path.join(CHUNKS_DIR, `${rawUploadId}.part`);
    if (chunkIndex === 0 && fs.existsSync(partPath)) {
      fs.unlinkSync(partPath);
    }

    fs.appendFileSync(partPath, file.buffer);

    if (chunkIndex < totalChunks - 1) {
      res.json({
        received: chunkIndex + 1,
        totalChunks,
        complete: false,
      });
      return;
    }

    // Final chunk received: move to UPLOADS_DIR and compute SHA-256 via stream
    const finalName = sanitizeApkFilename(originalName);
    const uniqueId = crypto.randomBytes(6).toString('hex');
    const storedName = `${uniqueId}-${finalName}`;
    const destPath = path.join(UPLOADS_DIR, storedName);
    fs.renameSync(partPath, destPath);

    const stats = fs.statSync(destPath);
    const sha256 = await computeFileSha256Stream(destPath);
    const fileSizeMb = Number(Math.max(0.01, stats.size / (1024 * 1024)).toFixed(2));

    res.status(201).json({
      complete: true,
      apkFileName: finalName,
      storedFileName: storedName,
      apkUrl: `/api/apks/file/${encodeURIComponent(storedName)}`,
      fileSizeMb,
      sha256,
    });
  });

  app.post('/api/admin/upload-media', uploadChunk.single('image'), async (req, res) => {
    const authResult = await verifyAdminBearer(req.headers.authorization);
    if (!authResult.ok) {
      res.status(403).json({ error: authResult.error });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Aucune image reçue.' });
      return;
    }

    const ext = path.extname(file.originalname || '.png').toLowerCase();
    const allowedExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
    const baseName =
      path
        .basename(file.originalname || 'media', ext)
        .replace(/\s+/g, '-')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 40) || 'media';
    const uniqueId = crypto.randomBytes(6).toString('hex');
    const storedName = `${uniqueId}-${baseName}${allowedExt}`;
    fs.writeFileSync(path.join(MEDIA_DIR, storedName), file.buffer);

    res.status(201).json({
      url: `/api/media/${encodeURIComponent(storedName)}`,
      storedName,
    });
  });

  app.get('/api/media/:storedName', (req, res) => {
    const safeName = path.basename(req.params.storedName);
    const filePath = path.join(MEDIA_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Image introuvable.' });
      return;
    }
    res.sendFile(filePath);
  });

  function resolveStoredApkPath(rawStoredName: string): { filePath: string; resolvedName: string } | null {
    let decoded = rawStoredName;
    try {
      decoded = decodeURIComponent(rawStoredName);
    } catch {
      decoded = rawStoredName;
    }
    const safeName = path.basename(decoded);
    const directPath = path.join(UPLOADS_DIR, safeName);
    if (fs.existsSync(directPath)) {
      return { filePath: directPath, resolvedName: safeName };
    }

    // Fallback: match sanitized suffix in case an earlier encoding or prefix changed
    const cleanSuffix = sanitizeApkFilename(safeName.replace(/^[a-f0-9]{12}-/, ''));
    try {
      const candidates = fs.readdirSync(UPLOADS_DIR);
      const match = candidates.find(
        (entry) => entry === safeName || entry.endsWith(`-${cleanSuffix}`)
      );
      if (match) {
        return { filePath: path.join(UPLOADS_DIR, match), resolvedName: match };
      }
    } catch {
      // ignore readdir failure
    }
    return null;
  }

  const handleStoredApkRequest = (req: express.Request, res: express.Response) => {
    const resolved = resolveStoredApkPath(req.params.storedName);
    if (!resolved) {
      res.status(404).json({
        error:
          'Ce fichier APK n’est plus présent sur le serveur. Veuillez le re-téléverser depuis la console administrateur.',
      });
      return;
    }

    const { filePath, resolvedName } = resolved;
    const stat = fs.statSync(filePath);
    const totalSize = stat.size;
    const downloadName = resolvedName.replace(/^[a-f0-9]{12}-/, '');
    const rangeResult = parseHttpRange(req.headers.range, totalSize);

    if (rangeResult.hasRange && !rangeResult.valid) {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.end();
      return;
    }

    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', buildContentDisposition(downloadName));

    if (req.method === 'HEAD') {
      res.setHeader('Content-Length', String(totalSize));
      res.status(200).end();
      return;
    }

    // Only increment download stats once (full GET or first Range chunk starting at byte 0)
    const isInitialByteRequest = !rangeResult.hasRange || (rangeResult.valid && rangeResult.start === 0);
    if (isInitialByteRequest) {
      const appId = typeof req.query.appId === 'string' ? req.query.appId : resolvedName;
      if (/^[a-zA-Z0-9_-]{1,128}$/.test(appId)) {
        incrementDownloadStat(appId);
      }
    }

    if (rangeResult.hasRange && rangeResult.valid) {
      res.status(206);
      res.setHeader('Content-Range', rangeResult.contentRange);
      res.setHeader('Content-Length', String(rangeResult.chunkLength));
      fs.createReadStream(filePath, {
        start: rangeResult.start,
        end: rangeResult.end,
      }).pipe(res);
      return;
    }

    res.status(200);
    res.setHeader('Content-Length', String(totalSize));
    fs.createReadStream(filePath).pipe(res);
  };

  app.head('/api/apks/file/:storedName', handleStoredApkRequest);
  app.get('/api/apks/file/:storedName', handleStoredApkRequest);

  app.delete('/api/admin/apks/:storedName', async (req, res) => {
    const authResult = await verifyAdminBearer(req.headers.authorization);
    if (!authResult.ok) {
      res.status(403).json({ error: authResult.error });
      return;
    }
    const safeName = path.basename(req.params.storedName);
    const filePath = path.join(UPLOADS_DIR, safeName);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    res.json({ deleted: true });
  });

  const handleSeedApkRequest = (req: express.Request, res: express.Response) => {
    const appId = req.params.appId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!appId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const rawFile = typeof req.query.file === 'string' ? path.basename(req.query.file) : `${appId}.apk`;
    const fileName = sanitizeApkFilename(rawFile);
    const packageName =
      typeof req.query.pkg === 'string' && /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(req.query.pkg)
        ? req.query.pkg
        : `com.appstorepro.${appId.replace(/-/g, '')}`;
    const version = typeof req.query.ver === 'string' ? req.query.ver.slice(0, 24) : '1.0.0';

    const apkBuffer = buildMinimalApkBuffer({ appId, packageName, version });
    const sha256 = computeSha256Hex(apkBuffer);

    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(apkBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', buildContentDisposition(fileName));
    res.setHeader('X-AppStore-Sha256', sha256);

    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }

    incrementDownloadStat(appId);
    res.status(200).send(apkBuffer);
  };

  app.head('/api/apks/:appId/download', handleSeedApkRequest);
  app.get('/api/apks/:appId/download', handleSeedApkRequest);

  function collectZipEntries(dirPath: string, prefix: string): ZipEntryInput[] {
    if (!fs.existsSync(dirPath)) return [];
    const results: ZipEntryInput[] = [];
    const items = fs.readdirSync(dirPath, { withFileTypes: true });
    items.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      const fullPath = path.join(dirPath, item.name);
      const entryName = `${prefix}/${item.name}`;
      if (item.isDirectory()) {
        results.push(...collectZipEntries(fullPath, entryName));
      } else if (item.isFile()) {
        results.push({
          name: entryName,
          data: fs.readFileSync(fullPath),
        });
      }
    }
    return results;
  }

  const handleExportHtmlZip = (req: express.Request, res: express.Response) => {
    const entries = collectZipEntries(SITE_HTML_DIR, 'site-html');
    if (entries.length === 0) {
      res.status(404).json({ error: 'Dossier site-html introuvable sur le serveur.' });
      return;
    }
    const zipBuffer = buildZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="appstore-pro-site-html.zip"'
    );
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).send(zipBuffer);
  };

  app.head('/api/export-html.zip', handleExportHtmlZip);
  app.get('/api/export-html.zip', handleExportHtmlZip);

  if (fs.existsSync(SITE_HTML_DIR)) {
    app.use('/site-html', express.static(SITE_HTML_DIR));
  }

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AppStore Pro server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
