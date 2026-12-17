import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  Download,
  Image as ImageIcon,
  MessageSquare,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { AppComment, DownloadProgressState, MobileApp } from '../types/app';
import {
  computeRatingDistribution,
  formatDownloads,
  formatFileSize,
  type RankedApp,
} from '../utils/catalogLogic';
import { AppIcon } from './AppIcon';
import { StarRating } from './StarRating';

interface AppDetailPageProps {
  app: RankedApp;
  similarApps: RankedApp[];
  downloadState?: DownloadProgressState;
  user: User | null;
  isAdmin: boolean;
  onBack: () => void;
  onSelectApp: (app: RankedApp) => void;
  onDownload: (app: MobileApp) => void;
  onCancelDownload: (appId: string) => void;
  onOpenAuth: (mode: 'register' | 'login') => void;
  subscribeAppDetails: (
    appId: string,
    onData: (res: { comments: AppComment[]; userScore: number | null; loading: boolean }) => void
  ) => () => void;
  onSubmitRating: (
    app: MobileApp,
    score: number,
    prevScore: number | null
  ) => Promise<{ ratingSum: number; ratingCount: number; averageRating: number }>;
  onSubmitComment: (
    app: MobileApp,
    text: string,
    rating: number
  ) => Promise<AppComment>;
  onDeleteComment: (appId: string, commentId: string) => Promise<void>;
}

export function AppDetailPage({
  app,
  similarApps,
  downloadState,
  user,
  isAdmin,
  onBack,
  onSelectApp,
  onDownload,
  onCancelDownload,
  onOpenAuth,
  subscribeAppDetails,
  onSubmitRating,
  onSubmitComment,
  onDeleteComment,
}: AppDetailPageProps) {
  const [comments, setComments] = useState<AppComment[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [userScore, setUserScore] = useState<number | null>(null);
  const [selectedScore, setSelectedScore] = useState<number>(5);
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const ratingBars = useMemo(
    () => computeRatingDistribution(app.averageRating, app.ratingCount),
    [app.averageRating, app.ratingCount]
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setFeedback(null);
    setCommentText('');
    setLoadingDetails(true);

    const unsubscribe = subscribeAppDetails(app.id, (res) => {
      setComments(res.comments);
      setUserScore(res.userScore);
      if (res.userScore) {
        setSelectedScore(res.userScore);
      }
      setLoadingDetails(res.loading);
    });

    return () => {
      unsubscribe();
    };
  }, [app.id, subscribeAppDetails]);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const handleVoteOnly = async (score: number) => {
    setSelectedScore(score);
    if (!user) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await onSubmitRating(app, score, userScore);
      setUserScore(score);
      setFeedback(`Note de ${score}/5 enregistrée en temps réel.`);
    } catch {
      setFeedback('Impossible d’enregistrer votre note.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCommentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const trimmed = commentText.trim();
    if (trimmed.length < 2) {
      setFeedback('Veuillez saisir un avis d’au moins 2 caractères.');
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      if (userScore !== selectedScore) {
        await onSubmitRating(app, selectedScore, userScore);
        setUserScore(selectedScore);
      }
      const created = await onSubmitComment(app, trimmed, selectedScore);
      setComments((prev) =>
        prev.some((c) => c.id === created.id) ? prev : [created, ...prev]
      );
      setCommentText('');
      setFeedback('Votre commentaire et votre note ont été publiés.');
    } catch {
      setFeedback('Erreur lors de la publication du commentaire.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveComment = async (commentId: string) => {
    await onDeleteComment(app.id, commentId);
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  };

  const updatedDateLabel = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(app.updatedAtMs));

  const isDownloading = downloadState?.status === 'downloading';
  const isDownloaded = downloadState?.status === 'completed';

  return (
    <article className="space-y-8" aria-labelledby="detail-app-title">
      {/* Top Play Store Back Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs sm:text-sm font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour au catalogue</span>
        </button>

        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="font-semibold text-[#01875F] dark:text-emerald-400 tabular-nums">
            #{app.categoryRank}
          </span>
          <span aria-hidden="true">·</span>
          <span>{app.category}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">v{app.version}</span>
        </div>
      </div>

      {/* Play Store Hero Header */}
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-5 sm:gap-6">
            <AppIcon
              name={app.name}
              iconUrl={app.iconUrl}
              iconTheme={app.iconTheme}
              category={app.category}
              size="lg"
            />
            <div className="space-y-1.5 min-w-0">
              <h1
                id="detail-app-title"
                className="text-2xl sm:text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50"
              >
                {app.name}
              </h1>
              <p className="text-sm sm:text-base font-semibold text-[#01875F] dark:text-emerald-400">
                {app.developer}
              </p>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                APK Android vérifié · {app.minAndroid} · Mis à jour le {updatedDateLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-stretch md:items-end gap-2.5 shrink-0 md:min-w-[260px]">
            {isDownloading || isDownloaded ? (
              <div className="w-full p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 space-y-2">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-[#01875F] dark:text-emerald-400 inline-flex items-center gap-1.5">
                    {isDownloaded ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Téléchargement terminé</span>
                      </>
                    ) : (
                      <span>
                        Téléchargement ({formatFileSize(downloadState.loadedBytes / (1024 * 1024))} /{' '}
                        {formatFileSize(downloadState.totalBytes / (1024 * 1024))})
                      </span>
                    )}
                  </span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-50">
                    {downloadState.percent}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`Progression du téléchargement de ${app.name}`}
                  aria-valuenow={downloadState.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="w-full h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full bg-[#01875F] dark:bg-emerald-500 transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isDownloading ? 'progress-sheen' : ''
                    }`}
                    style={{ width: `${downloadState.percent}%` }}
                  />
                </div>
                {isDownloading && (
                  <button
                    type="button"
                    onClick={() => onCancelDownload(app.id)}
                    className="text-[11px] font-medium text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400 cursor-pointer"
                  >
                    Annuler le téléchargement
                  </button>
                )}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onDownload(app)}
                  className="inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  <span>Installer l’APK ({formatFileSize(app.fileSizeMb)})</span>
                </button>
                <span className="inline-flex items-center justify-center md:justify-end gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <Check className="w-3.5 h-3.5 text-[#01875F] dark:text-emerald-400" />
                  APK Android vérifié
                </span>
              </>
            )}
          </div>
        </div>

        {/* Play Store Metrics Bar */}
        <div className="grid grid-cols-3 divide-x divide-zinc-200 dark:divide-zinc-800 py-4 border-y border-zinc-200 dark:border-zinc-800 text-center bg-zinc-50/60 dark:bg-zinc-900/40 rounded-xl">
          <div className="px-2">
            <p className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50 tabular-nums inline-flex items-center gap-1">
              <span>{app.averageRating.toFixed(1)}</span>
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {app.ratingCount} avis
            </p>
          </div>
          <div className="px-2">
            <p
              className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50 tabular-nums"
              title={`${app.downloadsCount.toLocaleString('fr-FR')} téléchargements`}
            >
              {formatDownloads(app.downloadsCount)}+
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Téléchargements
            </p>
          </div>
          <div className="px-2">
            <p className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50 tabular-nums">
              {formatFileSize(app.fileSizeMb)}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Taille APK
            </p>
          </div>
        </div>
      </section>

      {/* Play Store Screenshots Strip */}
      {app.screenshots && app.screenshots.length > 0 && (
        <section className="space-y-3" aria-label="Captures d'écran de l'application">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#01875F] dark:text-emerald-400" />
              <span>Captures d’écran</span>
            </h2>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {app.screenshots.length} aperçu{app.screenshots.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="flex items-stretch gap-4 overflow-x-auto pb-2 snap-x snap-mandatory">
            {app.screenshots.map((src, idx) => (
              <button
                key={`${src}-${idx}`}
                type="button"
                onClick={() => setLightboxImage(src)}
                className="group app-card-interactive shrink-0 snap-start rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 hover:-translate-y-0.5 hover:border-[#01875F]/60 hover:shadow-md active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#01875F]"
                aria-label={`Agrandir la capture d'écran ${idx + 1} de ${app.name}`}
              >
                <img
                  src={src}
                  alt={`Capture d'écran ${idx + 1} de ${app.name}`}
                  referrerPolicy="no-referrer"
                  className="h-48 sm:h-60 md:h-64 w-auto max-w-[340px] sm:max-w-[420px] object-cover transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
                />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Description + Technical Metadata */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-2.5">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              À propos de cette application
            </h2>
            <p className="text-sm sm:text-base font-medium text-zinc-800 dark:text-zinc-200">
              {app.tagline}
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-zinc-600 dark:text-zinc-300 whitespace-pre-line">
              {app.description}
            </p>
          </div>

          {app.changelog && (
            <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Nouveautés de la version {app.version}
              </h3>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 whitespace-pre-line">
                {app.changelog}
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4 h-fit">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            Sécurité & Informations APK
          </h2>
          <dl className="space-y-3 text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-500 dark:text-zinc-400">Catégorie</dt>
              <dd className="font-semibold text-zinc-900 dark:text-zinc-100">
                {app.category}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-500 dark:text-zinc-400">Version actuelle</dt>
              <dd className="font-mono text-zinc-900 dark:text-zinc-100">
                v{app.version}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-500 dark:text-zinc-400">Compatibilité</dt>
              <dd className="text-zinc-900 dark:text-zinc-100">{app.minAndroid}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-500 dark:text-zinc-400">Package ID</dt>
              <dd className="font-mono text-xs text-zinc-900 dark:text-zinc-100 truncate max-w-[200px]">
                {app.packageName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-500 dark:text-zinc-400">Fichier</dt>
              <dd className="font-mono text-xs text-zinc-900 dark:text-zinc-100 truncate max-w-[200px]">
                {app.apkFileName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-zinc-500 dark:text-zinc-400">Téléchargements</dt>
              <dd className="font-mono text-zinc-900 dark:text-zinc-100 tabular-nums">
                {app.downloadsCount.toLocaleString('fr-FR')}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Ratings & Comments Section */}
      <section className="pt-8 border-t border-zinc-200 dark:border-zinc-800 space-y-6">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-[#01875F] dark:text-emerald-400" />
          <span>Notes et avis des utilisateurs</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center bg-zinc-50/70 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6">
          <div className="sm:col-span-4 space-y-1.5">
            <p className="text-5xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums">
              {app.averageRating.toFixed(1)}
            </p>
            <StarRating value={app.averageRating} size="md" />
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums pt-1">
              {app.ratingCount} évaluations vérifiées
            </p>
          </div>

          <div className="sm:col-span-8 space-y-2">
            {ratingBars.map((bar) => (
              <div key={bar.stars} className="flex items-center gap-3 text-xs">
                <span className="w-3 font-semibold text-zinc-600 dark:text-zinc-400 tabular-nums">
                  {bar.stars}
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#01875F] dark:bg-emerald-500 transition-all"
                    style={{ width: `${bar.percentage}%` }}
                  />
                </div>
                <span className="w-8 text-right text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {bar.percentage}%
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* User Comment & Rating Box */}
        <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6">
          {user ? (
            <form onSubmit={handleCommentSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    Votre note :
                  </span>
                  <StarRating
                    value={selectedScore}
                    interactive
                    onChange={handleVoteOnly}
                    size="md"
                  />
                </div>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {user.displayName || user.email}
                </span>
              </div>

              <div>
                <label htmlFor="comment-input" className="sr-only">
                  Votre commentaire sur {app.name}
                </label>
                <textarea
                  id="comment-input"
                  rows={3}
                  maxLength={1000}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={`Partagez votre expérience avec ${app.name}...`}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#01875F]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {commentText.length}/1000 caractères
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg bg-[#01875F] hover:bg-[#016d4c] disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {submitting ? 'Publication...' : 'Publier mon avis'}
                </button>
              </div>

              {feedback && (
                <p className="text-xs font-medium text-[#01875F] dark:text-emerald-400">
                  {feedback}
                </p>
              )}
            </form>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Notez cette application
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Créez un compte ou connectez-vous pour attribuer une note étoile et publier un commentaire.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Créer un compte
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-5 py-2.5 rounded-lg bg-[#01875F] hover:bg-[#016d4c] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Se connecter
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Comments List */}
        {loadingDetails ? (
          <div className="space-y-3" aria-busy="true">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl bg-zinc-100 dark:bg-zinc-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : comments.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400 py-6 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
            Aucun commentaire pour le moment. Soyez le premier à partager votre avis.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {comments.map((comment) => {
              const canDelete =
                isAdmin || (user?.uid && comment.userId === user.uid);
              const dateLabel = new Intl.DateTimeFormat('fr-FR', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }).format(new Date(comment.createdAtMs));

              return (
                <li key={comment.id} className="py-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-xs font-semibold text-zinc-700 dark:text-zinc-200 overflow-hidden shrink-0">
                        {comment.userPhotoUrl ? (
                          <img
                            src={comment.userPhotoUrl}
                            alt={comment.userName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          comment.userName.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {comment.userName}
                        </p>
                        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                          <StarRating value={comment.rating} />
                          <span aria-hidden="true">·</span>
                          <span>{dateLabel}</span>
                        </div>
                      </div>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleRemoveComment(comment.id)}
                        aria-label={`Supprimer le commentaire de ${comment.userName}`}
                        className="p-2 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 pl-12">
                    {comment.text}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Similar Apps Section */}
      {similarApps.length > 0 && (
        <section className="pt-8 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Applications similaires
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {similarApps.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectApp(item)}
                className="group app-card-interactive flex items-center gap-3.5 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:-translate-y-0.5 hover:border-[#01875F]/50 dark:hover:border-emerald-500/40 hover:shadow-md hover:shadow-zinc-900/[0.05] dark:hover:shadow-black/35 active:scale-[0.98] text-left cursor-pointer"
              >
                <div className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105">
                  <AppIcon
                    name={item.name}
                    iconUrl={item.iconUrl}
                    iconTheme={item.iconTheme}
                    category={item.category}
                    size="sm"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-[#01875F] dark:group-hover:text-emerald-400 transition-colors truncate">
                    {item.name}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {item.developer}
                  </p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums mt-0.5 inline-flex items-center gap-1">
                    <span>{item.averageRating.toFixed(1)}</span>
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    <span>· {formatFileSize(item.fileSizeMb)}</span>
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Lightbox Viewer */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu de la capture d'écran"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Fermer l'aperçu"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-zinc-900/90 text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt={`Aperçu agrandi de ${app.name}`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </article>
  );
}
