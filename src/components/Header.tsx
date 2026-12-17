import { LogIn, LogOut, Moon, Shield, Sun, UserPlus } from 'lucide-react';
import type { User } from 'firebase/auth';
import { SiteLogo } from './SiteLogo';

export type ActiveView = 'store' | 'games' | 'apps' | 'rankings' | 'admin';

interface HeaderProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  user: User | null;
  isAdmin: boolean;
  onOpenAuth: (mode: 'register' | 'login') => void;
  onSignOut: () => void;
}

export function Header({
  activeView,
  onNavigate,
  theme,
  onToggleTheme,
  user,
  isAdmin,
  onOpenAuth,
  onSignOut,
}: HeaderProps) {
  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'store', label: 'Accueil' },
    { id: 'games', label: 'Jeux' },
    { id: 'apps', label: 'Applications' },
    { id: 'rankings', label: 'Classements' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Single-line Brand Logo & Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('store')}
          className="inline-flex items-center gap-2 sm:gap-2.5 font-display text-sm sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <SiteLogo size="sm" />
          <span>AppStore Pro</span>
        </button>

        {/* Zone 2: Clean single-line Play Store navigation (Admin hidden from non-admins) */}
        <nav
          aria-label="Navigation principale"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                  isActive
                    ? 'border-[#01875F] dark:border-emerald-400 text-[#01875F] dark:text-emerald-400 font-semibold'
                    : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`py-1.5 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                activeView === 'admin'
                  ? 'border-[#01875F] dark:border-emerald-400 text-[#01875F] dark:text-emerald-400 font-semibold'
                  : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin APK</span>
            </button>
          )}
        </nav>

        {/* Zone 3: Theme switch + Create Account & Login CTAs */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark' ? 'Passer au mode blanc' : 'Passer au mode sombre'
            }
            className="p-1.5 sm:p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Se déconnecter"
              className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline max-w-[140px] truncate">
                {user.displayName || user.email || 'Mon compte'}
              </span>
              <span className="sm:hidden">Sortir</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5 hidden sm:inline text-[#01875F] dark:text-emerald-400" />
                <span>Créer un compte</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-[#01875F] hover:bg-[#016d4c] text-white text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 hidden sm:inline" />
                <span>Se connecter</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Compact Mobile Navigation Row */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden border-t border-zinc-100 dark:border-zinc-900 px-3 py-1.5 flex items-center justify-around gap-1 overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-[#01875F] text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {item.label}
            </button>
          );
        })}
        {isAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeView === 'admin'
                ? 'bg-[#01875F] text-white'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            Admin
          </button>
        )}
      </nav>
    </header>
  );
}
