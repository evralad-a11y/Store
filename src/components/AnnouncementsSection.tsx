import { ArrowRight, Megaphone } from 'lucide-react';
import type { AppAnnouncement, MobileApp } from '../types/app';
import { getCardStaggerClass } from '../utils/catalogLogic';
import { AppIcon } from './AppIcon';

interface AnnouncementsSectionProps {
  announcements: AppAnnouncement[];
  apps: MobileApp[];
  onOpenApp: (appId: string) => void;
}

export function AnnouncementsSection({
  announcements,
  apps,
  onOpenApp,
}: AnnouncementsSectionProps) {
  const activeAnnouncements = announcements.filter((a) => a.active);
  if (activeAnnouncements.length === 0) return null;

  const appById = new Map(apps.filter((a) => a.published).map((a) => [a.id, a]));

  return (
    <section className="space-y-4" aria-label="Annonces et nouveautés">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-[#01875F] dark:text-emerald-400" />
          <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Annonces
          </h2>
        </div>
        <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
          {activeAnnouncements.length} annonce{activeAnnouncements.length > 1 ? 's' : ''}
        </span>
      </div>

      <div
        className={`grid gap-4 ${
          activeAnnouncements.length === 1
            ? 'grid-cols-1'
            : 'grid-cols-1 md:grid-cols-2'
        }`}
      >
        {activeAnnouncements.map((item, idx) => {
          const linkedApp = item.linkedAppId ? appById.get(item.linkedAppId) : undefined;
          const dateLabel = new Intl.DateTimeFormat('fr-FR', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          }).format(new Date(item.updatedAtMs));

          return (
            <article
              key={item.id}
              className={`group app-card-interactive animate-card-enter ${getCardStaggerClass(idx)} flex flex-col sm:flex-row items-stretch bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden hover:-translate-y-0.5 hover:border-[#01875F]/40 dark:hover:border-emerald-500/40 hover:shadow-md hover:shadow-zinc-900/[0.05] dark:hover:shadow-black/35`}
            >
              <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-4 min-w-0">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#01875F]/12 dark:bg-emerald-500/20 text-[#01875F] dark:text-emerald-300 text-xs font-semibold">
                      {item.badge}
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {dateLabel}
                    </span>
                  </div>

                  <h3 className="text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-50 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                    {item.message}
                  </p>
                </div>

                {linkedApp && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-200/80 dark:border-zinc-800">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105">
                        <AppIcon
                          name={linkedApp.name}
                          iconUrl={linkedApp.iconUrl}
                          iconTheme={linkedApp.iconTheme}
                          category={linkedApp.category}
                          size="sm"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                          {linkedApp.name}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {linkedApp.category} · v{linkedApp.version}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenApp(linkedApp.id)}
                      className="group/cta inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#01875F] hover:bg-[#016d4c] active:scale-[0.97] text-white text-xs font-semibold transition-[transform,background-color] duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{item.ctaLabel || 'Découvrir'}</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover/cta:translate-x-0.5" />
                    </button>
                  </div>
                )}
              </div>

              {item.imageUrl && (
                <div className="sm:w-52 md:w-60 shrink-0 bg-zinc-200 dark:bg-zinc-800 min-h-[150px] overflow-hidden">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                  />
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
