import { Download, Star } from 'lucide-react';
import {
  APP_CATEGORIES,
  type AppCategory,
  type DownloadProgressState,
  type MobileApp,
} from '../types/app';
import {
  filterAndSortApps,
  formatDownloads,
  formatFileSize,
  getCardStaggerClass,
  type RankedApp,
} from '../utils/catalogLogic';
import { AppIcon } from './AppIcon';

interface CategoryLeaderboardProps {
  apps: MobileApp[];
  downloads: Record<string, DownloadProgressState>;
  selectedCategory: AppCategory | 'Toutes';
  onSelectCategory: (cat: AppCategory | 'Toutes') => void;
  onSelectApp: (app: RankedApp) => void;
  onDownloadApp: (app: MobileApp) => void;
}

export function CategoryLeaderboard({
  apps,
  downloads,
  selectedCategory,
  onSelectCategory,
  onSelectApp,
  onDownloadApp,
}: CategoryLeaderboardProps) {
  const categoriesToDisplay =
    selectedCategory === 'Toutes' ? APP_CATEGORIES : [selectedCategory];

  return (
    <section className="space-y-8" aria-label="Classement par catégorie">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Meilleurs classements par catégorie
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Palmarès établi selon les notes vérifiées et le volume de téléchargements APK.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
          <button
            type="button"
            onClick={() => onSelectCategory('Toutes')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === 'Toutes'
                ? 'bg-white dark:bg-zinc-800 text-[#01875F] dark:text-emerald-400 shadow-xs font-semibold'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            Toutes
          </button>
          {APP_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-white dark:bg-zinc-800 text-[#01875F] dark:text-emerald-400 shadow-xs font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {apps.length === 0 ? (
        <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-2">
          <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Aucune application classée pour le moment
          </p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Les classements apparaîtront dès que les premières applications seront publiées.
          </p>
        </div>
      ) : (
        <div key={selectedCategory} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {categoriesToDisplay.map((category, catIdx) => {
            const ranked = filterAndSortApps(apps, {
              category,
              sortBy: 'top',
            });
            if (ranked.length === 0) return null;

            return (
              <div
                key={category}
                className={`app-card-interactive animate-card-enter ${getCardStaggerClass(catIdx)} bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-md hover:shadow-zinc-900/[0.04] dark:hover:shadow-black/30`}
              >
                <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
                  <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                    {category}
                  </h2>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {ranked.length} application{ranked.length > 1 ? 's' : ''}
                  </span>
                </div>

                <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {ranked.map((app) => {
                    const dl = downloads[app.id];
                    const isDl = dl?.status === 'downloading' || dl?.status === 'completed';

                    return (
                      <li
                        key={app.id}
                        className="group/row py-3.5 px-2 -mx-2 first:pt-2 last:pb-2 rounded-xl flex items-center justify-between gap-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:translate-x-0.5"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="w-6 text-sm font-bold text-zinc-400 dark:text-zinc-500 tabular-nums text-center shrink-0">
                            {app.categoryRank}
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
                              onClick={() => onSelectApp(app)}
                              className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#01875F] dark:hover:text-emerald-400 transition-colors truncate block text-left cursor-pointer"
                            >
                              {app.name}
                            </button>
                            <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                              <span className="inline-flex items-center gap-1 text-zinc-800 dark:text-zinc-200 font-medium">
                                {app.averageRating.toFixed(1)}
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatDownloads(app.downloadsCount)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{formatFileSize(app.fileSizeMb)}</span>
                            </div>
                          </div>
                        </div>

                        {isDl ? (
                          <div className="w-24 shrink-0 space-y-1">
                            <p className="text-[11px] font-bold text-right text-[#01875F] dark:text-emerald-400 tabular-nums">
                              {dl.percent}%
                            </p>
                            <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full bg-[#01875F] dark:bg-emerald-500 transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                                  dl.status === 'downloading' ? 'progress-sheen' : ''
                                }`}
                                style={{ width: `${dl.percent}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onDownloadApp(app)}
                            aria-label={`Télécharger ${app.name}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#01875F]/10 dark:bg-emerald-500/15 hover:bg-[#01875F] hover:text-white active:scale-[0.96] text-[#01875F] dark:text-emerald-400 text-xs font-semibold transition-[transform,background-color,color] duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Installer</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

