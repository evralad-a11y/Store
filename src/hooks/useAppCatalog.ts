import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { LEGACY_SEEDED_DOC_IDS } from '../data/seedApps';
import type {
  AdminFeedbackItem,
  AnnouncementFormPayload,
  AppAnnouncement,
  AppComment,
  AppFormPayload,
  DownloadProgressState,
  MobileApp,
} from '../types/app';
import {
  computeUpdatedRatingStats,
  generateDeterministicSha256,
  generatePackageName,
  PACKAGE_NAME_REGEX,
  sanitizeApkFileName,
  SHA256_REGEX,
} from '../utils/catalogLogic';

const LOCAL_COMMENTS_KEY = 'appstore_pro_local_comments_v1';
const LOCAL_RATINGS_KEY = 'appstore_pro_local_ratings_v1';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function mapDocToAnnouncement(
  id: string,
  data: Record<string, unknown>
): AppAnnouncement {
  return {
    id,
    title: String(data.title ?? ''),
    badge: String(data.badge ?? 'Annonce'),
    message: String(data.message ?? ''),
    imageUrl: String(data.imageUrl ?? ''),
    linkedAppId: String(data.linkedAppId ?? ''),
    linkedAppName: String(data.linkedAppName ?? ''),
    ctaLabel: String(data.ctaLabel ?? ''),
    active: Boolean(data.active),
    createdBy: String(data.createdBy ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mapDocToApp(id: string, data: Record<string, unknown>): MobileApp {
  const screenshots = Array.isArray(data.screenshots)
    ? data.screenshots.map(String).filter(Boolean).slice(0, 8)
    : [];

  return {
    id,
    name: String(data.name ?? ''),
    developer: String(data.developer ?? ''),
    packageName: String(data.packageName ?? ''),
    category: (data.category as MobileApp['category']) ?? 'Utilitaires',
    tagline: String(data.tagline ?? ''),
    description: String(data.description ?? ''),
    version: String(data.version ?? '1.0.0'),
    minAndroid: String(data.minAndroid ?? 'Android 10+'),
    apkFileName: String(data.apkFileName ?? 'app.apk'),
    apkUrl: String(data.apkUrl ?? ''),
    fileSizeMb: Number(data.fileSizeMb ?? 10),
    sha256: String(data.sha256 ?? ''),
    iconUrl: String(data.iconUrl ?? ''),
    screenshots,
    iconTheme: (data.iconTheme as MobileApp['iconTheme']) ?? 'cobalt',
    changelog: String(data.changelog ?? ''),
    featured: Boolean(data.featured),
    published: Boolean(data.published),
    downloadsCount: Number(data.downloadsCount ?? 0),
    ratingSum: Number(data.ratingSum ?? 0),
    ratingCount: Number(data.ratingCount ?? 0),
    averageRating: Number(data.averageRating ?? 0),
    commentsCount: Number(data.commentsCount ?? 0),
    createdBy: String(data.createdBy ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function normalizeAppPayload(appId: string, payload: AppFormPayload) {
  const name = payload.name.trim().slice(0, 80);
  const developer = payload.developer.trim().slice(0, 80);
  const rawPkg = payload.packageName.trim().slice(0, 120);
  const packageName = PACKAGE_NAME_REGEX.test(rawPkg)
    ? rawPkg
    : generatePackageName(name, developer);
  const version = (payload.version.trim() || '1.0.0').slice(0, 32);
  const minAndroid = (payload.minAndroid.trim() || 'Android 10+').slice(0, 32);
  const apkFileName = sanitizeApkFileName(
    payload.apkFileName.trim() || `${name}-${version}.apk`
  ).slice(0, 160);
  const fallbackUrl = `/api/apks/${encodeURIComponent(appId)}/download?file=${encodeURIComponent(
    apkFileName
  )}&pkg=${encodeURIComponent(packageName)}&ver=${encodeURIComponent(version)}`;
  const apkUrl = (payload.apkUrl.trim() || fallbackUrl).slice(0, 500);
  const rawSha = payload.sha256.trim().toLowerCase();
  const sha256 = SHA256_REGEX.test(rawSha)
    ? rawSha
    : generateDeterministicSha256(`${appId}:${packageName}:${version}:${apkFileName}`);
  const fileSizeMb =
    Number.isFinite(payload.fileSizeMb) && payload.fileSizeMb > 0
      ? Number(Math.min(4096, Math.max(0.01, payload.fileSizeMb)).toFixed(2))
      : 12.5;
  const screenshots = (payload.screenshots ?? [])
    .map((url) => url.trim())
    .filter((url) => url.length > 0 && url.length <= 500)
    .slice(0, 8);

  return {
    name,
    developer,
    packageName,
    category: payload.category,
    tagline: payload.tagline.trim().slice(0, 140),
    description: payload.description.trim().slice(0, 4000),
    version,
    minAndroid,
    apkFileName,
    apkUrl,
    fileSizeMb,
    sha256,
    iconUrl: payload.iconUrl.trim().slice(0, 500),
    screenshots,
    iconTheme: payload.iconTheme,
    changelog: payload.changelog.trim().slice(0, 2000),
    featured: Boolean(payload.featured),
    published: Boolean(payload.published),
  };
}

function formatWriteError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('permission-denied') || raw.includes('PERMISSION_DENIED')) {
    return 'Autorisation Firestore refusée. Vérifiez que vous êtes connecté avec le compte administrateur autorisé (adresse vérifiée).';
  }
  if (raw.includes('offline') || raw.includes('network')) {
    return 'Connexion réseau indisponible. Vérifiez votre accès internet et réessayez.';
  }
  return 'Impossible d’enregistrer l’application dans la base de données. Vérifiez les champs saisis et réessayez.';
}

export function useAppCatalog() {
  const [user, setUser] = useState<User | null>(null);
  const [, setProfileVersion] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [rawFirestoreApps, setRawFirestoreApps] = useState<MobileApp[]>([]);
  const [firestoreAppIds, setFirestoreAppIds] = useState<Set<string>>(new Set());
  const [serverDownloads, setServerDownloads] = useState<Record<string, number>>({});
  const [apps, setApps] = useState<MobileApp[]>([]);
  const [announcements, setAnnouncements] = useState<AppAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [downloads, setDownloads] = useState<Record<string, DownloadProgressState>>({});
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const legacyPurgedRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser && nextUser.emailVerified) {
        if (nextUser.email === ADMIN_EMAIL) {
          setIsAdmin(true);
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
            setIsAdmin(adminSnap.exists());
          } catch {
            setIsAdmin(false);
          }
        }
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Real-time SSE stream for live download stats from Express server
  useEffect(() => {
    fetch('/api/apks/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { downloads?: Record<string, number> } | null) => {
        if (json?.downloads) {
          setServerDownloads(json.downloads);
        }
      })
      .catch(() => null);

    if (typeof EventSource === 'undefined') return;
    const evtSource = new EventSource('/api/events');
    evtSource.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type?: string;
          stats?: Record<string, number>;
          appId?: string;
          serverDownloads?: number;
        };
        if (msg.type === 'connected' && msg.stats) {
          setServerDownloads(msg.stats);
        } else if (
          msg.type === 'download' &&
          msg.appId &&
          typeof msg.serverDownloads === 'number'
        ) {
          setServerDownloads((prev) => ({
            ...prev,
            [msg.appId!]: msg.serverDownloads!,
          }));
        }
      } catch {
        // ignore malformed SSE packet
      }
    };
    return () => {
      evtSource.close();
    };
  }, []);

  // Real-time Firestore listener on /apps collection
  useEffect(() => {
    if (!authReady) return;
    setLoading(true);
    setError(null);

    const appsQuery = isAdmin
      ? query(collection(db, 'apps'), limit(80))
      : query(collection(db, 'apps'), where('published', '==', true), limit(80));

    const unsubscribe = onSnapshot(
      appsQuery,
      (snapshot) => {
        const ids = new Set<string>();
        const fsApps: MobileApp[] = [];
        const legacyIdsToPurge: string[] = [];

        for (const docSnap of snapshot.docs) {
          if (LEGACY_SEEDED_DOC_IDS.has(docSnap.id)) {
            legacyIdsToPurge.push(docSnap.id);
            continue;
          }
          ids.add(docSnap.id);
          fsApps.push(mapDocToApp(docSnap.id, docSnap.data()));
        }

        setFirestoreAppIds(ids);
        setRawFirestoreApps(fsApps);
        setLoading(false);

        if (isAdmin && !legacyPurgedRef.current && legacyIdsToPurge.length > 0) {
          legacyPurgedRef.current = true;
          const batch = writeBatch(db);
          for (const legacyId of legacyIdsToPurge) {
            batch.delete(doc(db, 'apps', legacyId));
          }
          void batch.commit().catch(() => {
            legacyPurgedRef.current = false;
          });
        }
      },
      (err) => {
        console.warn('Firestore real-time listener fallback:', err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [authReady, isAdmin]);

  // Real-time Firestore listener on /announcements collection
  useEffect(() => {
    if (!authReady) return;

    const annQuery = isAdmin
      ? query(collection(db, 'announcements'), limit(40))
      : query(collection(db, 'announcements'), where('active', '==', true), limit(20));

    const unsubscribe = onSnapshot(
      annQuery,
      (snapshot) => {
        const items = snapshot.docs
          .map((docSnap) => mapDocToAnnouncement(docSnap.id, docSnap.data()))
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setAnnouncements(items);
      },
      (err) => {
        console.warn('Announcements listener skipped:', err);
      }
    );

    return () => unsubscribe();
  }, [authReady, isAdmin]);

  // Combine real-time Firestore catalog + real-time server download stats
  useEffect(() => {
    setApps(
      rawFirestoreApps.map((fsApp) => ({
        ...fsApp,
        downloadsCount: fsApp.downloadsCount + (serverDownloads[fsApp.id] ?? 0),
      }))
    );
  }, [rawFirestoreApps, serverDownloads]);

  const signInWithGoogle = useCallback(
    async (options?: { suppressGlobalError?: boolean }) => {
      setError(null);
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        if (
          !options?.suppressGlobalError &&
          code !== 'auth/popup-closed-by-user' &&
          code !== 'auth/cancelled-popup-request'
        ) {
          setError('Impossible de finaliser la connexion Google.');
        }
        throw err;
      }
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      setError(null);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim().slice(0, 80) });
        await cred.user.reload().catch(() => null);
        setUser(auth.currentUser ?? cred.user);
        setProfileVersion((v) => v + 1);
      }
      void sendEmailVerification(cred.user).catch(() => null);
    },
    []
  );

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setError(null);
    await signInWithEmailAndPassword(auth, email, password);
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const dismissDownload = useCallback((appId: string) => {
    setDownloads((prev) => {
      const copy = { ...prev };
      delete copy[appId];
      return copy;
    });
  }, []);

  const cancelDownload = useCallback(
    (appId: string) => {
      const ctrl = abortControllersRef.current.get(appId);
      if (ctrl) {
        ctrl.abort();
        abortControllersRef.current.delete(appId);
      }
      dismissDownload(appId);
    },
    [dismissDownload]
  );

  const downloadAppApk = useCallback(
    async (app: MobileApp) => {
      const existingCtrl = abortControllersRef.current.get(app.id);
      if (existingCtrl) existingCtrl.abort();

      const abortController = new AbortController();
      abortControllersRef.current.set(app.id, abortController);

      const estimatedTotal = Math.max(1024, Math.round(app.fileSizeMb * 1024 * 1024));
      setDownloads((prev) => ({
        ...prev,
        [app.id]: {
          appId: app.id,
          appName: app.name,
          apkFileName: app.apkFileName,
          iconUrl: app.iconUrl,
          iconTheme: app.iconTheme,
          category: app.category,
          loadedBytes: 0,
          totalBytes: estimatedTotal,
          percent: 5,
          status: 'downloading',
        },
      }));

      const separator = app.apkUrl.includes('?') ? '&' : '?';
      const downloadUrl = `${app.apkUrl}${separator}appId=${encodeURIComponent(app.id)}`;
      const isSameOrigin = app.apkUrl.startsWith('/');
      const RANGE_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB chunks keep responses well under Cloud Run's 32 MB limit

      const parseServerError = async (resp: Response): Promise<string> => {
        try {
          const json = (await resp.json()) as { error?: string };
          if (json?.error) return json.error;
        } catch {
          // non-JSON response
        }
        return resp.status === 404
          ? 'Ce fichier APK est introuvable sur le serveur.'
          : `Erreur serveur (${resp.status}) lors du téléchargement de l’APK.`;
      };

      try {
        const chunks: BlobPart[] = [];
        let loadedBytes = 0;
        let totalBytes = estimatedTotal;

        // Probe file size and Range support on same-origin APK endpoints
        let useRangeChunks = false;
        let headLength = 0;

        if (isSameOrigin) {
          const headResp = await fetch(downloadUrl, {
            method: 'HEAD',
            signal: abortController.signal,
          });
          if (!headResp.ok) {
            throw new Error(await parseServerError(headResp));
          }
          headLength = Number(headResp.headers.get('Content-Length') ?? 0);
          const acceptRanges = headResp.headers.get('Accept-Ranges');
          if (headLength > 0) {
            totalBytes = headLength;
          }
          if (acceptRanges === 'bytes' && headLength > RANGE_CHUNK_BYTES) {
            useRangeChunks = true;
          }
        }

        if (useRangeChunks && headLength > 0) {
          for (let start = 0; start < headLength; start += RANGE_CHUNK_BYTES) {
            const end = Math.min(start + RANGE_CHUNK_BYTES - 1, headLength - 1);
            const chunkResp = await fetch(downloadUrl, {
              headers: { Range: `bytes=${start}-${end}` },
              signal: abortController.signal,
            });
            if (!chunkResp.ok && chunkResp.status !== 206) {
              throw new Error(await parseServerError(chunkResp));
            }
            const buf = await chunkResp.arrayBuffer();
            chunks.push(buf);
            loadedBytes += buf.byteLength;
            const pct = Math.min(99, Math.max(8, Math.round((loadedBytes / headLength) * 100)));
            setDownloads((prev) => ({
              ...prev,
              [app.id]: {
                ...(prev[app.id] ?? {
                  appId: app.id,
                  appName: app.name,
                  apkFileName: app.apkFileName,
                  iconUrl: app.iconUrl,
                  iconTheme: app.iconTheme,
                  category: app.category,
                }),
                loadedBytes,
                totalBytes: headLength,
                percent: pct,
                status: 'downloading',
              },
            }));
          }
        } else {
          let resp: Response;
          try {
            resp = await fetch(downloadUrl, { signal: abortController.signal });
          } catch (networkErr) {
            if ((networkErr as Error).name === 'AbortError') throw networkErr;
            // External CORS-blocked URL fallback: trigger browser download directly
            if (!isSameOrigin) {
              const link = document.createElement('a');
              link.href = app.apkUrl;
              link.setAttribute('download', app.apkFileName);
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              setDownloads((prev) => ({
                ...prev,
                [app.id]: {
                  ...(prev[app.id] ?? {
                    appId: app.id,
                    appName: app.name,
                    apkFileName: app.apkFileName,
                    iconUrl: app.iconUrl,
                    iconTheme: app.iconTheme,
                    category: app.category,
                  }),
                  loadedBytes: totalBytes,
                  totalBytes,
                  percent: 100,
                  status: 'completed',
                },
              }));
              return;
            }
            throw new Error('Connexion au serveur interrompue pendant le téléchargement.');
          }

          if (!resp.ok) {
            throw new Error(await parseServerError(resp));
          }

          const headerLength = Number(resp.headers.get('Content-Length') ?? 0);
          totalBytes = headerLength > 0 ? headerLength : estimatedTotal;

          if (resp.body) {
            const reader = resp.body.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                chunks.push(value);
                loadedBytes += value.byteLength;
                const pct =
                  headerLength > 0
                    ? Math.min(99, Math.max(8, Math.round((loadedBytes / totalBytes) * 100)))
                    : Math.min(95, Math.max(15, Math.round((loadedBytes / totalBytes) * 100)));
                setDownloads((prev) => ({
                  ...prev,
                  [app.id]: {
                    ...(prev[app.id] ?? {
                      appId: app.id,
                      appName: app.name,
                      apkFileName: app.apkFileName,
                      iconUrl: app.iconUrl,
                      iconTheme: app.iconTheme,
                      category: app.category,
                    }),
                    loadedBytes,
                    totalBytes: Math.max(totalBytes, loadedBytes),
                    percent: pct,
                    status: 'downloading',
                  },
                }));
              }
            }
          } else {
            const buf = await resp.arrayBuffer();
            chunks.push(buf);
            loadedBytes = buf.byteLength;
          }

          // Smoothly display progress filling on very small local files so the user visibly sees the bar
          if (loadedBytes < 256 * 1024) {
            setDownloads((prev) =>
              prev[app.id]
                ? {
                    ...prev,
                    [app.id]: { ...prev[app.id], percent: 65, loadedBytes },
                  }
                : prev
            );
            await new Promise((r) => setTimeout(r, 180));
          }
        }

        const blob = new Blob(chunks, {
          type: 'application/vnd.android.package-archive',
        });
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', app.apkFileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

        setDownloads((prev) => ({
          ...prev,
          [app.id]: {
            ...(prev[app.id] ?? {
              appId: app.id,
              appName: app.name,
              apkFileName: app.apkFileName,
              iconUrl: app.iconUrl,
              iconTheme: app.iconTheme,
              category: app.category,
            }),
            loadedBytes: Math.max(loadedBytes, totalBytes),
            totalBytes: Math.max(loadedBytes, totalBytes),
            percent: 100,
            status: 'completed',
          },
        }));

        // Persist Firestore counter if signed-in user and app is in Firestore
        if (user && firestoreAppIds.has(app.id)) {
          try {
            const appRef = doc(db, 'apps', app.id);
            const batch = writeBatch(db);
            batch.update(appRef, {
              downloadsCount: increment(1),
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
          } catch (err) {
            console.warn('Download counter Firestore sync skipped:', err);
          }
        }

        setTimeout(() => {
          setDownloads((prev) => {
            if (prev[app.id]?.status !== 'completed') return prev;
            const copy = { ...prev };
            delete copy[app.id];
            return copy;
          });
        }, 4000);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setDownloads((prev) => ({
          ...prev,
          [app.id]: {
            ...(prev[app.id] ?? {
              appId: app.id,
              appName: app.name,
              apkFileName: app.apkFileName,
              iconUrl: app.iconUrl,
              iconTheme: app.iconTheme,
              category: app.category,
              loadedBytes: 0,
              totalBytes: estimatedTotal,
            }),
            percent: 0,
            status: 'error',
            error:
              err instanceof Error
                ? err.message
                : 'Échec du téléchargement de l’APK.',
          },
        }));
      } finally {
        abortControllersRef.current.delete(app.id);
      }
    },
    [firestoreAppIds, user]
  );

  // Real-time subscription to comments + current user's rating for an app
  const subscribeAppDetails = useCallback(
    (
      appId: string,
      onData: (res: { comments: AppComment[]; userScore: number | null; loading: boolean }) => void
    ) => {
      const readLocalFallback = () => {
        let localComments: AppComment[] = [];
        let localScore: number | null = null;
        try {
          const rawComments = localStorage.getItem(LOCAL_COMMENTS_KEY);
          if (rawComments) {
            const parsed = JSON.parse(rawComments) as Record<string, AppComment[]>;
            localComments = parsed[appId] ?? [];
          }
          const rawRatings = localStorage.getItem(LOCAL_RATINGS_KEY);
          if (rawRatings) {
            const parsedRatings = JSON.parse(rawRatings) as Record<string, number>;
            localScore = parsedRatings[appId] ?? null;
          }
        } catch {
          // ignore
        }
        const merged = [...localComments].sort((a, b) => b.createdAtMs - a.createdAtMs);
        return { comments: merged, userScore: localScore };
      };

      if (!firestoreAppIds.has(appId)) {
        const local = readLocalFallback();
        onData({ ...local, loading: false });
        return () => {};
      }

      let latestComments: AppComment[] = [];
      let latestScore: number | null = null;

      const commentsQuery = query(
        collection(db, 'apps', appId, 'comments'),
        orderBy('createdAt', 'desc'),
        limit(50)
      );

      const unsubComments = onSnapshot(
        commentsQuery,
        (snap) => {
          const fsComments: AppComment[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              appId: String(data.appId ?? appId),
              userId: String(data.userId ?? ''),
              userName: String(data.userName ?? 'Utilisateur'),
              userPhotoUrl: String(data.userPhotoUrl ?? ''),
              text: String(data.text ?? ''),
              rating: Number(data.rating ?? 5),
              createdAtMs: toMillis(data.createdAt),
            };
          });
          latestComments = fsComments;
          onData({ comments: latestComments, userScore: latestScore, loading: false });
        },
        () => {
          const local = readLocalFallback();
          onData({ ...local, loading: false });
        }
      );

      let unsubRating = () => {};
      if (user?.uid) {
        unsubRating = onSnapshot(
          doc(db, 'apps', appId, 'ratings', user.uid),
          (ratingSnap) => {
            latestScore = ratingSnap.exists()
              ? Number(ratingSnap.data().score ?? null)
              : null;
            onData({ comments: latestComments, userScore: latestScore, loading: false });
          },
          () => {}
        );
      }

      return () => {
        unsubComments();
        unsubRating();
      };
    },
    [firestoreAppIds, user]
  );

  const loadAppDetails = useCallback(
    async (appId: string): Promise<{ comments: AppComment[]; userScore: number | null }> => {
      if (!firestoreAppIds.has(appId)) {
        return { comments: [], userScore: null };
      }
      try {
        const snap = await getDocs(
          query(collection(db, 'apps', appId, 'comments'), orderBy('createdAt', 'desc'), limit(40))
        );
        const fsComments: AppComment[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            appId: String(data.appId ?? appId),
            userId: String(data.userId ?? ''),
            userName: String(data.userName ?? 'Utilisateur'),
            userPhotoUrl: String(data.userPhotoUrl ?? ''),
            text: String(data.text ?? ''),
            rating: Number(data.rating ?? 5),
            createdAtMs: toMillis(data.createdAt),
          };
        });
        return { comments: fsComments, userScore: null };
      } catch {
        return { comments: [], userScore: null };
      }
    },
    [firestoreAppIds]
  );

  const loadAllAdminFeedback = useCallback(async (): Promise<AdminFeedbackItem[]> => {
    if (!isAdmin) return [];

    const appLookup = new Map(apps.map((a) => [a.id, a]));
    const items: AdminFeedbackItem[] = [];
    const seenIds = new Set<string>();

    await Promise.all(
      Array.from(firestoreAppIds).map(async (appId) => {
        const appInfo = appLookup.get(appId);
        if (!appInfo) return;
        try {
          const commentsSnap = await getDocs(
            query(collection(db, 'apps', appId, 'comments'), orderBy('createdAt', 'desc'), limit(50))
          );
          const commentUserIds = new Set<string>();
          for (const d of commentsSnap.docs) {
            const data = d.data();
            const uid = String(data.userId ?? '');
            if (uid) commentUserIds.add(uid);
            const itemId = `${appId}:${d.id}`;
            if (!seenIds.has(itemId)) {
              seenIds.add(itemId);
              items.push({
                id: d.id,
                appId,
                appName: appInfo.name,
                appCategory: appInfo.category,
                appIconUrl: appInfo.iconUrl,
                appIconTheme: appInfo.iconTheme,
                userId: uid,
                userName: String(data.userName ?? 'Utilisateur'),
                rating: Number(data.rating ?? 5),
                text: String(data.text ?? ''),
                createdAtMs: toMillis(data.createdAt),
                kind: 'comment',
              });
            }
          }

          const ratingsSnap = await getDocs(
            query(collection(db, 'apps', appId, 'ratings'), limit(50))
          );
          for (const d of ratingsSnap.docs) {
            const data = d.data();
            const uid = String(data.userId ?? d.id);
            if (commentUserIds.has(uid)) continue;
            items.push({
              id: `rating_${d.id}`,
              appId,
              appName: appInfo.name,
              appCategory: appInfo.category,
              appIconUrl: appInfo.iconUrl,
              appIconTheme: appInfo.iconTheme,
              userId: uid,
              userName: String(data.userName ?? 'Utilisateur'),
              rating: Number(data.score ?? 5),
              text: '',
              createdAtMs: toMillis(data.updatedAt || data.createdAt),
              kind: 'rating',
            });
          }
        } catch (err) {
          console.warn(`Admin feedback fetch skipped for ${appId}:`, err);
        }
      })
    );

    try {
      const rawComments = localStorage.getItem(LOCAL_COMMENTS_KEY);
      if (rawComments) {
        const parsed = JSON.parse(rawComments) as Record<string, AppComment[]>;
        for (const [appId, list] of Object.entries(parsed)) {
          const appInfo = appLookup.get(appId);
          if (!appInfo) continue;
          for (const c of list) {
            const itemId = `${appId}:${c.id}`;
            if (seenIds.has(itemId)) continue;
            seenIds.add(itemId);
            items.push({
              id: c.id,
              appId,
              appName: appInfo.name,
              appCategory: appInfo.category,
              appIconUrl: appInfo.iconUrl,
              appIconTheme: appInfo.iconTheme,
              userId: c.userId,
              userName: c.userName,
              rating: c.rating,
              text: c.text,
              createdAtMs: c.createdAtMs,
              kind: 'comment',
            });
          }
        }
      }
    } catch {
      // ignore
    }

    return items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [apps, firestoreAppIds, isAdmin]);

  const submitRating = useCallback(
    async (app: MobileApp, score: number, previousUserScore: number | null) => {
      if (!user) {
        throw new Error('AUTH_REQUIRED');
      }

      const nextStats = computeUpdatedRatingStats(
        { ratingSum: app.ratingSum, ratingCount: app.ratingCount },
        previousUserScore,
        score
      );

      if (!firestoreAppIds.has(app.id)) {
        try {
          const rawRatings = localStorage.getItem(LOCAL_RATINGS_KEY);
          const parsed = rawRatings ? (JSON.parse(rawRatings) as Record<string, number>) : {};
          parsed[app.id] = score;
          localStorage.setItem(LOCAL_RATINGS_KEY, JSON.stringify(parsed));
        } catch {
          // ignore
        }
        setApps((prev) =>
          prev.map((item) => (item.id === app.id ? { ...item, ...nextStats } : item))
        );
        return nextStats;
      }

      const ratingRef = doc(db, 'apps', app.id, 'ratings', user.uid);
      const appRef = doc(db, 'apps', app.id);
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Utilisateur').slice(
        0,
        80
      );

      try {
        const existingRating = await getDoc(ratingRef);
        const batch = writeBatch(db);
        if (existingRating.exists()) {
          batch.update(ratingRef, {
            score,
            userName: displayName,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ratingRef, {
            appId: app.id,
            userId: user.uid,
            userName: displayName,
            score,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        batch.update(appRef, {
          ratingSum: nextStats.ratingSum,
          ratingCount: nextStats.ratingCount,
          averageRating: nextStats.averageRating,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        return nextStats;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `apps/${app.id}/ratings/${user.uid}`);
      }
    },
    [firestoreAppIds, user]
  );

  const submitComment = useCallback(
    async (app: MobileApp, text: string, rating: number): Promise<AppComment> => {
      if (!user) {
        throw new Error('AUTH_REQUIRED');
      }
      const trimmed = text.trim();
      const commentId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Utilisateur').slice(
        0,
        80
      );
      const photoUrl = (user.photoURL || '').slice(0, 500);

      const newComment: AppComment = {
        id: commentId,
        appId: app.id,
        userId: user.uid,
        userName: displayName,
        userPhotoUrl: photoUrl,
        text: trimmed,
        rating,
        createdAtMs: Date.now(),
      };

      if (!firestoreAppIds.has(app.id)) {
        try {
          const rawComments = localStorage.getItem(LOCAL_COMMENTS_KEY);
          const parsed = rawComments
            ? (JSON.parse(rawComments) as Record<string, AppComment[]>)
            : {};
          parsed[app.id] = [newComment, ...(parsed[app.id] ?? [])];
          localStorage.setItem(LOCAL_COMMENTS_KEY, JSON.stringify(parsed));
        } catch {
          // ignore
        }
        setApps((prev) =>
          prev.map((item) =>
            item.id === app.id
              ? { ...item, commentsCount: item.commentsCount + 1 }
              : item
          )
        );
        return newComment;
      }

      try {
        const commentRef = doc(db, 'apps', app.id, 'comments', commentId);
        const appRef = doc(db, 'apps', app.id);
        const batch = writeBatch(db);
        batch.set(commentRef, {
          appId: app.id,
          userId: user.uid,
          userName: displayName,
          userPhotoUrl: photoUrl,
          text: trimmed,
          rating,
          createdAt: serverTimestamp(),
        });
        batch.update(appRef, {
          commentsCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return newComment;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `apps/${app.id}/comments/${commentId}`);
      }
    },
    [firestoreAppIds, user]
  );

  const deleteComment = useCallback(
    async (appId: string, commentId: string) => {
      if (!user) return;
      if (!firestoreAppIds.has(appId)) {
        try {
          const rawComments = localStorage.getItem(LOCAL_COMMENTS_KEY);
          if (rawComments) {
            const parsed = JSON.parse(rawComments) as Record<string, AppComment[]>;
            parsed[appId] = (parsed[appId] ?? []).filter((c) => c.id !== commentId);
            localStorage.setItem(LOCAL_COMMENTS_KEY, JSON.stringify(parsed));
          }
        } catch {
          // ignore
        }
        return;
      }
      try {
        await deleteDoc(doc(db, 'apps', appId, 'comments', commentId));
        if (isAdmin) {
          const target = apps.find((a) => a.id === appId);
          if (target && target.commentsCount > 0) {
            const batch = writeBatch(db);
            batch.update(doc(db, 'apps', appId), {
              commentsCount: Math.max(0, target.commentsCount - 1),
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `apps/${appId}/comments/${commentId}`);
      }
    },
    [apps, firestoreAppIds, isAdmin, user]
  );

  const saveAnnouncement = useCallback(
    async (payload: AnnouncementFormPayload, existing?: AppAnnouncement | null) => {
      if (!user || !isAdmin) {
        throw new Error('Connexion avec le compte administrateur Google requise.');
      }

      const rawSlug = payload.title
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 36);

      const annId = existing?.id ?? `ann-${rawSlug || 'info'}-${Date.now().toString(36)}`;
      const annRef = doc(db, 'announcements', annId);
      const data = {
        title: payload.title.trim().slice(0, 100),
        message: payload.message.trim().slice(0, 600),
        badge: (payload.badge.trim() || 'Annonce').slice(0, 32),
        imageUrl: payload.imageUrl.trim().slice(0, 500),
        linkedAppId: payload.linkedAppId.trim().slice(0, 128),
        linkedAppName: payload.linkedAppName.trim().slice(0, 80),
        ctaLabel: payload.ctaLabel.trim().slice(0, 40),
        active: Boolean(payload.active),
      };

      try {
        const batch = writeBatch(db);
        if (existing) {
          batch.update(annRef, {
            ...data,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(annRef, {
            ...data,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        throw new Error(formatWriteError(err));
      }
    },
    [isAdmin, user]
  );

  const toggleAnnouncementActive = useCallback(
    async (announcement: AppAnnouncement) => {
      if (!user || !isAdmin) return;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'announcements', announcement.id), {
          active: !announcement.active,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        throw new Error(formatWriteError(err));
      }
    },
    [isAdmin, user]
  );

  const deleteAnnouncement = useCallback(
    async (announcement: AppAnnouncement) => {
      if (!user || !isAdmin) return;
      try {
        await deleteDoc(doc(db, 'announcements', announcement.id));
      } catch (err) {
        throw new Error(formatWriteError(err));
      }
    },
    [isAdmin, user]
  );

  const deleteAllApps = useCallback(async () => {
    if (!user || !isAdmin) return;
    try {
      const token = await user.getIdToken();
      await Promise.all(
        apps.map(async (app) => {
          if (app.apkUrl.startsWith('/api/apks/file/')) {
            const storedName = decodeURIComponent(
              app.apkUrl.replace('/api/apks/file/', '').split('?')[0]
            );
            await fetch(`/api/admin/apks/${encodeURIComponent(storedName)}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            }).catch(() => null);
          }
        })
      );

      const snapshot = await getDocs(query(collection(db, 'apps'), limit(200)));
      if (!snapshot.empty) {
        const batch = writeBatch(db);
        for (const docSnap of snapshot.docs) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
      }
    } catch (err) {
      throw new Error(formatWriteError(err));
    }
  }, [apps, isAdmin, user]);

  const saveApp = useCallback(
    async (payload: AppFormPayload, existingApp?: MobileApp | null) => {
      if (!user || !isAdmin) {
        throw new Error('Connexion avec le compte administrateur Google requise.');
      }

      const rawSlug = payload.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);

      const appId = existingApp?.id ?? `${rawSlug || 'app'}-${Date.now().toString(36)}`;
      const normalized = normalizeAppPayload(appId, payload);
      const appRef = doc(db, 'apps', appId);
      const isExistingInFirestore = existingApp ? firestoreAppIds.has(existingApp.id) : false;

      try {
        const batch = writeBatch(db);
        if (isExistingInFirestore && existingApp) {
          batch.update(appRef, {
            ...normalized,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(appRef, {
            ...normalized,
            downloadsCount: Math.max(0, Math.round(existingApp?.downloadsCount ?? 0)),
            ratingSum: existingApp?.ratingSum ?? 0,
            ratingCount: Math.max(0, Math.round(existingApp?.ratingCount ?? 0)),
            averageRating: existingApp?.averageRating ?? 0,
            commentsCount: Math.max(0, Math.round(existingApp?.commentsCount ?? 0)),
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        console.error('saveApp Firestore error:', err);
        throw new Error(formatWriteError(err));
      }
    },
    [firestoreAppIds, isAdmin, user]
  );

  const publishAppUpdate = useCallback(
    async (
      app: MobileApp,
      update: {
        version: string;
        minAndroid?: string;
        apkFileName: string;
        apkUrl: string;
        fileSizeMb: number;
        sha256: string;
        changelog: string;
      }
    ) => {
      if (!user || !isAdmin) {
        throw new Error('Connexion avec le compte administrateur Google requise.');
      }

      const payload: AppFormPayload = {
        name: app.name,
        developer: app.developer,
        packageName: app.packageName,
        category: app.category,
        tagline: app.tagline,
        description: app.description,
        version: update.version,
        minAndroid: update.minAndroid || app.minAndroid,
        apkFileName: update.apkFileName,
        apkUrl: update.apkUrl,
        fileSizeMb: update.fileSizeMb,
        sha256: update.sha256,
        iconUrl: app.iconUrl,
        screenshots: app.screenshots ?? [],
        iconTheme: app.iconTheme,
        changelog: update.changelog,
        featured: app.featured,
        published: true,
      };

      await saveApp(payload, app);
    },
    [isAdmin, saveApp, user]
  );

  const togglePublished = useCallback(
    async (app: MobileApp) => {
      if (!user || !isAdmin) return;
      if (!firestoreAppIds.has(app.id)) {
        await saveApp({ ...app, published: !app.published }, app);
        return;
      }
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'apps', app.id), {
          published: !app.published,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        throw new Error(formatWriteError(err));
      }
    },
    [firestoreAppIds, isAdmin, saveApp, user]
  );

  const deleteApp = useCallback(
    async (app: MobileApp) => {
      if (!user || !isAdmin) return;
      if (app.apkUrl.startsWith('/api/apks/file/')) {
        const storedName = decodeURIComponent(
          app.apkUrl.replace('/api/apks/file/', '').split('?')[0]
        );
        const token = await user.getIdToken();
        await fetch(`/api/admin/apks/${encodeURIComponent(storedName)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null);
      }

      if (firestoreAppIds.has(app.id)) {
        try {
          await deleteDoc(doc(db, 'apps', app.id));
        } catch (err) {
          throw new Error(formatWriteError(err));
        }
      } else {
        setApps((prev) => prev.filter((item) => item.id !== app.id));
      }
    },
    [firestoreAppIds, isAdmin, user]
  );

  return {
    user,
    authReady,
    isAdmin,
    apps,
    announcements,
    firestoreCount: firestoreAppIds.size,
    loading,
    error,
    downloads,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    signOutUser,
    downloadAppApk,
    cancelDownload,
    dismissDownload,
    subscribeAppDetails,
    loadAppDetails,
    loadAllAdminFeedback,
    submitRating,
    submitComment,
    deleteComment,
    saveApp,
    publishAppUpdate,
    togglePublished,
    deleteApp,
    deleteAllApps,
    saveAnnouncement,
    toggleAnnouncementActive,
    deleteAnnouncement,
  };
}

