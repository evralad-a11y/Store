import { Check, Download, MessageSquare, Star } from 'lucide-react';
import type { DownloadProgressState, MobileApp } from '../types/app';
import type { RankedApp } from '../utils/catalogLogic';
import {
  formatDownloads,
  formatFileSize,
  getCardStaggerClass,
} from '../utils/catalogLogic';
import { AppIcon } from './AppIcon';

interface AppCardProps {
  app: RankedApp;
  index?: number;
  downloadState?: DownloadProgressState;
  onSelect: (app: RankedApp) => void;
  onDownload: (app: MobileApp) => void;
}

export function AppCard({
  app,
  index = 0,
  downloadState,
  onSelect,
  onDownload,
}: AppCardProps) {
  const isDownloading = downloadState?.status === 'downloading';
  const isCompleted = downloadState?.status === 'completed';
  const staggerClass = getCardStaggerClass(index);

  return (
    <article
      className={`group app-card-interactive animate-card-enter ${staggerClass} flex flex-col justify-between bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 hover:-translate-y-1 hover:border-[#01875F]/40 dark:hover:border-emerald-500/40 hover:shadow-lg hover:shadow-zinc-900/[0.06] dark:hover:shadow-black/40`}
    >
      <div className="space-y-3.5">
        {/* Top Row: Squircle Icon + Metadata */}
        <div className="flex items-start gap-4">
          <button
            type="button"
            onClick={() => onSelect(app)}
            aria-label={`Ouvrir la fiche de ${app.name}`}
            className="shrink-0 rounded-2xl transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.06] group-hover:-rotate-1 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#01875F] cursor-pointer"
          >
            <AppIcon
              name={app.name}
              iconUrl={app.iconUrl}
              iconTheme={app.iconTheme}
              category={app.category}
              size="md"
            />
          </button>
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50 truncate">
              <button
                type="button"
                onClick={() => onSelect(app)}
                className="text-left hover:text-[#01875F] dark:hover:text-emerald-400 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#01875F] cursor-pointer"
              >
                {app.name}
              </button>
            </h3>
            <p className="text-xs font-medium text-[#01875F] dark:text-emerald-400 truncate">
              {app.developer}
            </p>
            <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                #{app.categoryRank}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{app.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{formatFileSize(app.fileSizeMb)}</span>
            </div>
          </div>
        </div>

        {/* Tagline */}
        <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 line-clamp-2 min-h-[2.6rem]">
          {app.tagline}
        </p>
      </div>

      {/* Metrics & Play Store Install Actions */}
      <div className="pt-4 mt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3.5">
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100">
              <span>{app.averageRating.toFixed(1)}</span>
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 transition-transform duration-200 group-hover:scale-110" />
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{app.commentsCount}</span>
            </span>
          </div>
          <span>{formatDownloads(app.downloadsCount)} téléch.</span>
        </div>

        {isDownloading || isCompleted ? (
          <div className="space-y-1.5 py-1">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-medium text-[#01875F] dark:text-emerald-400 inline-flex items-center gap-1">
                {isCompleted ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Téléchargé</span>
                  </>
                ) : (
                  <span>Téléchargement...</span>
                )}
              </span>
              <span className="font-bold text-zinc-900 dark:text-zinc-100">
                {downloadState.percent}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`Téléchargement de ${app.name}`}
              aria-valuenow={downloadState.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden"
            >
              <div
                className={`h-full rounded-full bg-[#01875F] dark:bg-emerald-500 transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  isDownloading ? 'progress-sheen' : ''
                }`}
                style={{ width: `${downloadState.percent}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onDownload(app)}
              aria-label={`Télécharger l'APK de ${app.name}`}
              className="group/btn flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#01875F] hover:bg-[#016d4c] hover:shadow-sm hover:shadow-[#01875F]/25 active:scale-[0.97] text-white text-xs font-semibold transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 transition-transform duration-150 group-hover/btn:translate-y-0.5" />
              <span>Installer</span>
            </button>
            <button
              type="button"
              onClick={() => onSelect(app)}
              aria-label={`Voir les détails et commentaires de ${app.name}`}
              className="px-4 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-600 active:scale-[0.97] text-zinc-700 dark:text-zinc-200 text-xs font-medium transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Avis & Détails
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
