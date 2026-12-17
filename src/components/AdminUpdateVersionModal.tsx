import { useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { ArrowUpCircle, Check, FileArchive, Upload, X } from 'lucide-react';
import type { MobileApp } from '../types/app';
import {
  computeBrowserSha256,
  inspectApkFileMetadata,
} from '../utils/apkInspector';
import { uploadApkWithProgress } from '../utils/apkUploader';
import {
  formatFileSize,
  generateDeterministicSha256,
  sanitizeApkFileName,
} from '../utils/catalogLogic';
import { AppIcon } from './AppIcon';

interface AdminUpdateVersionModalProps {
  user: User;
  apps: MobileApp[];
  initialApp?: MobileApp | null;
  onClose: () => void;
  onPublishUpdate: (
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
  ) => Promise<void>;
}

function suggestNextVersion(current: string): string {
  const parts = current.trim().split('.');
  if (parts.length === 3 && /^\d+$/.test(parts[2])) {
    return `${parts[0]}.${parts[1]}.${Number(parts[2]) + 1}`;
  }
  return `${current.trim() || '1.0'}.1`;
}

export function AdminUpdateVersionModal({
  user,
  apps,
  initialApp,
  onClose,
  onPublishUpdate,
}: AdminUpdateVersionModalProps) {
  const [selectedAppId, setSelectedAppId] = useState<string>(
    initialApp?.id ?? apps[0]?.id ?? ''
  );

  const selectedApp = useMemo(
    () => apps.find((a) => a.id === selectedAppId) ?? apps[0] ?? null,
    [apps, selectedAppId]
  );

  const [version, setVersion] = useState<string>(
    suggestNextVersion(initialApp?.version ?? apps[0]?.version ?? '1.0.0')
  );
  const [minAndroid, setMinAndroid] = useState<string>(
    initialApp?.minAndroid ?? apps[0]?.minAndroid ?? 'Android 10+'
  );
  const [changelog, setChangelog] = useState<string>('');
  const [apkFileName, setApkFileName] = useState<string>('');
  const [apkUrl, setApkUrl] = useState<string>('');
  const [fileSizeMb, setFileSizeMb] = useState<number>(
    initialApp?.fileSizeMb ?? apps[0]?.fileSizeMb ?? 12.5
  );
  const [sha256, setSha256] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectAppChange = (nextId: string) => {
    setSelectedAppId(nextId);
    const nextApp = apps.find((a) => a.id === nextId);
    if (nextApp) {
      setVersion(suggestNextVersion(nextApp.version));
      setMinAndroid(nextApp.minAndroid);
      setFileSizeMb(nextApp.fileSizeMb);
      setApkFileName('');
      setApkUrl('');
      setSha256('');
      setUploadProgress(0);
      setUploadSuccess(null);
      setErrorMsg(null);
    }
  };

  const handleApkUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setErrorMsg(null);
    setUploadSuccess(null);

    // Instant UI update
    const inspected = inspectApkFileMetadata(
      file.name,
      file.size,
      selectedApp?.developer || 'AppStore Pro Studio'
    );
    setApkFileName(inspected.apkFileName);
    setFileSizeMb(inspected.fileSizeMb);
    setSha256(inspected.fallbackSha256);
    if (inspected.guessedVersion) {
      setVersion(inspected.guessedVersion);
    }

    void computeBrowserSha256(file).then((browserHash) => {
      if (browserHash) setSha256(browserHash);
    });

    setUploading(true);
    setUploadProgress(2);

    try {
      const token = await user.getIdToken();
      const uploaded = await uploadApkWithProgress(file, token, (pct) => {
        setUploadProgress(pct);
      });
      const verifyResp = await fetch(uploaded.apkUrl, { method: 'HEAD' });
      if (!verifyResp.ok) {
        throw new Error(
          'Le fichier APK a été envoyé mais reste inaccessible sur le serveur. Veuillez réessayer.'
        );
      }
      setApkFileName(uploaded.apkFileName);
      setApkUrl(uploaded.apkUrl);
      setFileSizeMb(uploaded.fileSizeMb);
      if (uploaded.sha256) {
        setSha256(uploaded.sha256);
      }
      setUploadSuccess(
        `Nouvel APK prêt (${uploaded.apkFileName} · ${uploaded.fileSizeMb} Mo)`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erreur réseau lors du téléversement du fichier APK.'
      );
      setUploadProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;

    const cleanVersion = version.trim();
    if (!cleanVersion) {
      setErrorMsg('Veuillez indiquer le nouveau numéro de version.');
      return;
    }

    if (!apkUrl.trim()) {
      setErrorMsg(
        'Veuillez sélectionner et téléverser le nouveau fichier .apk avant de publier la mise à jour.'
      );
      return;
    }

    const finalFileName = sanitizeApkFileName(
      apkFileName || `${selectedApp.name}-${cleanVersion}.apk`
    );
    const finalUrl = apkUrl.trim();
    const finalSha =
      sha256.trim() ||
      generateDeterministicSha256(
        `${selectedApp.id}:${cleanVersion}:${finalFileName}`
      );

    setSaving(true);
    setErrorMsg(null);
    try {
      await onPublishUpdate(selectedApp, {
        version: cleanVersion,
        minAndroid: minAndroid.trim() || selectedApp.minAndroid,
        apkFileName: finalFileName,
        apkUrl: finalUrl,
        fileSizeMb: Number(fileSizeMb) > 0 ? Number(fileSizeMb) : selectedApp.fileSizeMb,
        sha256: finalSha,
        changelog:
          changelog.trim() ||
          `Mise à jour vers la version ${cleanVersion} : améliorations de stabilité et performances.`,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de publier la nouvelle version.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/65 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-version-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <ArrowUpCircle className="w-5 h-5 text-[#01875F] dark:text-emerald-400" />
            <h2
              id="update-version-title"
              className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50"
            >
              Publier une mise à jour APK
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre de mise à jour"
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label
              htmlFor="update-app-select"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              Application à mettre à jour
            </label>
            <select
              id="update-app-select"
              value={selectedApp?.id ?? ''}
              onChange={(e) => handleSelectAppChange(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100"
            >
              {apps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} (actuelle : v{a.version})
                </option>
              ))}
            </select>
          </div>

          {selectedApp && (
            <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              <AppIcon
                name={selectedApp.name}
                iconUrl={selectedApp.iconUrl}
                iconTheme={selectedApp.iconTheme}
                category={selectedApp.category}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  {selectedApp.name}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Version en ligne : v{selectedApp.version} · {formatFileSize(selectedApp.fileSizeMb)}
                </p>
              </div>
            </div>
          )}

          {/* Upload new APK with chunked progress */}
          <div className="border border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl p-4 bg-zinc-50 dark:bg-zinc-950 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-[#01875F]/10 text-[#01875F] dark:text-emerald-400">
                  <FileArchive className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Nouveau fichier .apk
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {apkFileName
                      ? `Sélectionné : ${apkFileName} (${fileSizeMb} Mo)`
                      : 'Sélectionnez la nouvelle build APK.'}
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-4 h-4" />
                <span>
                  {uploading ? `Envoi ${uploadProgress}%` : apkFileName ? 'Changer le .apk' : 'Choisir le .apk'}
                </span>
                <input
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  onChange={handleApkUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {uploading && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                  <span>Envoi de la mise à jour APK...</span>
                  <span className="font-bold">{uploadProgress}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={uploadProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-[#01875F] dark:bg-emerald-500 transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {uploadSuccess && !uploading && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#01875F] dark:text-emerald-400">
                <Check className="w-4 h-4" />
                <span>{uploadSuccess}</span>
              </p>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="update-version-input"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Nouvelle version
              </label>
              <input
                id="update-version-input"
                type="text"
                required
                maxLength={32}
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="Ex. 2.5.0"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm font-mono text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="update-android-input"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Android minimum
              </label>
              <input
                id="update-android-input"
                type="text"
                maxLength={32}
                value={minAndroid}
                onChange={(e) => setMinAndroid(e.target.value)}
                placeholder="Android 10+"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="update-changelog-input"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
            >
              Nouveautés de cette mise à jour
            </label>
            <textarea
              id="update-changelog-input"
              rows={3}
              required
              maxLength={2000}
              value={changelog}
              onChange={(e) => setChangelog(e.target.value)}
              placeholder="Décrivez les améliorations, correctifs ou nouvelles fonctionnalités..."
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving || uploading || !selectedApp}
              className="px-5 py-2 rounded-lg bg-[#01875F] hover:bg-[#016d4c] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving ? 'Publication...' : 'Publier la nouvelle version'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
