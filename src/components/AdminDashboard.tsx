import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowUpCircle,
  Download,
  Eye,
  EyeOff,
  Lock,
  Megaphone,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  AdminFeedbackItem,
  AnnouncementFormPayload,
  AppAnnouncement,
  AppFormPayload,
  MobileApp,
} from '../types/app';
import { formatDownloads, formatFileSize } from '../utils/catalogLogic';
import { AppIcon } from './AppIcon';
import { AdminAnnouncementModal } from './AdminAnnouncementModal';
import { AdminApkFormModal } from './AdminApkFormModal';
import { AdminUpdateVersionModal } from './AdminUpdateVersionModal';
import { StarRating } from './StarRating';

interface AdminDashboardProps {
  user: User | null;
  isAdmin: boolean;
  apps: MobileApp[];
  announcements: AppAnnouncement[];
  onSignIn: () => void;
  onSaveApp: (payload: AppFormPayload, existing?: MobileApp | null) => Promise<void>;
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
  onTogglePublished: (app: MobileApp) => Promise<void>;
  onDeleteApp: (app: MobileApp) => Promise<void>;
  onDeleteAllApps: () => Promise<void>;
  onSaveAnnouncement: (
    payload: AnnouncementFormPayload,
    existing?: AppAnnouncement | null
  ) => Promise<void>;
  onToggleAnnouncementActive: (announcement: AppAnnouncement) => Promise<void>;
  onDeleteAnnouncement: (announcement: AppAnnouncement) => Promise<void>;
  onDownloadApp: (app: MobileApp) => void;
  onLoadFeedback: () => Promise<AdminFeedbackItem[]>;
  onDeleteComment: (appId: string, commentId: string) => Promise<void>;
}

type AdminTab = 'catalog' | 'announcements' | 'feedback';

export function AdminDashboard({
  user,
  isAdmin,
  apps,
  announcements,
  onSignIn,
  onSaveApp,
  onPublishUpdate,
  onTogglePublished,
  onDeleteApp,
  onDeleteAllApps,
  onSaveAnnouncement,
  onToggleAnnouncementActive,
  onDeleteAnnouncement,
  onDownloadApp,
  onLoadFeedback,
  onDeleteComment,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('catalog');
  const [adminQuery, setAdminQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<MobileApp | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateTargetApp, setUpdateTargetApp] = useState<MobileApp | null>(null);
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<AppAnnouncement | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteAnnId, setConfirmDeleteAnnId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const [feedbackItems, setFeedbackItems] = useState<AdminFeedbackItem[]>([]);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackAppFilter, setFeedbackAppFilter] = useState<string>('all');
  const [feedbackQuery, setFeedbackQuery] = useState('');

  const refreshFeedback = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingFeedback(true);
    try {
      const items = await onLoadFeedback();
      setFeedbackItems(items);
    } finally {
      setLoadingFeedback(false);
    }
  }, [isAdmin, onLoadFeedback]);

  useEffect(() => {
    if (isAdmin) {
      void refreshFeedback();
    }
  }, [isAdmin, refreshFeedback]);

  const filteredApps = useMemo(() => {
    const q = adminQuery.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q) ||
        a.apkFileName.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [adminQuery, apps]);

  const filteredFeedback = useMemo(() => {
    const q = feedbackQuery.trim().toLowerCase();
    return feedbackItems.filter((item) => {
      if (feedbackAppFilter !== 'all' && item.appId !== feedbackAppFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.appName.toLowerCase().includes(q) ||
        item.userName.toLowerCase().includes(q) ||
        item.text.toLowerCase().includes(q)
      );
    });
  }, [feedbackAppFilter, feedbackItems, feedbackQuery]);

  const metrics = useMemo(() => {
    const publishedCount = apps.filter((a) => a.published).length;
    const totalDownloads = apps.reduce((sum, a) => sum + a.downloadsCount, 0);
    const totalComments = apps.reduce((sum, a) => sum + a.commentsCount, 0);
    const rated = apps.filter((a) => a.ratingCount > 0);
    const meanRating =
      rated.length > 0
        ? rated.reduce((sum, a) => sum + a.averageRating, 0) / rated.length
        : 0;
    return { publishedCount, totalDownloads, totalComments, meanRating };
  }, [apps]);

  if (!user || !isAdmin) {
    return (
      <section className="max-w-lg mx-auto my-12 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center space-y-5">
        <div className="w-12 h-12 mx-auto rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            Console Administrateur
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
            {user
              ? 'Ce compte Google ne dispose pas des autorisations d’administration pour publier des APK.'
              : 'Connectez-vous avec votre compte Google administrateur autorisé pour gérer les applications et consulter les avis.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="px-6 py-3 rounded-lg bg-[#01875F] hover:bg-[#016d4c] text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          Se connecter avec Google
        </button>
      </section>
    );
  }

  const handleClearAllApps = async () => {
    setClearingAll(true);
    try {
      await onDeleteAllApps();
      setConfirmClearAll(false);
    } finally {
      setClearingAll(false);
    }
  };

  const handleDeleteFeedbackComment = async (item: AdminFeedbackItem) => {
    if (item.kind !== 'comment') return;
    await onDeleteComment(item.appId, item.id);
    setFeedbackItems((prev) =>
      prev.filter((entry) => !(entry.appId === item.appId && entry.id === item.id))
    );
  };

  return (
    <section className="space-y-6 sm:space-y-8" aria-label="Console d'administration APK">
      {/* Header & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Console Administrateur
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Publiez vos APK avec logo et captures, diffusez des annonces, déployez vos mises à jour et suivez les avis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setEditingAnnouncement(null);
              setAnnouncementModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Megaphone className="w-4 h-4 text-[#01875F] dark:text-emerald-400" />
            <span>Publier une annonce</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setUpdateTargetApp(apps[0] ?? null);
              setUpdateModalOpen(true);
            }}
            disabled={apps.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50 text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowUpCircle className="w-4 h-4 text-[#01875F] dark:text-emerald-400" />
            <span>Mettre à jour une version</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingApp(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Publier une application</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Applications gérées</p>
          <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
            {apps.length}
          </p>
          <p className="text-xs text-[#01875F] dark:text-emerald-400 tabular-nums mt-1">
            {metrics.publishedCount} publiées en ligne
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Téléchargements totaux</p>
          <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
            {formatDownloads(metrics.totalDownloads)}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Installations APK
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Note moyenne</p>
          <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1 inline-flex items-center gap-1.5">
            <span>{metrics.meanRating.toFixed(2)}</span>
            <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Sur l’ensemble du store
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Commentaires & avis</p>
          <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums mt-1">
            {Math.max(metrics.totalComments, feedbackItems.length)}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Consultables dans l’onglet Avis
          </p>
        </div>
      </div>

      {/* Admin Workspace Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'catalog'
              ? 'border-[#01875F] dark:border-emerald-400 text-[#01875F] dark:text-emerald-400'
              : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
          }`}
        >
          Catalogue & Versions APK ({apps.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('announcements')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'announcements'
              ? 'border-[#01875F] dark:border-emerald-400 text-[#01875F] dark:text-emerald-400'
              : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          <span>Annonces ({announcements.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('feedback')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'feedback'
              ? 'border-[#01875F] dark:border-emerald-400 text-[#01875F] dark:text-emerald-400'
              : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>Notes & Commentaires ({feedbackItems.length})</span>
        </button>
      </div>

      {/* TAB 1: Catalog & APK Versions */}
      {activeTab === 'catalog' ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={adminQuery}
                onChange={(e) => setAdminQuery(e.target.value)}
                placeholder="Rechercher par nom, package ou .apk..."
                aria-label="Filtrer les applications"
                className="w-full pl-10 pr-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {filteredApps.length} application{filteredApps.length > 1 ? 's' : ''}
              </span>
              {apps.length > 0 &&
                (confirmClearAll ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={clearingAll}
                      onClick={() => void handleClearAllApps()}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {clearingAll ? 'Suppression...' : 'Confirmer tout vider'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Vider le catalogue</span>
                  </button>
                ))}
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-4">Application</th>
                  <th className="py-3 px-4">Version & Fichier APK</th>
                  <th className="py-3 px-4">Catégorie</th>
                  <th className="py-3 px-4 text-right">Note</th>
                  <th className="py-3 px-4 text-right">Téléch.</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
                {filteredApps.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-zinc-500 dark:text-zinc-400">
                      Aucune application ne correspond à votre recherche.
                    </td>
                  </tr>
                ) : (
                  filteredApps.map((app) => (
                    <tr
                      key={app.id}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <AppIcon
                            name={app.name}
                            iconUrl={app.iconUrl}
                            iconTheme={app.iconTheme}
                            category={app.category}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {app.name}
                            </p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[190px]">
                              {app.developer}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          v{app.version} · {formatFileSize(app.fileSizeMb)}
                        </p>
                        <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[200px]">
                          {app.apkFileName}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                        {app.category}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {app.averageRating.toFixed(1)} ★ ({app.ratingCount})
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {formatDownloads(app.downloadsCount)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            app.published
                              ? 'text-[#01875F] dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {app.published ? 'Publiée' : 'Masquée'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setUpdateTargetApp(app);
                              setUpdateModalOpen(true);
                            }}
                            title="Publier une nouvelle version"
                            aria-label={`Mettre à jour la version de ${app.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#01875F] dark:text-emerald-400 hover:bg-[#01875F]/10 transition-colors cursor-pointer"
                          >
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                            <span>MAJ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadApp(app)}
                            aria-label={`Télécharger l'APK de ${app.name}`}
                            className="p-2 rounded-lg text-zinc-500 hover:text-[#01875F] hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onTogglePublished(app)}
                            aria-label={
                              app.published ? `Masquer ${app.name}` : `Publier ${app.name}`
                            }
                            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                          >
                            {app.published ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingApp(app);
                              setFormOpen(true);
                            }}
                            aria-label={`Modifier ${app.name}`}
                            className="p-2 rounded-lg text-zinc-500 hover:text-[#01875F] hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {confirmDeleteId === app.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteApp(app);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirmer
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(app.id)}
                              aria-label={`Supprimer ${app.name}`}
                              className="p-2 rounded-lg text-zinc-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Card List */}
          <div className="lg:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
            {filteredApps.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                Aucune application ne correspond à votre recherche.
              </p>
            ) : (
              filteredApps.map((app) => (
                <div key={app.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AppIcon
                        name={app.name}
                        iconUrl={app.iconUrl}
                        iconTheme={app.iconTheme}
                        category={app.category}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                          {app.name}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {app.category} · v{app.version} · {formatFileSize(app.fileSizeMb)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        app.published
                          ? 'text-[#01875F] dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {app.published ? 'Publiée' : 'Masquée'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <span>
                      {app.averageRating.toFixed(1)} ★ ({app.ratingCount} avis)
                    </span>
                    <span>{formatDownloads(app.downloadsCount)} téléchargements</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setUpdateTargetApp(app);
                        setUpdateModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#01875F]/10 text-[#01875F] dark:text-emerald-400 text-xs font-semibold cursor-pointer"
                    >
                      <ArrowUpCircle className="w-3.5 h-3.5" />
                      <span>Nouvelle version</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingApp(app);
                        setFormOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Modifier</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePublished(app)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
                    >
                      {app.published ? 'Masquer' : 'Publier'}
                    </button>
                    {confirmDeleteId === app.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteApp(app);
                          setConfirmDeleteId(null);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Confirmer
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(app.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        Supprimer
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : activeTab === 'announcements' ? (
        /* TAB 2: App Announcements */
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              Les annonces actives s’affichent en temps réel en haut de la boutique publique.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingAnnouncement(null);
                setAnnouncementModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouvelle annonce</span>
            </button>
          </div>

          {announcements.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Aucune annonce publiée pour le moment
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                Créez une annonce pour présenter une nouvelle application, une sortie prochaine ou une mise à jour importante.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {announcements.map((ann) => {
                const dateLabel = new Intl.DateTimeFormat('fr-FR', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                }).format(new Date(ann.updatedAtMs));

                return (
                  <li
                    key={ann.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                  >
                    <div className="flex items-start gap-4 min-w-0 flex-1">
                      {ann.imageUrl && (
                        <img
                          src={ann.imageUrl}
                          alt={ann.title}
                          className="w-20 h-14 rounded-lg object-cover border border-zinc-200 dark:border-zinc-800 shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#01875F]/12 dark:bg-emerald-500/20 text-[#01875F] dark:text-emerald-300 text-xs font-semibold">
                            {ann.badge}
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              ann.active
                                ? 'text-[#01875F] dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {ann.active ? 'Active' : 'En pause'}
                          </span>
                          <span className="text-xs text-zinc-500 dark:text-zinc-400">
                            · {dateLabel}
                          </span>
                        </div>

                        <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          {ann.title}
                        </p>
                        <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                          {ann.message}
                        </p>
                        {ann.linkedAppName && (
                          <p className="text-xs font-medium text-[#01875F] dark:text-emerald-400">
                            Application liée : {ann.linkedAppName}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-end sm:self-start shrink-0">
                      <button
                        type="button"
                        onClick={() => void onToggleAnnouncementActive(ann)}
                        aria-label={ann.active ? `Mettre en pause ${ann.title}` : `Activer ${ann.title}`}
                        className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        {ann.active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAnnouncement(ann);
                          setAnnouncementModalOpen(true);
                        }}
                        aria-label={`Modifier ${ann.title}`}
                        className="p-2 rounded-lg text-zinc-500 hover:text-[#01875F] hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {confirmDeleteAnnId === ann.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteAnnouncement(ann);
                            setConfirmDeleteAnnId(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirmer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAnnId(ann.id)}
                          aria-label={`Supprimer ${ann.title}`}
                          className="p-2 rounded-lg text-zinc-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        /* TAB 3: User Comments & Star Ratings Moderation */
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={feedbackQuery}
                  onChange={(e) => setFeedbackQuery(e.target.value)}
                  placeholder="Filtrer par utilisateur, appli ou texte..."
                  aria-label="Filtrer les commentaires et notes"
                  className="w-full pl-10 pr-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <select
                value={feedbackAppFilter}
                onChange={(e) => setFeedbackAppFilter(e.target.value)}
                aria-label="Filtrer par application"
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100"
              >
                <option value="all">Toutes les applications</option>
                {apps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void refreshFeedback()}
              disabled={loadingFeedback}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingFeedback ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>

          {loadingFeedback ? (
            <div className="p-8 space-y-3" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-20 rounded-xl bg-zinc-100 dark:bg-zinc-800/60 animate-pulse"
                />
              ))}
            </div>
          ) : filteredFeedback.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Aucune note ni aucun commentaire trouvé pour ce filtre.
            </p>
          ) : (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {filteredFeedback.map((item) => {
                const dateLabel = new Intl.DateTimeFormat('fr-FR', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                }).format(new Date(item.createdAtMs));

                return (
                  <li
                    key={`${item.appId}-${item.id}`}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <AppIcon
                        name={item.appName}
                        iconUrl={item.appIconUrl}
                        iconTheme={item.appIconTheme}
                        category={item.appCategory}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                            {item.appName}
                          </span>
                          <span aria-hidden="true" className="text-zinc-400">·</span>
                          <span className="text-xs font-semibold text-[#01875F] dark:text-emerald-400">
                            {item.userName}
                          </span>
                          <span aria-hidden="true" className="text-zinc-400">·</span>
                          <span className="text-xs text-zinc-500 dark:text-zinc-400">
                            {dateLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <StarRating value={item.rating} />
                          <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                            {item.rating}/5
                          </span>
                          {item.kind === 'rating' && (
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              (Note étoile sans commentaire)
                            </span>
                          )}
                        </div>

                        {item.text && (
                          <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                            {item.text}
                          </p>
                        )}
                      </div>
                    </div>

                    {item.kind === 'comment' && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteFeedbackComment(item)}
                        aria-label={`Supprimer l'avis de ${item.userName}`}
                        className="self-end sm:self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Supprimer</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {formOpen && (
        <AdminApkFormModal
          user={user}
          existingApp={editingApp}
          onClose={() => {
            setFormOpen(false);
            setEditingApp(null);
          }}
          onSave={async (payload, existing) => {
            await onSaveApp(payload, existing);
            await refreshFeedback();
          }}
        />
      )}

      {updateModalOpen && (
        <AdminUpdateVersionModal
          user={user}
          apps={apps}
          initialApp={updateTargetApp}
          onClose={() => {
            setUpdateModalOpen(false);
            setUpdateTargetApp(null);
          }}
          onPublishUpdate={onPublishUpdate}
        />
      )}

      {announcementModalOpen && (
        <AdminAnnouncementModal
          user={user}
          apps={apps}
          existing={editingAnnouncement}
          onClose={() => {
            setAnnouncementModalOpen(false);
            setEditingAnnouncement(null);
          }}
          onSave={onSaveAnnouncement}
        />
      )}
    </section>
  );
}

