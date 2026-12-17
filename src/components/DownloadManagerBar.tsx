import { CheckCircle2, Download, X, AlertCircle } from 'lucide-react';
import type { DownloadProgressState } from '../types/app';
import { formatFileSize } from '../utils/catalogLogic';
import { AppIcon } from './AppIcon';

interface DownloadManagerBarProps {
  downloads: Record<string, DownloadProgressState>;
  onCancel: (appId: string) => void;
  onDismiss: (appId: string) => void;
}

export function DownloadManagerBar({
  downloads,
  onCancel,
  onDismiss,
}: DownloadManagerBarProps) {
  const items = Object.values(downloads);
  if (items.length === 0) return null;

  return (
    <aside
      aria-label="Téléchargements en cours"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:w-[400px] z-50 space-y-2.5"
    >
      {items.map((item) => {
        const loadedMb = item.loadedBytes / (1024 * 1024);
        const totalMb = item.totalBytes / (1024 * 1024);
        const isDone = item.status === 'completed';
        const isErr = item.status === 'error';

        return (
          <div
            key={item.appId}
            role="status"
            aria-live="polite"
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AppIcon
                  name={item.appName}
                  iconUrl={item.iconUrl}
                  iconTheme={item.iconTheme}
                  category={item.category}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-zinc-900 dark:text-zinc-50 truncate">
                    {item.appName}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate font-mono">
                    {item.apkFileName}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  item.status === 'downloading'
                    ? onCancel(item.appId)
                    : onDismiss(item.appId)
                }
                aria-label={
                  item.status === 'downloading'
                    ? `Annuler le téléchargement de ${item.appName}`
                    : `Fermer la barre de téléchargement de ${item.appName}`
                }
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                {isErr ? (
                  <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.error || 'Erreur de téléchargement'}</span>
                  </span>
                ) : isDone ? (
                  <span className="inline-flex items-center gap-1.5 text-[#01875F] dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>APK téléchargé avec succès</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 font-medium">
                    <Download className="w-3.5 h-3.5 text-[#01875F] dark:text-emerald-400 animate-pulse shrink-0" />
                    <span>
                      Téléchargement ({formatFileSize(loadedMb)} / {formatFileSize(totalMb)})
                    </span>
                  </span>
                )}

                {!isErr && (
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">
                    {item.percent}%
                  </span>
                )}
              </div>

              {!isErr && (
                <div
                  role="progressbar"
                  aria-label={`Progression du téléchargement de ${item.appName}`}
                  aria-valuenow={item.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="w-full h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      isDone
                        ? 'bg-emerald-500'
                        : 'bg-[#01875F] dark:bg-emerald-500'
                    }`}
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
