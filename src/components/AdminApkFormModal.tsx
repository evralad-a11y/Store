import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FileArchive,
  ImagePlus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  APP_CATEGORIES,
  ICON_THEMES,
  type AppFormPayload,
  type MobileApp,
} from '../types/app';
import {
  computeBrowserSha256,
  inspectApkFileMetadata,
} from '../utils/apkInspector';
import { uploadApkWithProgress } from '../utils/apkUploader';
import {
  generateDeterministicSha256,
  generatePackageName,
  PACKAGE_NAME_REGEX,
  sanitizeApkFileName,
  SHA256_REGEX,
  validateAppInput,
} from '../utils/catalogLogic';
import { AppIcon } from './AppIcon';

interface AdminApkFormModalProps {
  user: User;
  existingApp?: MobileApp | null;
  onClose: () => void;
  onSave: (payload: AppFormPayload, existing?: MobileApp | null) => Promise<void>;
}

export function AdminApkFormModal({
  user,
  existingApp,
  onClose,
  onSave,
}: AdminApkFormModalProps) {
  const [name, setName] = useState(existingApp?.name ?? '');
  const [developer, setDeveloper] = useState(existingApp?.developer ?? '');
  const [packageName, setPackageName] = useState(existingApp?.packageName ?? '');
  const [category, setCategory] = useState<AppFormPayload['category']>(
    existingApp?.category ?? 'Utilitaires'
  );
  const [tagline, setTagline] = useState(existingApp?.tagline ?? '');
  const [description, setDescription] = useState(existingApp?.description ?? '');
  const [version, setVersion] = useState(existingApp?.version ?? '1.0.0');
  const [minAndroid, setMinAndroid] = useState(existingApp?.minAndroid ?? 'Android 10+');
  const [apkFileName, setApkFileName] = useState(existingApp?.apkFileName ?? '');
  const [apkUrl, setApkUrl] = useState(existingApp?.apkUrl ?? '');
  const [fileSizeMb, setFileSizeMb] = useState<number>(existingApp?.fileSizeMb ?? 12.5);
  const [sha256, setSha256] = useState(existingApp?.sha256 ?? '');
  const [iconUrl, setIconUrl] = useState(existingApp?.iconUrl ?? '');
  const [screenshots, setScreenshots] = useState<string[]>(existingApp?.screenshots ?? []);
  const [iconTheme, setIconTheme] = useState<AppFormPayload['iconTheme']>(
    existingApp?.iconTheme ?? 'cobalt'
  );
  const [changelog, setChangelog] = useState(existingApp?.changelog ?? '');
  const [featured, setFeatured] = useState(existingApp?.featured ?? false);
  const [published, setPublished] = useState(existingApp?.published ?? true);

  // Track whether admin manually typed a custom name/version so switching APK files replaces auto-filled values cleanly
  const [nameManuallyEdited, setNameManuallyEdited] = useState(Boolean(existingApp));
  const [versionManuallyEdited, setVersionManuallyEdited] = useState(Boolean(existingApp));
  const [pkgManuallyEdited, setPkgManuallyEdited] = useState(Boolean(existingApp));

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [uploadingApk, setUploadingApk] = useState(false);
  const [apkUploadProgress, setApkUploadProgress] = useState(0);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingScreens, setUploadingScreens] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const handleApkFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setErrors([]);
    setUploadSuccess(null);

    // 1. Instantaneous synchronous UI update so selecting an APK changes form fields right away
    const inspected = inspectApkFileMetadata(
      file.name,
      file.size,
      developer.trim() || 'AppStore Pro Studio'
    );

    setApkFileName(inspected.apkFileName);
    setFileSizeMb(inspected.fileSizeMb);
    setSha256(inspected.fallbackSha256);

    if (!nameManuallyEdited) {
      setName(inspected.guessedName);
    }
    if (!versionManuallyEdited && inspected.guessedVersion) {
      setVersion(inspected.guessedVersion);
    }
    if (!pkgManuallyEdited) {
      setPackageName(inspected.guessedPackageName);
    }

    // Also compute real browser SHA-256 asynchronously for files <= 80 MB
    void computeBrowserSha256(file).then((browserHash) => {
      if (browserHash) {
        setSha256(browserHash);
      }
    });

    // 2. Real chunked upload to server with live progress bar
    setUploadingApk(true);
    setApkUploadProgress(2);

    try {
      const token = await user.getIdToken();
      const uploaded = await uploadApkWithProgress(file, token, (pct) => {
        setApkUploadProgress(pct);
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
        `APK ${uploaded.apkFileName} téléversé et prêt (${uploaded.fileSizeMb} Mo)`
      );
    } catch (err) {
      setErrors([
        err instanceof Error
          ? err.message
          : 'Erreur réseau lors du téléversement du fichier APK.',
      ]);
      setApkUploadProgress(0);
    } finally {
      setUploadingApk(false);
    }
  };

  const uploadMediaImage = async (file: File): Promise<string> => {
    const token = await user.getIdToken();
    const formData = new FormData();
    formData.append('image', file);
    const resp = await fetch('/api/admin/upload-media', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const data = (await resp.json()) as { url?: string; error?: string };
    if (!resp.ok || !data.url) {
      throw new Error(data.error || 'Échec du téléversement de l’image.');
    }
    return data.url;
  };

  const handleLogoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setErrors([]);
    try {
      const url = await uploadMediaImage(file);
      setIconUrl(url);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Impossible d’ajouter le logo.']);
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleScreenshotsSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 8 - screenshots.length);
    if (remainingSlots === 0) {
      setErrors(['Maximum 8 captures d’écran par application.']);
      return;
    }

    setUploadingScreens(true);
    setErrors([]);
    try {
      const selected = files.slice(0, remainingSlots);
      const uploadedUrls: string[] = [];
      for (const file of selected) {
        const url = await uploadMediaImage(file);
        uploadedUrls.push(url);
      }
      setScreenshots((prev) => [...prev, ...uploadedUrls].slice(0, 8));
    } catch (err) {
      setErrors([
        err instanceof Error ? err.message : 'Erreur lors de l’envoi des captures d’écran.',
      ]);
    } finally {
      setUploadingScreens(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!existingApp && !apkUrl.trim()) {
      setErrors([
        'Veuillez d’abord sélectionner et téléverser un fichier .apk réel avant de publier l’application.',
      ]);
      return;
    }

    const cleanName = name.trim();
    const cleanDeveloper = (developer.trim() || 'AppStore Pro Studio').slice(0, 80);
    const cleanVersion = (version.trim() || '1.0.0').slice(0, 32);
    const cleanMinAndroid = (minAndroid.trim() || 'Android 10+').slice(0, 32);
    const rawPkg = packageName.trim();
    const finalPkg = PACKAGE_NAME_REGEX.test(rawPkg)
      ? rawPkg
      : generatePackageName(cleanName || 'app', cleanDeveloper);
    const finalFileName = sanitizeApkFileName(
      apkFileName.trim() || `${cleanName || 'application'}-${cleanVersion}.apk`
    );
    const finalUrl = apkUrl.trim() || existingApp?.apkUrl || '';
    const finalSize =
      Number.isFinite(fileSizeMb) && fileSizeMb > 0 ? Number(fileSizeMb) : 12.5;
    const rawSha = sha256.trim().toLowerCase();
    const finalSha = SHA256_REGEX.test(rawSha)
      ? rawSha
      : generateDeterministicSha256(`${finalPkg}:${cleanVersion}:${finalFileName}`);

    const payload: AppFormPayload = {
      name: cleanName,
      developer: cleanDeveloper,
      packageName: finalPkg,
      category,
      tagline: tagline.trim(),
      description: description.trim(),
      version: cleanVersion,
      minAndroid: cleanMinAndroid,
      apkFileName: finalFileName,
      apkUrl: finalUrl,
      fileSizeMb: finalSize,
      sha256: finalSha,
      iconUrl: iconUrl.trim(),
      screenshots,
      iconTheme,
      changelog: changelog.trim(),
      featured,
      published,
    };

    const validationErrors = validateAppInput(payload);
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSaving(true);
    setErrors([]);
    try {
      await onSave(payload, existingApp);
      onClose();
    } catch (err) {
      setErrors([
        err instanceof Error
          ? err.message
          : 'Erreur lors de l’enregistrement de l’application.',
      ]);
    } finally {
      setSaving(false);
    }
  };

  const isBusy = saving || uploadingApk || uploadingLogo || uploadingScreens;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/65 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-apk-form-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h2
              id="admin-apk-form-title"
              className="text-lg font-bold text-zinc-900 dark:text-zinc-50"
            >
              {existingApp ? `Modifier ${existingApp.name}` : 'Publier une application APK'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Sélectionnez votre fichier .apk : les informations se remplissent automatiquement.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le formulaire"
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-6">
          {/* Step 1: Instant APK Selection + Chunked Upload */}
          <div className="border border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl p-4 sm:p-5 bg-zinc-50 dark:bg-zinc-950 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-lg bg-[#01875F]/10 text-[#01875F] dark:text-emerald-400">
                  <FileArchive className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    1. Fichier APK (.apk)
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {apkFileName
                      ? `Sélectionné : ${apkFileName} (${fileSizeMb} Mo)`
                      : 'Choisissez un fichier .apk : le nom, la version et la taille se mettent à jour instantanément.'}
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-4 h-4" />
                <span>
                  {uploadingApk
                    ? `Envoi ${apkUploadProgress}%`
                    : apkFileName
                    ? 'Changer le .apk'
                    : 'Choisir un .apk'}
                </span>
                <input
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  onChange={handleApkFileSelect}
                  className="sr-only"
                />
              </label>
            </div>

            {uploadingApk && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                  <span>Téléversement du paquet APK sur le serveur...</span>
                  <span className="font-bold">{apkUploadProgress}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={apkUploadProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-[#01875F] dark:bg-emerald-500 transition-all duration-150"
                    style={{ width: `${apkUploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {uploadSuccess && !uploadingApk && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#01875F] dark:text-emerald-400">
                <Check className="w-4 h-4" />
                <span>{uploadSuccess}</span>
              </p>
            )}
          </div>

          {/* Step 2: Visuals (Logo + Screenshots) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 p-4 sm:p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40">
            <div className="md:col-span-5 space-y-3">
              <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wide">
                2. Logo de l’application
              </p>
              <div className="flex items-center gap-4">
                <AppIcon
                  name={name || 'App'}
                  iconUrl={iconUrl}
                  iconTheme={iconTheme}
                  category={category}
                  size="md"
                />
                <div className="space-y-2 flex-1 min-w-0">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-[#01875F] dark:text-emerald-400" />
                    <span>{uploadingLogo ? 'Envoi...' : 'Importer un logo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoSelect}
                      className="sr-only"
                    />
                  </label>
                  {iconUrl && (
                    <button
                      type="button"
                      onClick={() => setIconUrl('')}
                      className="block text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Retirer le logo
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label
                  htmlFor="apk-theme"
                  className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Couleur d’icône (si aucun logo)
                </label>
                <select
                  id="apk-theme"
                  value={iconTheme}
                  onChange={(e) => setIconTheme(e.target.value as AppFormPayload['iconTheme'])}
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                >
                  {ICON_THEMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="md:col-span-7 space-y-3 md:border-l md:border-zinc-200 md:dark:border-zinc-800 md:pl-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wide">
                  Captures d’écran ({screenshots.length}/8)
                </p>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-white text-xs font-semibold cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{uploadingScreens ? 'Envoi...' : 'Ajouter des captures'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={handleScreenshotsSelect}
                    className="sr-only"
                  />
                </label>
              </div>

              {screenshots.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 py-5 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
                  Aucune capture ajoutée. Sélectionnez 1 à 8 images d’aperçu de l’application.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {screenshots.map((src, idx) => (
                    <div
                      key={`${src}-${idx}`}
                      className="relative group aspect-video rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900"
                    >
                      <img
                        src={src}
                        alt={`Capture ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setScreenshots((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Supprimer la capture ${idx + 1}`}
                        className="absolute top-1 right-1 p-1 rounded-full bg-zinc-950/80 text-white hover:bg-red-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {errors.length > 0 && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 space-y-1">
              {errors.map((err, idx) => (
                <p key={idx} className="text-xs text-red-700 dark:text-red-300">
                  {err}
                </p>
              ))}
            </div>
          )}

          {/* Step 3: Essential App Info */}
          <div className="space-y-4">
            <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wide">
              3. Informations de la fiche Play Store
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="apk-name"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                >
                  Nom de l’application *
                </label>
                <input
                  id="apk-name"
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameManuallyEdited(e.target.value.trim().length > 0);
                  }}
                  placeholder="Ex. Nova Scanner Pro"
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="apk-developer"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                >
                  Développeur / Éditeur *
                </label>
                <input
                  id="apk-developer"
                  type="text"
                  required
                  maxLength={80}
                  value={developer}
                  onChange={(e) => setDeveloper(e.target.value)}
                  placeholder="Ex. Studio Lumière"
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="apk-category"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                >
                  Catégorie
                </label>
                <select
                  id="apk-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AppFormPayload['category'])}
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                >
                  {APP_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="apk-version"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                  >
                    Version *
                  </label>
                  <input
                    id="apk-version"
                    type="text"
                    required
                    maxLength={32}
                    value={version}
                    onChange={(e) => {
                      setVersion(e.target.value);
                      setVersionManuallyEdited(e.target.value.trim().length > 0);
                    }}
                    placeholder="1.0.0"
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm font-mono text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="apk-android"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                  >
                    Android min.
                  </label>
                  <input
                    id="apk-android"
                    type="text"
                    maxLength={32}
                    value={minAndroid}
                    onChange={(e) => setMinAndroid(e.target.value)}
                    placeholder="Android 10+"
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="apk-tagline"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Phrase d’accroche courte *
              </label>
              <input
                id="apk-tagline"
                type="text"
                required
                maxLength={140}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Résumé clair en une phrase affiché dans les listes"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="apk-description"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Description complète *
              </label>
              <textarea
                id="apk-description"
                rows={3}
                required
                maxLength={4000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Présentez les fonctionnalités clés de l’application..."
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="apk-changelog"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Notes de version (optionnel)
              </label>
              <textarea
                id="apk-changelog"
                rows={2}
                maxLength={2000}
                value={changelog}
                onChange={(e) => setChangelog(e.target.value)}
                placeholder="Nouveautés apportées par cette version..."
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Collapsible Advanced Technical Fields */}
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full flex items-center justify-between px-4 py-3 bg-zinc-50 dark:bg-zinc-950 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
            >
              <span>Paramètres techniques avancés (remplis automatiquement)</span>
              {showAdvanced ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {showAdvanced && (
              <div className="p-4 space-y-3 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="apk-package"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Package ID
                    </label>
                    <input
                      id="apk-package"
                      type="text"
                      maxLength={120}
                      value={packageName}
                      onChange={(e) => {
                        setPackageName(e.target.value);
                        setPkgManuallyEdited(e.target.value.trim().length > 0);
                      }}
                      placeholder="Auto (ex. com.studio.monapp)"
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="apk-filename"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Nom du fichier .apk
                    </label>
                    <input
                      id="apk-filename"
                      type="text"
                      maxLength={160}
                      value={apkFileName}
                      onChange={(e) => setApkFileName(e.target.value)}
                      placeholder="Auto (mon-app-1.0.0.apk)"
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="apk-size"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Taille (Mo)
                    </label>
                    <input
                      id="apk-size"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="4096"
                      value={fileSizeMb}
                      onChange={(e) => setFileSizeMb(Number(e.target.value))}
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="apk-url"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Lien APK personnalisé
                    </label>
                    <input
                      id="apk-url"
                      type="text"
                      maxLength={500}
                      value={apkUrl}
                      onChange={(e) => setApkUrl(e.target.value)}
                      placeholder="Auto"
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-300 text-[#01875F]"
              />
              <span>Publier immédiatement sur la boutique</span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-300 text-[#01875F]"
              />
              <span>Mettre en avant à la une</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="px-6 py-2.5 rounded-lg bg-[#01875F] hover:bg-[#016d4c] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving
                ? 'Publication...'
                : uploadingApk
                ? `Envoi APK (${apkUploadProgress}%)...`
                : existingApp
                ? 'Enregistrer les modifications'
                : 'Publier l’application'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
