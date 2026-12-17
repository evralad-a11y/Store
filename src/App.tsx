import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  Search,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { HERO_BANNER_IMAGE } from './data/seedApps';
import { useAppCatalog } from './hooks/useAppCatalog';
import {
  APP_CATEGORIES,
  type AppCategory,
  type MobileApp,
  type SortOption,
} from './types/app';
import {
  filterAndSortApps,
  formatFileSize,
  type RankedApp,
} from './utils/catalogLogic';
import { AdminDashboard } from './components/AdminDashboard';
import { AnnouncementsSection } from './components/AnnouncementsSection';
import { AppCard } from './components/AppCard';
import { AppDetailPage } from './components/AppDetailPage';
import { AppIcon } from './components/AppIcon';
import { AuthModal, type AuthModalMode } from './components/AuthModal';
import { CategoryLeaderboard } from './components/CategoryLeaderboard';
import { DownloadManagerBar } from './components/DownloadManagerBar';
import { Header, type ActiveView } from './components/Header';
import { SiteLogo } from './components/SiteLogo';

const THEME_STORAGE_KEY = 'appstore_pro_theme';

function getRouteFromLocation(): { view: ActiveView; appId: string | null } {
  if (typeof window === 'undefined') return { view: 'store', appId: null };
  const path = window.location.pathname;
  if (path === '/admin') {
    return { view: 'admin', appId: null };
  }
  if (path.startsWith('/app/')) {
    const id = decodeURIComponent(path.slice('/app/'.length)).trim();
    if (id) return { view: 'store', appId: id };
  }
  return { view: 'store', appId: null };
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const {
    user,
    isAdmin,
    apps,
    announcements,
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
  } = useAppCatalog();

  const initialRoute = getRouteFromLocation();
  const [activeView, setActiveView] = useState<ActiveView>(initialRoute.view);
  const [selectedCategory, setSelectedCategory] = useState<AppCategory | 'Toutes'>('Toutes');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('top');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(initialRoute.appId);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode | null>(null);

  useEffect(() => {
    const onPopState = () => {
      const next = getRouteFromLocation();
      setActiveView(next.view);
      setSelectedAppId(next.appId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = (view: ActiveView) => {
    setActiveView(view);
    setSelectedAppId(null);
    if (view === 'games') {
      setSelectedCategory('Jeux');
    } else if (view === 'store' || view === 'apps') {
      setSelectedCategory('Toutes');
    }

    const targetPath = view === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  const handleOpenAppPage = (appId: string) => {
    setSelectedAppId(appId);
    const targetPath = `/app/${encodeURIComponent(appId)}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  const handleBackFromAppPage = () => {
    setSelectedAppId(null);
    if (window.location.pathname.startsWith('/app/')) {
      window.history.pushState({}, '', '/');
    }
  };

  const rankedAllPublished = useMemo(
    () => filterAndSortApps(apps, { sortBy: 'top' }),
    [apps]
  );

  const filteredApps = useMemo(() => {
    if (activeView === 'games') {
      return filterAndSortApps(apps, {
        query: searchQuery,
        category: 'Jeux',
        sortBy,
      });
    }
    const base = filterAndSortApps(apps, {
      query: searchQuery,
      category: selectedCategory,
      sortBy,
    });
    if (activeView === 'apps' && selectedCategory === 'Toutes') {
      return base.filter((a) => a.category !== 'Jeux');
    }
    return base;
  }, [activeView, apps, searchQuery, selectedCategory, sortBy]);

  const topCharts = useMemo(() => rankedAllPublished.slice(0, 6), [rankedAllPublished]);

  const featuredApp = useMemo(() => {
    return (
      rankedAllPublished.find((a) => a.featured) ??
      rankedAllPublished[0] ??
      null
    );
  }, [rankedAllPublished]);

  const selectedApp: RankedApp | null = useMemo(() => {
    if (!selectedAppId) return null;
    return rankedAllPublished.find((a) => a.id === selectedAppId) ?? null;
  }, [rankedAllPublished, selectedAppId]);

  const similarApps = useMemo(() => {
    if (!selectedApp) return [];
    const sameCategory = rankedAllPublished.filter(
      (a) => a.id !== selectedApp.id && a.category === selectedApp.category
    );
    if (sameCategory.length >= 3) return sameCategory.slice(0, 3);
    const others = rankedAllPublished.filter(
      (a) => a.id !== selectedApp.id && a.category !== selectedApp.category
    );
    return [...sameCategory, ...others].slice(0, 3);
  }, [rankedAllPublished, selectedApp]);

  const handleDownloadApk = (app: MobileApp) => {
    void downloadAppApk(app);
  };

  const visibleCategories = useMemo(() => {
    if (activeView === 'apps') {
      return APP_CATEGORIES.filter((c) => c !== 'Jeux');
    }
    return APP_CATEGORIES;
  }, [activeView]);

  const featuredDownload = featuredApp ? downloads[featuredApp.id] : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <Header
        activeView={activeView}
        onNavigate={handleNavigate}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        user={user}
        isAdmin={isAdmin}
        onOpenAuth={(mode) => setAuthModalMode(mode)}
        onSignOut={() => void signOutUser()}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-10">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {activeView === 'admin' ? (
          <AdminDashboard
            user={user}
            isAdmin={isAdmin}
            apps={apps}
            announcements={announcements}
            onSignIn={() => void signInWithGoogle().catch(() => null)}
            onSaveApp={saveApp}
            onPublishUpdate={publishAppUpdate}
            onTogglePublished={togglePublished}
            onDeleteApp={deleteApp}
            onDeleteAllApps={deleteAllApps}
            onSaveAnnouncement={saveAnnouncement}
            onToggleAnnouncementActive={toggleAnnouncementActive}
            onDeleteAnnouncement={deleteAnnouncement}
            onDownloadApp={handleDownloadApk}
            onLoadFeedback={loadAllAdminFeedback}
            onDeleteComment={deleteComment}
          />
        ) : selectedApp ? (
          <AppDetailPage
            app={selectedApp}
            similarApps={similarApps}
            downloadState={downloads[selectedApp.id]}
            user={user}
            isAdmin={isAdmin}
            onBack={handleBackFromAppPage}
            onSelectApp={(item) => handleOpenAppPage(item.id)}
            onDownload={handleDownloadApk}
            onCancelDownload={cancelDownload}
            onOpenAuth={(mode) => setAuthModalMode(mode)}
            subscribeAppDetails={subscribeAppDetails}
            onSubmitRating={submitRating}
            onSubmitComment={submitComment}
            onDeleteComment={deleteComment}
          />
        ) : activeView === 'rankings' ? (
          <CategoryLeaderboard
            apps={apps}
            downloads={downloads}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            onSelectApp={(app) => handleOpenAppPage(app.id)}
            onDownloadApp={handleDownloadApk}
          />
        ) : (
          <>
            {/* Google Play Store Search & Category Rail */}
            <section className="space-y-4" aria-label="Recherche et filtres">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="relative flex-1 max-w-2xl">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher applis, jeux ou éditeurs..."
                    aria-label="Rechercher dans AppStore Pro"
                    className="w-full pl-11 pr-4 py-3 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#01875F]"
                  />
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <label
                    htmlFor="sort-select"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Trier :</span>
                  </label>
                  <select
                    id="sort-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 cursor-pointer"
                  >
                    <option value="top">Meilleurs classements</option>
                    <option value="rating">Mieux notées</option>
                    <option value="downloads">Plus téléchargées</option>
                    <option value="recent">Mises à jour récentes</option>
                  </select>
                </div>
              </div>

              {activeView !== 'games' && (
                <div
                  className="flex items-center gap-2 overflow-x-auto pb-1"
                  role="tablist"
                  aria-label="Filtrer par catégorie"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === 'Toutes'}
                    onClick={() => setSelectedCategory('Toutes')}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === 'Toutes'
                        ? 'bg-[#01875F]/12 dark:bg-emerald-500/20 text-[#01875F] dark:text-emerald-300 border border-[#01875F]/30'
                        : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-50'
                    }`}
                  >
                    Pour vous
                  </button>
                  {visibleCategories.map((category) => (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={selectedCategory === category}
                      onClick={() => setSelectedCategory(category)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedCategory === category
                          ? 'bg-[#01875F]/12 dark:bg-emerald-500/20 text-[#01875F] dark:text-emerald-300 border border-[#01875F]/30'
                          : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-50'
                      }`}
                    >
                      {category}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Live Storefront Announcements */}
            {!searchQuery && announcements.length > 0 && (
              <AnnouncementsSection
                announcements={announcements}
                apps={apps}
                onOpenApp={handleOpenAppPage}
              />
            )}

            {/* Play Store Editorial Featured Hero */}
            {activeView === 'store' && selectedCategory === 'Toutes' && !searchQuery && featuredApp && (
              <section aria-label="Sélection à la une">
                <div className="group/hero app-card-interactive animate-card-enter stagger-0 grid grid-cols-1 lg:grid-cols-12 items-stretch bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden hover:border-[#01875F]/35 dark:hover:border-emerald-500/35 hover:shadow-lg hover:shadow-zinc-900/[0.05] dark:hover:shadow-black/35">
                  <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-between gap-6">
                    <div className="space-y-4">
                      <p className="text-xs font-semibold text-[#01875F] dark:text-emerald-400">
                        Choix de l’équipe · {featuredApp.category}
                      </p>
                      <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 text-balance leading-[1.1]">
                        Téléchargez vos applications et jeux Android en toute confiance.
                      </h1>
                      <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 max-w-xl leading-relaxed">
                        Découvrez les meilleurs APK classés par catégorie, consultez les notes vérifiées des utilisateurs et partagez vos avis sur AppStore Pro.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-zinc-200/80 dark:border-zinc-800">
                      <div className="flex items-center gap-3.5">
                        <div className="transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/hero:scale-105">
                          <AppIcon
                            name={featuredApp.name}
                            iconUrl={featuredApp.iconUrl}
                            iconTheme={featuredApp.iconTheme}
                            category={featuredApp.category}
                            size="sm"
                          />
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => handleOpenAppPage(featuredApp.id)}
                            className="text-sm font-bold text-zinc-900 dark:text-zinc-50 hover:text-[#01875F] dark:hover:text-emerald-400 transition-colors text-left cursor-pointer"
                          >
                            {featuredApp.name}
                          </button>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                            {featuredApp.averageRating.toFixed(1)} ★ · {formatFileSize(featuredApp.fileSizeMb)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleDownloadApk(featuredApp)}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#01875F] hover:bg-[#016d4c] active:scale-[0.97] text-white text-xs sm:text-sm font-semibold transition-[transform,background-color] duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          <span>
                            {featuredDownload?.status === 'downloading'
                              ? `Téléchargement ${featuredDownload.percent}%`
                              : 'Installer l’APK'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenAppPage(featuredApp.id)}
                          className="px-4 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.97] text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200 transition-[transform,background-color] duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Fiche & Avis
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <img
                      src={featuredApp.screenshots?.[0] || HERO_BANNER_IMAGE}
                      alt={`Présentation de ${featuredApp.name}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/hero:scale-[1.03]"
                    />
                  </div>
                </div>
              </section>
            )}

            {/* Play Store "Meilleurs classements" */}
            {activeView === 'store' && selectedCategory === 'Toutes' && !searchQuery && topCharts.length > 0 && (
              <section className="space-y-4" aria-label="Meilleurs classements">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                    Meilleurs classements
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleNavigate('rankings')}
                    className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#01875F] dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <span>Tout afficher</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 bg-white dark:bg-zinc-900">
                  {topCharts.map((app, index) => {
                    const dl = downloads[app.id];
                    const isDl = dl?.status === 'downloading' || dl?.status === 'completed';

                    return (
                      <div
                        key={app.id}
                        className="group/row flex items-center justify-between gap-3 py-2.5 px-2.5 -mx-2 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:translate-x-0.5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-sm font-bold text-zinc-400 dark:text-zinc-500 tabular-nums text-center shrink-0">
                            {index + 1}
                          </span>
                          <div className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/row:scale-105">
                            <AppIcon
                              name={app.name}
                              iconUrl={app.iconUrl}
                              iconTheme={app.iconTheme}
                              category={app.category}
                              size="sm"
                            />
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => handleOpenAppPage(app.id)}
                              className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#01875F] dark:hover:text-emerald-400 transition-colors truncate block text-left cursor-pointer"
                            >
                              {app.name}
                            </button>
                            <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                              <span className="truncate">{app.category}</span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 text-zinc-800 dark:text-zinc-200 font-medium">
                                {app.averageRating.toFixed(1)}
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              </span>
                            </div>
                          </div>
                        </div>

                        {isDl ? (
                          <span className="px-2.5 py-1 rounded-lg bg-[#01875F]/10 text-[#01875F] dark:text-emerald-400 text-xs font-bold tabular-nums shrink-0">
                            {dl.percent}%
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDownloadApk(app)}
                            aria-label={`Installer ${app.name}`}
                            className="px-3 py-1.5 rounded-lg bg-[#01875F]/10 dark:bg-emerald-500/15 hover:bg-[#01875F] hover:text-white active:scale-[0.96] text-[#01875F] dark:text-emerald-400 text-xs font-semibold transition-[transform,background-color,color] duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Installer
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Section Heading when on Jeux / Applications */}
            {activeView === 'games' && (
              <section className="space-y-1">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                  Jeux Android
                </h1>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Jeux mobiles classés par notes des joueurs et volume de téléchargements.
                </p>
              </section>
            )}
            {activeView === 'apps' && (
              <section className="space-y-1">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                  Applications
                </h1>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Productivité, sécurité, utilitaires, audio, photographie et réseaux sociaux.
                </p>
              </section>
            )}

            {/* Main Catalog Grid */}
            <section className="space-y-4" aria-label="Liste des applications">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {activeView === 'games'
                    ? 'Tous les jeux'
                    : selectedCategory === 'Toutes'
                    ? 'Applications recommandées'
                    : selectedCategory}
                </h2>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {filteredApps.length} résultat{filteredApps.length > 1 ? 's' : ''}
                </span>
              </div>

              {loading && apps.length === 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div
                      key={n}
                      className="h-56 rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredApps.length === 0 ? (
                apps.length === 0 ? (
                  <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 sm:p-14 text-center space-y-3">
                    <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                      Aucune application publiée pour le moment
                    </h2>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
                      La boutique est prête. Les applications et jeux Android apparaîtront ici en temps réel dès leur publication.
                    </p>
                  </div>
                ) : (
                  <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-3">
                    <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Aucune application trouvée
                    </p>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">
                      Modifiez votre recherche ou réinitialisez le filtre de catégorie.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('Toutes');
                      }}
                      className="px-4 py-2 rounded-lg bg-[#01875F] text-white text-xs font-semibold hover:bg-[#016d4c] transition-colors cursor-pointer"
                    >
                      Réinitialiser les filtres
                    </button>
                  </div>
                )
              ) : (
                <div
                  key={`${activeView}-${selectedCategory}-${sortBy}`}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
                >
                  {filteredApps.map((app, index) => (
                    <AppCard
                      key={app.id}
                      app={app}
                      index={index}
                      downloadState={downloads[app.id]}
                      onSelect={(item) => handleOpenAppPage(item.id)}
                      onDownload={handleDownloadApk}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-2.5">
            <SiteLogo size="xs" />
            <p>© 2026 AppStore Pro — Catalogue d’applications mobiles et fichiers APK vérifiés.</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
            <button
              type="button"
              onClick={() => handleNavigate('store')}
              className="hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap cursor-pointer"
            >
              Accueil
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('games')}
              className="hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap cursor-pointer"
            >
              Jeux
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('apps')}
              className="hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap cursor-pointer"
            >
              Applications
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('rankings')}
              className="hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap cursor-pointer"
            >
              Classements
            </button>
          </div>
        </div>
      </footer>

      <DownloadManagerBar
        downloads={downloads}
        onCancel={cancelDownload}
        onDismiss={dismissDownload}
      />

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onLoginEmail={signInWithEmail}
          onRegisterEmail={signUpWithEmail}
          onContinueWithGoogle={() => signInWithGoogle({ suppressGlobalError: true })}
        />
      )}
    </div>
  );
}
