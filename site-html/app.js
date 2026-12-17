import {
  ADMIN_EMAIL,
  APP_CATEGORIES,
  ICON_THEMES,
  OperationType,
  auth,
  collection,
  computeRatingDistribution,
  computeUpdatedRatingStats,
  createUserWithEmailAndPassword,
  db,
  deleteDoc,
  doc,
  escapeHtml,
  filterAndSortApps,
  formatDownloads,
  formatFileSize,
  generateDeterministicSha256,
  generatePackageName,
  getDoc,
  getDocs,
  googleProvider,
  handleFirestoreError,
  increment,
  limit,
  onAuthStateChanged,
  onSnapshot,
  orderBy,
  query,
  sanitizeApkFileName,
  sendEmailVerification,
  serverTimestamp,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  testConnection,
  toMillis,
  translateFirebaseAuthError,
  updateProfile,
  where,
  writeBatch,
} from './firebase-client.js';

const THEME_KEY = 'appstore_pro_theme';
const PACKAGE_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
const SHA256_REGEX = /^[a-fA-F0-9]{64}$/;
const PAGE_TYPE = document.body?.dataset?.page || 'store';

const ICON_GRADIENTS = {
  emerald: 'from-emerald-500 to-teal-700',
  cobalt: 'from-blue-600 to-indigo-700',
  amber: 'from-amber-500 to-orange-600',
  slate: 'from-zinc-700 to-zinc-900',
  indigo: 'from-indigo-500 to-violet-700',
  rose: 'from-rose-500 to-pink-700',
};

const state = {
  user: null,
  authReady: false,
  isAdmin: false,
  apps: [],
  announcements: [],
  serverDownloads: {},
  rawApps: [],
  firestoreAppIds: new Set(),
  loading: true,
  searchQuery: '',
  selectedCategory: 'Toutes',
  sortBy: 'top',
  activeView: 'store',
  rankingsCategory: 'Toutes',
  adminTab: 'catalog',
  adminQuery: '',
  feedbackItems: [],
  feedbackLoading: false,
  feedbackFilterApp: 'all',
  feedbackQuery: '',
  detailAppId: null,
  detailComments: [],
  detailUserScore: null,
  detailLoading: true,
  detailDraftScore: 5,
  lightboxUrl: null,
  downloads: {},
  downloadControllers: new Map(),
  authModalOpen: false,
  authModalMode: 'login',
  authError: null,
  authSuggestLogin: false,
  authSubmitting: false,
  authGoogleLoading: false,
  adminAppModal: null, // { mode: 'create'|'edit', app?: object }
  adminUpdateModal: null, // app
  adminAnnModal: null, // { mode: 'create'|'edit', ann?: object }
  confirmDeleteAppId: null,
  confirmDeleteAnnId: null,
  confirmClearAll: false,
  unsubApps: null,
  unsubAnnouncements: null,
  unsubDetail: null,
};

function getTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyTheme(next) {
  const root = document.documentElement;
  if (next === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // ignore
  }
}

function toggleTheme() {
  applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
  renderHeader();
}

function mapDocToApp(id, data) {
  const screenshots = Array.isArray(data.screenshots)
    ? data.screenshots.map(String).filter(Boolean).slice(0, 8)
    : [];
  return {
    id,
    name: String(data.name ?? ''),
    developer: String(data.developer ?? ''),
    packageName: String(data.packageName ?? ''),
    category: APP_CATEGORIES.includes(data.category) ? data.category : 'Utilitaires',
    tagline: String(data.tagline ?? ''),
    description: String(data.description ?? ''),
    version: String(data.version ?? '1.0.0'),
    minAndroid: String(data.minAndroid ?? 'Android 10+'),
    apkFileName: String(data.apkFileName ?? 'app.apk'),
    apkUrl: String(data.apkUrl ?? ''),
    fileSizeMb: Number(data.fileSizeMb ?? 10),
    sha256: String(data.sha256 ?? ''),
    iconUrl: String(data.iconUrl ?? ''),
    screenshots,
    iconTheme: ICON_THEMES.includes(data.iconTheme) ? data.iconTheme : 'cobalt',
    changelog: String(data.changelog ?? ''),
    featured: Boolean(data.featured),
    published: Boolean(data.published),
    downloadsCount: Number(data.downloadsCount ?? 0),
    ratingSum: Number(data.ratingSum ?? 0),
    ratingCount: Number(data.ratingCount ?? 0),
    averageRating: Number(data.averageRating ?? 0),
    commentsCount: Number(data.commentsCount ?? 0),
    createdBy: String(data.createdBy ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mapDocToAnnouncement(id, data) {
  return {
    id,
    title: String(data.title ?? ''),
    badge: String(data.badge ?? 'Annonce'),
    message: String(data.message ?? ''),
    imageUrl: String(data.imageUrl ?? ''),
    linkedAppId: String(data.linkedAppId ?? ''),
    linkedAppName: String(data.linkedAppName ?? ''),
    ctaLabel: String(data.ctaLabel ?? ''),
    active: Boolean(data.active),
    createdBy: String(data.createdBy ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mergeAppsWithServerDownloads() {
  state.apps = state.rawApps.map((app) => ({
    ...app,
    downloadsCount: app.downloadsCount + (state.serverDownloads[app.id] ?? 0),
  }));
}

function renderAppIconHtml(app, sizeClass = 'w-14 h-14 rounded-2xl text-xl') {
  if (app.iconUrl) {
    return `<img src="${escapeHtml(app.iconUrl)}" alt="${escapeHtml(app.name)}" referrerpolicy="no-referrer" class="${sizeClass} object-cover border border-zinc-200 dark:border-zinc-800 shrink-0 bg-zinc-100 dark:bg-zinc-800" />`;
  }
  const grad = ICON_GRADIENTS[app.iconTheme] || ICON_GRADIENTS.cobalt;
  const letter = escapeHtml((app.name || 'A').charAt(0).toUpperCase());
  return `<div class="${sizeClass} bg-gradient-to-br ${grad} text-white font-display font-bold flex items-center justify-center shadow-xs shrink-0 select-none">${letter}</div>`;
}

function renderStarsHtml(score, size = 'w-3.5 h-3.5') {
  const rounded = Math.round(Number(score || 0));
  return Array.from({ length: 5 }, (_, i) => {
    const filled = i + 1 <= rounded;
    return `<svg class="${size} ${filled ? 'text-amber-500 fill-amber-500' : 'text-zinc-300 dark:text-zinc-700'}" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
  }).join('');
}

function renderHeader() {
  const headerEl = document.getElementById('site-header');
  if (!headerEl) return;

  const isDark = getTheme() === 'dark';
  const isStore = PAGE_TYPE === 'store' && state.activeView === 'store';
  const isGames = PAGE_TYPE === 'store' && state.activeView === 'games';
  const isApps = PAGE_TYPE === 'store' && state.activeView === 'apps';
  const isRankings = PAGE_TYPE === 'rankings';
  const isAdminPage = PAGE_TYPE === 'admin';

  const navClass = (active) =>
    active
      ? 'py-1.5 border-b-2 border-[#01875F] dark:border-emerald-400 text-[#01875F] dark:text-emerald-400 font-semibold whitespace-nowrap'
      : 'py-1.5 border-b-2 border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap transition-colors';

  const mobileNavClass = (active) =>
    active
      ? 'px-3 py-1 rounded-md text-xs font-semibold bg-[#01875F] text-white whitespace-nowrap'
      : 'px-3 py-1 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 whitespace-nowrap';

  const user = state.user;
  const userName = user
    ? escapeHtml(user.displayName || user.email?.split('@')[0] || 'Mon compte')
    : '';
  const initial = userName ? userName.charAt(0).toUpperCase() : 'U';

  const authActionsHtml = user
    ? `
      <div class="flex items-center gap-1.5 sm:gap-2">
        ${
          state.isAdmin && !isAdminPage
            ? `<a href="admin.html" class="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#01875F]/12 dark:bg-emerald-500/20 text-[#01875F] dark:text-emerald-300 text-xs font-semibold whitespace-nowrap hover:bg-[#01875F]/20 transition-colors">Admin</a>`
            : ''
        }
        <div class="inline-flex items-center gap-2 px-2 sm:px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 max-w-[140px] sm:max-w-[200px]">
          ${
            user.photoURL
              ? `<img src="${escapeHtml(user.photoURL)}" alt="${userName}" referrerpolicy="no-referrer" class="w-5 h-5 rounded-full object-cover shrink-0" />`
              : `<span class="w-5 h-5 rounded-full bg-[#01875F] text-white text-[11px] font-bold flex items-center justify-center shrink-0">${initial}</span>`
          }
          <span class="text-xs font-semibold text-zinc-800 dark:text-zinc-100 truncate">${userName}</span>
        </div>
        <button
          id="btn-logout"
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] sm:text-xs font-semibold text-zinc-700 dark:text-zinc-300 whitespace-nowrap cursor-pointer"
        >
          <span class="sm:hidden">Quitter</span>
          <span class="hidden sm:inline">Déconnexion</span>
        </button>
      </div>
    `
    : `
      <button
        id="btn-open-register"
        type="button"
        class="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer"
      >
        <span class="sm:hidden">S'inscrire</span>
        <span class="hidden sm:inline">Créer un compte</span>
      </button>
      <button
        id="btn-open-login"
        type="button"
        class="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-[#01875F] hover:bg-[#016d4c] text-white text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer"
      >
        <span class="sm:hidden">Connexion</span>
        <span class="hidden sm:inline">Se connecter</span>
      </button>
    `;

  const themeSvg = isDark
    ? `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`
    : `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;

  headerEl.innerHTML = `
    <div class="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
      <a
        href="index.html"
        class="inline-flex items-center gap-2 sm:gap-2.5 font-display text-sm sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0"
      >
        <span class="inline-flex items-center justify-center overflow-hidden shrink-0 bg-[#01875F] shadow-xs w-7 h-7 sm:w-8 sm:h-8 rounded-lg">
          <img src="assets/logo.jpg" alt="Logo AppStore Pro" class="w-full h-full object-cover scale-[1.82]" />
        </span>
        <span>AppStore Pro</span>
      </a>

      <nav aria-label="Navigation principale" class="hidden md:flex items-center gap-7 text-sm font-medium">
        <a href="index.html" data-nav="store" class="${navClass(isStore)}">Accueil</a>
        <a href="index.html?vue=jeux" data-nav="games" class="${navClass(isGames)}">Jeux</a>
        <a href="index.html?vue=applications" data-nav="apps" class="${navClass(isApps)}">Applications</a>
        <a href="classements.html" class="${navClass(isRankings)}">Classements</a>
        ${
          state.isAdmin
            ? `<a href="admin.html" class="${navClass(isAdminPage)}">Administration</a>`
            : ''
        }
      </nav>

      <div class="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        <button
          id="btn-theme-toggle"
          type="button"
          aria-label="Basculer le thème"
          title="Basculer le thème"
          class="inline-flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          ${themeSvg}
          <span class="hidden lg:inline text-xs font-semibold">${isDark ? 'Mode clair' : 'Mode sombre'}</span>
        </button>
        ${authActionsHtml}
      </div>
    </div>

    <nav aria-label="Navigation mobile" class="md:hidden border-t border-zinc-100 dark:border-zinc-900 px-3 py-1.5 flex items-center justify-around gap-1 overflow-x-auto">
      <a href="index.html" data-nav="store" class="${mobileNavClass(isStore)}">Accueil</a>
      <a href="index.html?vue=jeux" data-nav="games" class="${mobileNavClass(isGames)}">Jeux</a>
      <a href="index.html?vue=applications" data-nav="apps" class="${mobileNavClass(isApps)}">Applications</a>
      <a href="classements.html" class="${mobileNavClass(isRankings)}">Classements</a>
      ${state.isAdmin ? `<a href="admin.html" class="${mobileNavClass(isAdminPage)}">Admin</a>` : ''}
    </nav>
  `;

  document.getElementById('btn-theme-toggle')?.addEventListener('click', toggleTheme);
  document.getElementById('btn-open-register')?.addEventListener('click', () => openAuthModal('register'));
  document.getElementById('btn-open-login')?.addEventListener('click', () => openAuthModal('login'));
  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    await signOut(auth);
  });

  if (PAGE_TYPE === 'store') {
    headerEl.querySelectorAll('a[data-nav]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const nav = link.getAttribute('data-nav');
        state.activeView = nav;
        if (nav === 'games') {
          state.selectedCategory = 'Jeux';
        } else {
          state.selectedCategory = 'Toutes';
        }
        const url = nav === 'games' ? '?vue=jeux' : nav === 'apps' ? '?vue=applications' : 'index.html';
        window.history.replaceState({}, '', url);
        renderHeader();
        renderStorePage();
      });
    });
  }
}

function openAuthModal(mode = 'login') {
  state.authModalOpen = true;
  state.authModalMode = mode;
  state.authError = null;
  state.authSuggestLogin = false;
  renderAuthModal();
}

function closeAuthModal() {
  state.authModalOpen = false;
  state.authError = null;
  state.authSuggestLogin = false;
  renderAuthModal();
}

function renderAuthModal() {
  let root = document.getElementById('auth-modal-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'auth-modal-root';
    document.body.appendChild(root);
  }

  if (!state.authModalOpen) {
    root.innerHTML = '';
    return;
  }

  const isReg = state.authModalMode === 'register';
  const busy = state.authSubmitting || state.authGoogleLoading;

  root.innerHTML = `
    <div id="auth-backdrop" class="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/65 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
      <div class="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden">
        <div class="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div class="flex items-center gap-3">
            <span class="inline-flex items-center justify-center overflow-hidden shrink-0 bg-[#01875F] shadow-xs w-9 h-9 rounded-xl">
              <img src="assets/logo.jpg" alt="Logo AppStore Pro" class="w-full h-full object-cover scale-[1.82]" />
            </span>
            <div>
              <h2 id="auth-modal-title" class="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                ${isReg ? 'Créer un compte' : 'Se connecter'}
              </h2>
              <p class="text-xs text-zinc-500 dark:text-zinc-400">
                ${
                  isReg
                    ? 'Inscrivez-vous pour noter les applis et laisser vos avis.'
                    : 'Accédez à votre compte AppStore Pro.'
                }
              </p>
            </div>
          </div>
          <button id="auth-close-btn" type="button" aria-label="Fermer la fenêtre de connexion" class="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>

        <div class="px-6 pt-5">
          <div role="tablist" aria-label="Choix de connexion ou création de compte" class="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
            <button id="auth-tab-register" type="button" role="tab" aria-selected="${isReg}" class="py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${isReg ? 'bg-white dark:bg-zinc-800 text-[#01875F] dark:text-emerald-400 shadow-xs' : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'}">
              Créer un compte
            </button>
            <button id="auth-tab-login" type="button" role="tab" aria-selected="${!isReg}" class="py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${!isReg ? 'bg-white dark:bg-zinc-800 text-[#01875F] dark:text-emerald-400 shadow-xs' : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'}">
              Se connecter
            </button>
          </div>
        </div>

        <div class="p-6 space-y-5">
          ${
            state.authError
              ? `<div role="alert" class="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300 space-y-2">
                  <p>${escapeHtml(state.authError)}</p>
                  ${
                    state.authSuggestLogin
                      ? `<button id="auth-switch-login-hint" type="button" class="font-semibold underline text-red-800 dark:text-red-200 cursor-pointer">Aller sur « Se connecter »</button>`
                      : ''
                  }
                </div>`
              : ''
          }

          <form id="auth-form" class="space-y-4">
            ${
              isReg
                ? `<div>
                    <label for="auth-fullname" class="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Nom complet</label>
                    <input id="auth-fullname" name="fullName" type="text" required maxlength="80" placeholder="Ex. Marie Dupont" class="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#01875F]" />
                  </div>`
                : ''
            }
            <div>
              <label for="auth-email" class="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Adresse e-mail</label>
              <input id="auth-email" name="email" type="email" required placeholder="vous@exemple.com" class="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#01875F]" />
            </div>
            <div>
              <label for="auth-password" class="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Mot de passe</label>
              <input id="auth-password" name="password" type="password" required minlength="6" placeholder="Minimum 6 caractères" class="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#01875F]" />
            </div>
            ${
              isReg
                ? `<div>
                    <label for="auth-confirm-password" class="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">Confirmer le mot de passe</label>
                    <input id="auth-confirm-password" name="confirmPassword" type="password" required minlength="6" placeholder="Retapez votre mot de passe" class="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#01875F]" />
                  </div>`
                : ''
            }
            <button type="submit" ${busy ? 'disabled' : ''} class="w-full py-2.5 px-4 rounded-xl bg-[#01875F] hover:bg-[#016d4c] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer">
              ${
                state.authSubmitting
                  ? isReg
                    ? 'Création du compte...'
                    : 'Connexion...'
                  : isReg
                  ? 'Créer mon compte'
                  : 'Se connecter'
              }
            </button>
          </form>

          <div class="relative flex items-center justify-center">
            <div class="border-t border-zinc-200 dark:border-zinc-800 w-full"></div>
            <span class="px-3 bg-white dark:bg-zinc-900 text-[11px] font-medium text-zinc-400 uppercase tracking-wider shrink-0">ou en 1 clic</span>
            <div class="border-t border-zinc-200 dark:border-zinc-800 w-full"></div>
          </div>

          <button id="auth-google-btn" type="button" ${busy ? 'disabled' : ''} class="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50 text-sm font-semibold text-zinc-800 dark:text-zinc-100 transition-colors cursor-pointer">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"/>
              <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"/>
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"/>
            </svg>
            <span>${state.authGoogleLoading ? 'Connexion Google...' : isReg ? 'Créer un compte avec Google' : 'Se connecter avec Google'}</span>
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('auth-close-btn')?.addEventListener('click', closeAuthModal);
  document.getElementById('auth-backdrop')?.addEventListener('click', (e) => {
    if (e.target?.id === 'auth-backdrop') closeAuthModal();
  });
  document.getElementById('auth-tab-register')?.addEventListener('click', () => openAuthModal('register'));
  document.getElementById('auth-tab-login')?.addEventListener('click', () => openAuthModal('login'));
  document.getElementById('auth-switch-login-hint')?.addEventListener('click', () => openAuthModal('login'));

  document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const email = String(form.email?.value || '').trim();
    const password = String(form.password?.value || '');
    const fullName = String(form.fullName?.value || '').trim();
    const confirmPassword = String(form.confirmPassword?.value || '');

    if (!email || !email.includes('@')) {
      state.authError = 'Veuillez saisir une adresse e-mail valide.';
      renderAuthModal();
      return;
    }
    if (password.length < 6) {
      state.authError = 'Le mot de passe doit contenir au moins 6 caractères.';
      renderAuthModal();
      return;
    }
    if (isReg) {
      if (fullName.length < 2) {
        state.authError = 'Veuillez indiquer votre nom (au moins 2 caractères).';
        renderAuthModal();
        return;
      }
      if (password !== confirmPassword) {
        state.authError = 'Les deux mots de passe ne correspondent pas.';
        renderAuthModal();
        return;
      }
    }

    state.authSubmitting = true;
    state.authError = null;
    state.authSuggestLogin = false;
    renderAuthModal();

    try {
      if (isReg) {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (fullName) {
          await updateProfile(cred.user, { displayName: fullName.slice(0, 80) });
          await cred.user.reload().catch(() => null);
        }
        void sendEmailVerification(cred.user).catch(() => null);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      closeAuthModal();
    } catch (err) {
      const translated = translateFirebaseAuthError(err);
      state.authError = translated.message;
      state.authSuggestLogin = Boolean(translated.suggestLoginTab);
    } finally {
      state.authSubmitting = false;
      if (state.authModalOpen) renderAuthModal();
    }
  });

  document.getElementById('auth-google-btn')?.addEventListener('click', async () => {
    state.authGoogleLoading = true;
    state.authError = null;
    state.authSuggestLogin = false;
    renderAuthModal();
    try {
      await signInWithPopup(auth, googleProvider);
      closeAuthModal();
    } catch (err) {
      const translated = translateFirebaseAuthError(err);
      if (translated.message !== 'Connexion annulée avant la fin.') {
        state.authError = translated.message;
      }
    } finally {
      state.authGoogleLoading = false;
      if (state.authModalOpen) renderAuthModal();
    }
  });
}

function renderDownloadBar() {
  let root = document.getElementById('download-bar-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'download-bar-root';
    document.body.appendChild(root);
  }

  const items = Object.values(state.downloads);
  if (items.length === 0) {
    root.innerHTML = '';
    return;
  }

  root.innerHTML = `
    <div class="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[400px] z-40 space-y-2.5" aria-live="polite">
      ${items
        .map((dl) => {
          const isError = dl.status === 'error';
          const isDone = dl.status === 'completed';
          const loadedMb = (dl.loadedBytes / (1024 * 1024)).toFixed(1);
          const totalMb = Math.max(0.1, dl.totalBytes / (1024 * 1024)).toFixed(1);
          return `
            <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl p-4 space-y-2.5">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <p class="text-xs font-bold text-zinc-900 dark:text-zinc-50 truncate">${escapeHtml(dl.appName)}</p>
                  <p class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">${escapeHtml(dl.apkFileName)}</p>
                </div>
                <button type="button" data-dismiss-dl="${escapeHtml(dl.appId)}" aria-label="Fermer la barre de téléchargement" class="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer shrink-0">
                  ${isDone || isError ? 'Fermer' : 'Annuler'}
                </button>
              </div>
              <div class="h-2.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <div class="h-full rounded-full transition-all duration-200 ${isError ? 'bg-red-500' : isDone ? 'bg-emerald-500' : 'bg-[#01875F] progress-sheen'}" style="width: ${Math.min(100, Math.max(4, dl.percent))}%"></div>
              </div>
              <div class="flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                <span>${isError ? escapeHtml(dl.error || 'Téléchargement impossible') : isDone ? 'Téléchargement terminé !' : `Téléchargement en cours... ${dl.percent}%`}</span>
                <span>${loadedMb} / ${totalMb} Mo</span>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  root.querySelectorAll('[data-dismiss-dl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const appId = btn.getAttribute('data-dismiss-dl');
      const ctrl = state.downloadControllers.get(appId);
      if (ctrl) {
        ctrl.abort();
        state.downloadControllers.delete(appId);
      }
      delete state.downloads[appId];
      renderDownloadBar();
    });
  });
}

async function startApkDownload(app) {
  if (!app) return;
  const existing = state.downloadControllers.get(app.id);
  if (existing) existing.abort();

  const controller = new AbortController();
  state.downloadControllers.set(app.id, controller);

  const estimatedTotal = Math.max(256 * 1024, Math.round((app.fileSizeMb || 10) * 1024 * 1024));
  state.downloads[app.id] = {
    appId: app.id,
    appName: app.name,
    apkFileName: app.apkFileName,
    loadedBytes: 0,
    totalBytes: estimatedTotal,
    percent: 6,
    status: 'downloading',
    error: null,
  };
  renderDownloadBar();

  const targetUrl =
    app.apkUrl && (app.apkUrl.startsWith('/') || app.apkUrl.startsWith('http://') || app.apkUrl.startsWith('https://'))
      ? app.apkUrl
      : '';

  if (!targetUrl) {
    state.downloads[app.id].status = 'error';
    state.downloads[app.id].error = 'Aucun lien APK valide configuré pour cette application.';
    renderDownloadBar();
    return;
  }

  const downloadWithQuery =
    targetUrl.startsWith('/api/apks/')
      ? `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}appId=${encodeURIComponent(app.id)}`
      : targetUrl;

  try {
    const resp = await fetch(downloadWithQuery, { signal: controller.signal });
    if (!resp.ok) {
      let msg = 'Fichier APK introuvable sur le serveur.';
      try {
        const json = await resp.json();
        if (json?.error) msg = json.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }

    const headerLen = Number(resp.headers.get('Content-Length') || 0);
    const totalBytes = headerLen > 0 ? headerLen : estimatedTotal;
    const chunks = [];
    let loadedBytes = 0;

    if (resp.body) {
      const reader = resp.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loadedBytes += value.byteLength;
          const pct = Math.min(98, Math.max(8, Math.round((loadedBytes / totalBytes) * 100)));
          state.downloads[app.id] = {
            ...state.downloads[app.id],
            loadedBytes,
            totalBytes: Math.max(totalBytes, loadedBytes),
            percent: pct,
          };
          renderDownloadBar();
        }
      }
    } else {
      const buf = await resp.arrayBuffer();
      chunks.push(buf);
      loadedBytes = buf.byteLength;
    }

    if (loadedBytes < 256 * 1024) {
      state.downloads[app.id].percent = 70;
      state.downloads[app.id].loadedBytes = loadedBytes;
      renderDownloadBar();
      await new Promise((r) => setTimeout(r, 180));
    }

    const blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = app.apkFileName || 'application.apk';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

    state.downloads[app.id] = {
      ...state.downloads[app.id],
      loadedBytes: Math.max(loadedBytes, totalBytes),
      totalBytes: Math.max(loadedBytes, totalBytes),
      percent: 100,
      status: 'completed',
    };
    renderDownloadBar();

    if (state.user && state.firestoreAppIds.has(app.id)) {
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'apps', app.id), {
          downloadsCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch {
        // non-blocking
      }
    }

    setTimeout(() => {
      if (state.downloads[app.id]?.status === 'completed') {
        delete state.downloads[app.id];
        renderDownloadBar();
      }
    }, 4500);
  } catch (err) {
    if (err?.name === 'AbortError') return;
    // External link without CORS: trigger browser direct link fallback
    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      const a = document.createElement('a');
      a.href = targetUrl;
      a.download = app.apkFileName || 'application.apk';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      state.downloads[app.id] = {
        ...state.downloads[app.id],
        loadedBytes: estimatedTotal,
        totalBytes: estimatedTotal,
        percent: 100,
        status: 'completed',
      };
      renderDownloadBar();
      setTimeout(() => {
        if (state.downloads[app.id]?.status === 'completed') {
          delete state.downloads[app.id];
          renderDownloadBar();
        }
      }, 3500);
      return;
    }

    state.downloads[app.id] = {
      ...state.downloads[app.id],
      percent: 0,
      status: 'error',
      error: err instanceof Error ? err.message : 'Échec du téléchargement de l’APK.',
    };
    renderDownloadBar();
  } finally {
    state.downloadControllers.delete(app.id);
  }
}

function renderStorePage() {
  if (PAGE_TYPE !== 'store') return;
  const mainEl = document.getElementById('store-main');
  if (!mainEl) return;

  const activeAnnouncements = state.announcements.filter((a) => a.active);
  const appById = new Map(state.apps.filter((a) => a.published).map((a) => [a.id, a]));
  const effectiveCategory = state.activeView === 'games' ? 'Jeux' : state.selectedCategory;
  const filteredApps = filterAndSortApps(state.apps, {
    query: state.searchQuery,
    category: effectiveCategory,
    sortBy: state.sortBy,
  });

  const rankedAll = filterAndSortApps(state.apps, { sortBy: 'top' });
  const heroApp = rankedAll.find((a) => a.featured) || rankedAll[0] || null;
  const showHero =
    heroApp &&
    !state.searchQuery.trim() &&
    state.activeView === 'store' &&
    state.selectedCategory === 'Toutes';

  const catTabs = ['Toutes', ...APP_CATEGORIES];
  const activeAnnHtml = activeAnnouncements.length
    ? `
      <section class="space-y-4" aria-label="Annonces et nouveautés">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">Annonces</h2>
          <span class="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">${activeAnnouncements.length} annonce${activeAnnouncements.length > 1 ? 's' : ''}</span>
        </div>
        <div class="grid gap-4 ${activeAnnouncements.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}">
          ${activeAnnouncements
            .map((ann, idx) => {
              const linkedApp = ann.linkedAppId ? appById.get(ann.linkedAppId) : null;
              const dateLabel = new Intl.DateTimeFormat('fr-FR', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }).format(new Date(ann.updatedAtMs));
              const stagger = `stagger-${Math.min(idx, 8)}`;
              return `
                <article class="group app-card-interactive animate-card-enter ${stagger} flex flex-col sm:flex-row items-stretch bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden hover:-translate-y-0.5 hover:border-[#01875F]/40 hover:shadow-md">
                  <div class="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-4 min-w-0">
                    <div class="space-y-2">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#01875F]/15 text-[#01875F] dark:text-emerald-300 text-xs font-semibold">${escapeHtml(ann.badge)}</span>
                        <span class="text-xs text-zinc-500 dark:text-zinc-400">${escapeHtml(dateLabel)}</span>
                      </div>
                      <h3 class="text-lg font-bold text-zinc-900 dark:text-zinc-50">${escapeHtml(ann.title)}</h3>
                      <p class="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">${escapeHtml(ann.message)}</p>
                    </div>
                    ${
                      linkedApp
                        ? `<div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-200/80 dark:border-zinc-800">
                            <div class="flex items-center gap-2.5 min-w-0">
                              ${renderAppIconHtml(linkedApp, 'w-9 h-9 rounded-lg text-sm')}
                              <div class="min-w-0">
                                <p class="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">${escapeHtml(linkedApp.name)}</p>
                                <p class="text-[11px] text-zinc-500 truncate">${escapeHtml(linkedApp.category)} · v${escapeHtml(linkedApp.version)}</p>
                              </div>
                            </div>
                            <a href="application.html?id=${encodeURIComponent(linkedApp.id)}" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold whitespace-nowrap">
                              ${escapeHtml(ann.ctaLabel || 'Découvrir')} →
                            </a>
                          </div>`
                        : ''
                    }
                  </div>
                  ${
                    ann.imageUrl
                      ? `<div class="sm:w-52 shrink-0 bg-zinc-200 dark:bg-zinc-800 min-h-[150px] overflow-hidden"><img src="${escapeHtml(ann.imageUrl)}" alt="${escapeHtml(ann.title)}" referrerpolicy="no-referrer" class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" /></div>`
                      : ''
                  }
                </article>
              `;
            })
            .join('')}
        </div>
      </section>
    `
    : '';

  const heroHtml = showHero
    ? `
      <section class="relative overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-gradient-to-br from-emerald-50 via-white to-zinc-50 dark:from-zinc-900 dark:via-zinc-950 dark:to-zinc-900 p-6 sm:p-8">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div class="flex items-start gap-4 sm:gap-5 max-w-2xl">
            ${renderAppIconHtml(heroApp, 'w-16 h-16 sm:w-20 sm:h-20 rounded-2xl text-2xl')}
            <div class="space-y-1.5">
              <span class="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#01875F]/15 text-[#01875F] dark:text-emerald-300 text-xs font-semibold">À la une · ${escapeHtml(heroApp.category)}</span>
              <h1 class="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">${escapeHtml(heroApp.name)}</h1>
              <p class="text-sm text-zinc-600 dark:text-zinc-300">${escapeHtml(heroApp.tagline)}</p>
              <p class="text-xs text-zinc-500 dark:text-zinc-400">${escapeHtml(heroApp.developer)} · v${escapeHtml(heroApp.version)} · ${formatFileSize(heroApp.fileSizeMb)}</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-3 shrink-0">
            <button type="button" data-download-id="${escapeHtml(heroApp.id)}" class="px-5 py-2.5 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-sm font-semibold transition-colors cursor-pointer">
              Installer l'APK
            </button>
            <a href="application.html?id=${encodeURIComponent(heroApp.id)}" class="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              Voir la fiche
            </a>
          </div>
        </div>
      </section>
    `
    : '';

  const catalogGridHtml = state.loading
    ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">${Array.from({ length: 3 })
        .map(
          () =>
            `<div class="h-44 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 animate-pulse"></div>`
        )
        .join('')}</div>`
    : filteredApps.length === 0
    ? `<div class="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 sm:p-14 text-center space-y-3">
        <h3 class="text-lg font-bold text-zinc-900 dark:text-zinc-100">
          ${state.searchQuery.trim() ? 'Aucun résultat pour cette recherche' : 'Aucune application publiée pour le moment'}
        </h3>
        <p class="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
          ${
            state.searchQuery.trim()
              ? 'Essayez un autre mot-clé ou réinitialisez les filtres de catégorie.'
              : 'La boutique est prête. Les applications et jeux Android apparaîtront ici en temps réel dès leur publication.'
          }
        </p>
      </div>`
    : `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        ${filteredApps
          .map((app, idx) => {
            const stagger = `stagger-${Math.min(idx, 8)}`;
            return `
              <article class="group app-card-interactive animate-card-enter ${stagger} bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 hover:-translate-y-1 hover:border-[#01875F]/45 hover:shadow-lg">
                <div class="flex items-start gap-3.5 min-w-0">
                  <a href="application.html?id=${encodeURIComponent(app.id)}" class="shrink-0 transition-transform duration-200 group-hover:scale-105">
                    ${renderAppIconHtml(app, 'w-14 h-14 rounded-2xl text-xl')}
                  </a>
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[11px] font-semibold text-[#01875F] dark:text-emerald-400">#${app.categoryRank} ${escapeHtml(app.category)}</span>
                      <span class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">v${escapeHtml(app.version)}</span>
                    </div>
                    <a href="application.html?id=${encodeURIComponent(app.id)}" class="block font-bold text-base text-zinc-900 dark:text-zinc-50 hover:text-[#01875F] dark:hover:text-emerald-400 truncate">
                      ${escapeHtml(app.name)}
                    </a>
                    <p class="text-xs text-zinc-500 dark:text-zinc-400 truncate">${escapeHtml(app.developer)}</p>
                  </div>
                </div>
                <p class="text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-relaxed">${escapeHtml(app.tagline)}</p>
                <div class="flex items-center justify-between gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <div class="flex items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                    <span class="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100">
                      ${app.averageRating > 0 ? app.averageRating.toFixed(1) : '—'}
                      <svg class="w-3.5 h-3.5 text-amber-500 fill-amber-500" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                    </span>
                    <span>${formatDownloads(app.downloadsCount)} tél.</span>
                    <span>${formatFileSize(app.fileSizeMb)}</span>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <a href="application.html?id=${encodeURIComponent(app.id)}" class="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                      Fiche
                    </a>
                    <button type="button" data-download-id="${escapeHtml(app.id)}" class="px-3 py-1.5 rounded-lg bg-[#01875F] hover:bg-[#016d4c] active:scale-[0.97] text-white text-xs font-semibold cursor-pointer">
                      Installer
                    </button>
                  </div>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>`;

  const headingTitle =
    state.activeView === 'games'
      ? 'Jeux Android'
      : state.selectedCategory === 'Toutes'
      ? 'Applications recommandées'
      : state.selectedCategory;

  mainEl.innerHTML = `
    <section class="space-y-4" aria-label="Recherche et filtres">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="relative flex-1 max-w-2xl">
          <input
            id="store-search-input"
            type="search"
            value="${escapeHtml(state.searchQuery)}"
            placeholder="Rechercher applis, jeux ou éditeurs..."
            aria-label="Rechercher dans AppStore Pro"
            class="w-full pl-5 pr-4 py-3 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#01875F]"
          />
        </div>
        <div class="flex items-center gap-3 shrink-0">
          <label for="store-sort-select" class="text-xs font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap">Trier :</label>
          <select id="store-sort-select" class="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            <option value="top" ${state.sortBy === 'top' ? 'selected' : ''}>Meilleurs classements</option>
            <option value="rating" ${state.sortBy === 'rating' ? 'selected' : ''}>Mieux notées</option>
            <option value="downloads" ${state.sortBy === 'downloads' ? 'selected' : ''}>Plus téléchargées</option>
            <option value="recent" ${state.sortBy === 'recent' ? 'selected' : ''}>Mises à jour récentes</option>
          </select>
        </div>
      </div>

      ${
        state.activeView !== 'games'
          ? `<div class="flex items-center gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filtrer par catégorie">
              ${catTabs
                .map((cat) => {
                  const active = state.selectedCategory === cat;
                  return `<button type="button" data-cat-tab="${escapeHtml(cat)}" class="px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#01875F]/15 text-[#01875F] dark:text-emerald-300 border border-[#01875F]/30'
                      : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }">${cat === 'Toutes' ? 'Pour vous' : escapeHtml(cat)}</button>`;
                })
                .join('')}
            </div>`
          : ''
      }
    </section>

    ${activeAnnHtml}
    ${heroHtml}

    <section class="space-y-4" aria-label="Liste des applications">
      <div class="flex items-center justify-between">
        <h2 class="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">${escapeHtml(headingTitle)}</h2>
        <span class="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">${filteredApps.length} résultat${filteredApps.length > 1 ? 's' : ''}</span>
      </div>
      ${catalogGridHtml}
    </section>
  `;

  const searchInput = document.getElementById('store-search-input');
  searchInput?.addEventListener('input', (e) => {
    const pos = e.target.selectionStart;
    state.searchQuery = e.target.value;
    renderStorePage();
    const nextInput = document.getElementById('store-search-input');
    if (nextInput) {
      nextInput.focus();
      if (typeof pos === 'number') nextInput.setSelectionRange(pos, pos);
    }
  });

  document.getElementById('store-sort-select')?.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderStorePage();
  });

  mainEl.querySelectorAll('[data-cat-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedCategory = btn.getAttribute('data-cat-tab') || 'Toutes';
      renderStorePage();
    });
  });

  mainEl.querySelectorAll('[data-download-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-download-id');
      const app = state.apps.find((a) => a.id === id);
      if (app) void startApkDownload(app);
    });
  });
}

function renderRankingsPage() {
  if (PAGE_TYPE !== 'rankings') return;
  const mainEl = document.getElementById('rankings-main');
  if (!mainEl) return;

  const tabs = ['Toutes', ...APP_CATEGORIES];
  const ranked = filterAndSortApps(state.apps, {
    category: state.rankingsCategory,
    sortBy: 'top',
  });

  mainEl.innerHTML = `
    <div class="space-y-2">
      <h1 class="font-display text-2xl sm:text-3xl font-bold tracking-tight">Meilleurs classements par catégorie</h1>
      <p class="text-sm text-zinc-600 dark:text-zinc-400">
        Palmarès établi en temps réel selon les notes vérifiées et le volume de téléchargements APK.
      </p>
    </div>

    <div class="flex items-center gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Catégories de classement">
      ${tabs
        .map((cat) => {
          const active = state.rankingsCategory === cat;
          return `<button type="button" data-rank-cat="${escapeHtml(cat)}" class="px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
            active
              ? 'bg-[#01875F] text-white'
              : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
          }">${escapeHtml(cat)}</button>`;
        })
        .join('')}
    </div>

    ${
      state.loading
        ? `<div class="space-y-3">${Array.from({ length: 4 })
            .map(() => `<div class="h-20 rounded-2xl bg-zinc-100 dark:bg-zinc-900 animate-pulse"></div>`)
            .join('')}</div>`
        : ranked.length === 0
        ? `<div class="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-2">
            <p class="text-base font-semibold">Aucune application classée pour le moment</p>
            <p class="text-sm text-zinc-500 dark:text-zinc-400">Les classements apparaîtront dès que les premières applications seront publiées.</p>
          </div>`
        : `<div class="space-y-3">
            ${ranked
              .map((app, idx) => {
                const stagger = `stagger-${Math.min(idx, 8)}`;
                return `
                  <article class="app-card-interactive animate-card-enter ${stagger} flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 hover:border-[#01875F]/40 hover:shadow-md">
                    <div class="flex items-center gap-4 min-w-0">
                      <span class="w-8 text-center font-display text-lg font-bold tabular-nums ${idx < 3 ? 'text-[#01875F] dark:text-emerald-400' : 'text-zinc-400'}">${idx + 1}</span>
                      <a href="application.html?id=${encodeURIComponent(app.id)}" class="shrink-0">
                        ${renderAppIconHtml(app, 'w-14 h-14 rounded-2xl text-xl')}
                      </a>
                      <div class="min-w-0 space-y-0.5">
                        <a href="application.html?id=${encodeURIComponent(app.id)}" class="block font-bold text-base text-zinc-900 dark:text-zinc-50 hover:text-[#01875F] truncate">${escapeHtml(app.name)}</a>
                        <p class="text-xs text-zinc-500 dark:text-zinc-400 truncate">${escapeHtml(app.developer)} · ${escapeHtml(app.category)} · v${escapeHtml(app.version)}</p>
                        <div class="flex items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                          <span class="font-semibold text-zinc-900 dark:text-zinc-100">${app.averageRating > 0 ? app.averageRating.toFixed(1) : '—'} ★</span>
                          <span>${formatDownloads(app.downloadsCount)} téléchargements</span>
                          <span>${formatFileSize(app.fileSizeMb)}</span>
                        </div>
                      </div>
                    </div>
                    <div class="flex items-center gap-2.5 shrink-0 pl-12 sm:pl-0">
                      <a href="application.html?id=${encodeURIComponent(app.id)}" class="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800">Voir la fiche</a>
                      <button type="button" data-download-id="${escapeHtml(app.id)}" class="px-4 py-2 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold cursor-pointer">Installer</button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>`
    }
  `;

  mainEl.querySelectorAll('[data-rank-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.rankingsCategory = btn.getAttribute('data-rank-cat') || 'Toutes';
      renderRankingsPage();
    });
  });

  mainEl.querySelectorAll('[data-download-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-download-id');
      const app = state.apps.find((a) => a.id === id);
      if (app) void startApkDownload(app);
    });
  });
}

function subscribeDetailForApp(appId) {
  if (state.unsubDetail) {
    state.unsubDetail();
    state.unsubDetail = null;
  }
  if (!appId || !state.firestoreAppIds.has(appId)) {
    state.detailComments = [];
    state.detailUserScore = null;
    state.detailLoading = false;
    renderDetailPage();
    return;
  }

  let latestComments = [];
  let latestScore = null;

  const commentsQuery = query(
    collection(db, 'apps', appId, 'comments'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  const unsubComments = onSnapshot(
    commentsQuery,
    (snap) => {
      latestComments = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          appId: String(data.appId ?? appId),
          userId: String(data.userId ?? ''),
          userName: String(data.userName ?? 'Utilisateur'),
          userPhotoUrl: String(data.userPhotoUrl ?? ''),
          text: String(data.text ?? ''),
          rating: Number(data.rating ?? 5),
          createdAtMs: toMillis(data.createdAt),
        };
      });
      state.detailComments = latestComments;
      state.detailUserScore = latestScore;
      state.detailLoading = false;
      renderDetailPage();
    },
    () => {
      state.detailLoading = false;
      renderDetailPage();
    }
  );

  let unsubRating = () => {};
  if (state.user?.uid) {
    unsubRating = onSnapshot(
      doc(db, 'apps', appId, 'ratings', state.user.uid),
      (snap) => {
        latestScore = snap.exists() ? Number(snap.data().score ?? null) : null;
        state.detailUserScore = latestScore;
        if (latestScore) state.detailDraftScore = latestScore;
        renderDetailPage();
      },
      () => {}
    );
  }

  state.unsubDetail = () => {
    unsubComments();
    unsubRating();
  };
}

function renderDetailPage() {
  if (PAGE_TYPE !== 'detail') return;
  const mainEl = document.getElementById('detail-main');
  if (!mainEl) return;

  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get('id');
  const publishedApps = filterAndSortApps(state.apps, { sortBy: 'top' });
  const app =
    (requestedId ? state.apps.find((a) => a.id === requestedId && (a.published || state.isAdmin)) : null) ||
    (!requestedId ? publishedApps[0] : null);

  if (app && state.detailAppId !== app.id) {
    state.detailAppId = app.id;
    subscribeDetailForApp(app.id);
  }

  if (state.loading) {
    mainEl.innerHTML = `<div class="h-64 rounded-2xl bg-zinc-100 dark:bg-zinc-900 animate-pulse"></div>`;
    return;
  }

  if (!app) {
    mainEl.innerHTML = `
      <div class="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-4">
        <h1 class="text-xl font-bold">Application introuvable ou non publiée</h1>
        <p class="text-sm text-zinc-500 dark:text-zinc-400">
          ${
            publishedApps.length === 0
              ? 'Aucune application n’est encore publiée dans le catalogue.'
              : 'L’application demandée n’existe pas ou a été retirée.'
          }
        </p>
        <a href="index.html" class="inline-block px-5 py-2.5 rounded-xl bg-[#01875F] text-white text-sm font-semibold">Retour au catalogue</a>
      </div>
    `;
    return;
  }

  document.title = `${app.name} — AppStore Pro`;
  const dist = computeRatingDistribution(app.averageRating, app.ratingCount);
  const activeScore = state.detailUserScore || state.detailDraftScore || 5;

  mainEl.innerHTML = `
    <section class="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-zinc-200 dark:border-zinc-800">
      <div class="flex items-center gap-4 sm:gap-5">
        ${renderAppIconHtml(app, 'w-20 h-20 sm:w-24 sm:h-24 rounded-2xl text-3xl')}
        <div class="space-y-1">
          <h1 class="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">${escapeHtml(app.name)}</h1>
          <p class="text-sm font-semibold text-[#01875F] dark:text-emerald-400">${escapeHtml(app.developer)}</p>
          <p class="text-xs text-zinc-500 dark:text-zinc-400">${escapeHtml(app.category)} · ${escapeHtml(app.minAndroid)} · v${escapeHtml(app.version)}</p>
        </div>
      </div>
      <button id="detail-install-btn" type="button" class="px-7 py-3.5 rounded-xl bg-[#01875F] hover:bg-[#016d4c] active:scale-[0.98] text-white text-sm font-semibold transition-all cursor-pointer shrink-0">
        Installer l’APK (${formatFileSize(app.fileSizeMb)})
      </button>
    </section>

    <section class="grid grid-cols-3 gap-3 sm:gap-4 text-center">
      <div class="rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4">
        <p class="text-xl font-bold tabular-nums">${app.averageRating > 0 ? app.averageRating.toFixed(1) : '—'} ★</p>
        <p class="text-xs text-zinc-500">${app.ratingCount} avis</p>
      </div>
      <div class="rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4">
        <p class="text-xl font-bold tabular-nums">${formatDownloads(app.downloadsCount)}</p>
        <p class="text-xs text-zinc-500">Téléchargements</p>
      </div>
      <div class="rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4">
        <p class="text-xl font-bold tabular-nums">${formatFileSize(app.fileSizeMb)}</p>
        <p class="text-xs text-zinc-500">Taille APK</p>
      </div>
    </section>

    ${
      app.screenshots.length
        ? `<section class="space-y-3" aria-label="Captures d'écran">
            <h2 class="text-lg font-bold">Captures d’écran</h2>
            <div class="flex gap-3 overflow-x-auto pb-2">
              ${app.screenshots
                .map(
                  (url, i) => `
                  <button type="button" data-zoom-img="${escapeHtml(url)}" class="shrink-0 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 hover:opacity-95 cursor-pointer">
                    <img src="${escapeHtml(url)}" alt="Capture ${i + 1} de ${escapeHtml(app.name)}" referrerpolicy="no-referrer" class="h-56 w-auto object-cover" />
                  </button>`
                )
                .join('')}
            </div>
          </section>`
        : ''
    }

    <section class="grid grid-cols-1 lg:grid-cols-12 gap-8">
      <div class="lg:col-span-7 space-y-6">
        <div class="space-y-2">
          <h2 class="text-lg font-bold">À propos de cette application</h2>
          <p class="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 whitespace-pre-line">${escapeHtml(app.description || app.tagline)}</p>
        </div>
        ${
          app.changelog
            ? `<div class="space-y-2">
                <h2 class="text-lg font-bold">Nouveautés (v${escapeHtml(app.version)})</h2>
                <p class="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 whitespace-pre-line">${escapeHtml(app.changelog)}</p>
              </div>`
            : ''
        }
      </div>

      <div class="lg:col-span-5 space-y-5">
        <div class="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-3 text-sm">
          <h2 class="text-base font-bold">Informations APK</h2>
          <div class="flex justify-between gap-2"><span class="text-zinc-500">Catégorie</span><span>${escapeHtml(app.category)}</span></div>
          <div class="flex justify-between gap-2"><span class="text-zinc-500">Version</span><span class="font-mono">v${escapeHtml(app.version)}</span></div>
          <div class="flex justify-between gap-2"><span class="text-zinc-500">Paquet</span><span class="font-mono text-xs truncate">${escapeHtml(app.packageName)}</span></div>
          <div class="flex justify-between gap-2"><span class="text-zinc-500">Fichier APK</span><span class="font-mono text-xs truncate">${escapeHtml(app.apkFileName)}</span></div>
          <div class="flex justify-between gap-2"><span class="text-zinc-500">Compatibilité</span><span>${escapeHtml(app.minAndroid)}</span></div>
        </div>

        <div class="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-3">
          <h2 class="text-base font-bold">Répartition des notes</h2>
          ${dist
            .map(
              (row) => `
              <div class="flex items-center gap-3 text-xs">
                <span class="w-4 font-semibold tabular-nums">${row.stars}</span>
                <div class="flex-1 h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div class="h-full bg-[#01875F] rounded-full" style="width:${row.percentage}%"></div>
                </div>
                <span class="w-8 text-right text-zinc-500 tabular-nums">${row.percentage}%</span>
              </div>`
            )
            .join('')}
        </div>
      </div>
    </section>

    <section class="space-y-5 pt-4 border-t border-zinc-200 dark:border-zinc-800" aria-label="Notes et commentaires">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 class="text-lg font-bold">Notes et avis des utilisateurs</h2>
          <p class="text-xs text-zinc-500 dark:text-zinc-400">
            ${
              state.user
                ? state.detailUserScore
                  ? `Votre note actuelle : ${state.detailUserScore}/5`
                  : 'Cliquez sur les étoiles pour noter cette application.'
                : 'Connectez-vous ou créez un compte pour noter et commenter.'
            }
          </p>
        </div>
        <div class="flex items-center gap-1" role="group" aria-label="Donner une note de 1 à 5">
          ${[1, 2, 3, 4, 5]
            .map(
              (star) => `
              <button type="button" data-rate-star="${star}" aria-label="Noter ${star} étoile${star > 1 ? 's' : ''}" class="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer">
                <svg class="w-6 h-6 ${star <= activeScore ? 'text-amber-500 fill-amber-500' : 'text-zinc-300 dark:text-zinc-700'}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              </button>`
            )
            .join('')}
        </div>
      </div>

      <form id="detail-comment-form" class="space-y-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5">
        <textarea id="detail-comment-text" rows="3" maxlength="1000" required placeholder="${state.user ? 'Partagez votre avis sur cette application...' : 'Connectez-vous pour publier un commentaire...'}" class="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#01875F]"></textarea>
        <div class="flex items-center justify-between gap-3">
          <span id="detail-feedback-msg" class="text-xs text-zinc-500"></span>
          <button type="submit" class="px-5 py-2 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold cursor-pointer">
            Publier mon avis
          </button>
        </div>
      </form>

      <div class="space-y-3">
        ${
          state.detailComments.length === 0
            ? `<p class="text-sm text-zinc-500 dark:text-zinc-400">Aucun commentaire publié pour le moment.</p>`
            : state.detailComments
                .map((c) => {
                  const canDel = state.isAdmin || (state.user && state.user.uid === c.userId);
                  const dateLabel = new Intl.DateTimeFormat('fr-FR', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }).format(new Date(c.createdAtMs));
                  return `
                    <article class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-2">
                      <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2.5">
                          <span class="w-8 h-8 rounded-full bg-[#01875F]/15 text-[#01875F] dark:text-emerald-300 font-bold text-xs flex items-center justify-center">
                            ${escapeHtml(c.userName.charAt(0).toUpperCase())}
                          </span>
                          <div>
                            <p class="text-xs font-bold">${escapeHtml(c.userName)}</p>
                            <div class="flex items-center gap-1.5">${renderStarsHtml(c.rating)} <span class="text-[11px] text-zinc-500">${escapeHtml(dateLabel)}</span></div>
                          </div>
                        </div>
                        ${
                          canDel
                            ? `<button type="button" data-del-comment="${escapeHtml(c.id)}" class="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer">Supprimer</button>`
                            : ''
                        }
                      </div>
                      <p class="text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line">${escapeHtml(c.text)}</p>
                    </article>
                  `;
                })
                .join('')
        }
      </div>
    </section>

    ${
      state.lightboxUrl
        ? `<div id="detail-lightbox" class="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <img src="${escapeHtml(state.lightboxUrl)}" alt="Aperçu agrandi" class="max-h-[90vh] max-w-full rounded-xl shadow-2xl" />
          </div>`
        : ''
    }
  `;

  document.getElementById('detail-install-btn')?.addEventListener('click', () => void startApkDownload(app));
  document.getElementById('detail-lightbox')?.addEventListener('click', () => {
    state.lightboxUrl = null;
    renderDetailPage();
  });
  mainEl.querySelectorAll('[data-zoom-img]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lightboxUrl = btn.getAttribute('data-zoom-img');
      renderDetailPage();
    });
  });

  mainEl.querySelectorAll('[data-rate-star]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const score = Number(btn.getAttribute('data-rate-star') || 5);
      if (!state.user) {
        openAuthModal('login');
        return;
      }
      state.detailDraftScore = score;
      const msgEl = document.getElementById('detail-feedback-msg');
      try {
        const nextStats = computeUpdatedRatingStats(
          { ratingSum: app.ratingSum, ratingCount: app.ratingCount },
          state.detailUserScore,
          score
        );
        const ratingRef = doc(db, 'apps', app.id, 'ratings', state.user.uid);
        const existingRating = await getDoc(ratingRef);
        const displayName = (state.user.displayName || state.user.email?.split('@')[0] || 'Utilisateur').slice(0, 80);
        const batch = writeBatch(db);
        if (existingRating.exists()) {
          batch.update(ratingRef, { score, userName: displayName, updatedAt: serverTimestamp() });
        } else {
          batch.set(ratingRef, {
            appId: app.id,
            userId: state.user.uid,
            userName: displayName,
            score,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'apps', app.id), {
          ratingSum: nextStats.ratingSum,
          ratingCount: nextStats.ratingCount,
          averageRating: nextStats.averageRating,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        if (msgEl) msgEl.textContent = `Note enregistrée : ${score}/5`;
      } catch (err) {
        if (msgEl) msgEl.textContent = 'Impossible d’enregistrer la note.';
        console.error(err);
      }
    });
  });

  document.getElementById('detail-comment-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) {
      openAuthModal('login');
      return;
    }
    const inputEl = document.getElementById('detail-comment-text');
    const msgEl = document.getElementById('detail-feedback-msg');
    const text = String(inputEl?.value || '').trim();
    if (text.length < 2) {
      if (msgEl) msgEl.textContent = 'Votre commentaire doit contenir au moins 2 caractères.';
      return;
    }
    const commentId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const displayName = (state.user.displayName || state.user.email?.split('@')[0] || 'Utilisateur').slice(0, 80);
    const photoUrl = (state.user.photoURL || '').slice(0, 500);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'apps', app.id, 'comments', commentId), {
        appId: app.id,
        userId: state.user.uid,
        userName: displayName,
        userPhotoUrl: photoUrl,
        text,
        rating: activeScore,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'apps', app.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      if (inputEl) inputEl.value = '';
      if (msgEl) msgEl.textContent = 'Avis publié avec succès.';
    } catch (err) {
      if (msgEl) msgEl.textContent = 'Impossible de publier cet avis.';
      console.error(err);
    }
  });

  mainEl.querySelectorAll('[data-del-comment]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cid = btn.getAttribute('data-del-comment');
      if (!cid || !state.user) return;
      try {
        await deleteDoc(doc(db, 'apps', app.id, 'comments', cid));
      } catch (err) {
        console.error(err);
      }
    });
  });
}

async function uploadApkFileToServer(file, onProgress) {
  const token = await state.user.getIdToken();
  const chunkSize = 8 * 1024 * 1024;
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
  const uploadId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  let finalResult = null;
  for (let idx = 0; idx < totalChunks; idx++) {
    const start = idx * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const form = new FormData();
    form.append('chunk', file.slice(start, end), file.name);
    form.append('uploadId', uploadId);
    form.append('chunkIndex', String(idx));
    form.append('totalChunks', String(totalChunks));
    form.append('originalName', file.name);

    const resp = await fetch('/api/admin/upload-apk-chunk', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (!resp.ok) {
      let msg = 'Échec du téléversement APK sur le serveur.';
      try {
        const json = await resp.json();
        if (json?.error) msg = json.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const json = await resp.json();
    onProgress?.(Math.round(((idx + 1) / totalChunks) * 100));
    if (json.complete) finalResult = json;
  }
  return finalResult;
}

async function saveAdminApp(payload, existingApp) {
  const rawSlug = payload.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const appId = existingApp?.id || `${rawSlug || 'app'}-${Date.now().toString(36)}`;
  const name = payload.name.trim().slice(0, 80);
  const developer = payload.developer.trim().slice(0, 80);
  const rawPkg = payload.packageName.trim().slice(0, 120);
  const packageName = PACKAGE_NAME_REGEX.test(rawPkg) ? rawPkg : generatePackageName(name, developer);
  const version = (payload.version.trim() || '1.0.0').slice(0, 32);
  const minAndroid = (payload.minAndroid.trim() || 'Android 10+').slice(0, 32);
  const apkFileName = sanitizeApkFileName(payload.apkFileName.trim() || `${name}-${version}.apk`).slice(0, 160);
  const fallbackUrl = `/api/apks/${encodeURIComponent(appId)}/download?file=${encodeURIComponent(apkFileName)}`;
  const apkUrl = (payload.apkUrl.trim() || fallbackUrl).slice(0, 500);
  const rawSha = (payload.sha256 || '').trim().toLowerCase();
  const sha256 = SHA256_REGEX.test(rawSha)
    ? rawSha
    : generateDeterministicSha256(`${appId}:${packageName}:${version}:${apkFileName}`);
  const fileSizeMb = Number(Math.min(4096, Math.max(0.01, Number(payload.fileSizeMb) || 12.5)).toFixed(2));
  const screenshots = (payload.screenshots || [])
    .map((u) => u.trim())
    .filter((u) => u.length > 0 && u.length <= 500)
    .slice(0, 8);

  const normalized = {
    name,
    developer,
    packageName,
    category: payload.category,
    tagline: payload.tagline.trim().slice(0, 140),
    description: payload.description.trim().slice(0, 4000),
    version,
    minAndroid,
    apkFileName,
    apkUrl,
    fileSizeMb,
    sha256,
    iconUrl: (payload.iconUrl || '').trim().slice(0, 500),
    screenshots,
    iconTheme: payload.iconTheme || 'cobalt',
    changelog: (payload.changelog || '').trim().slice(0, 2000),
    featured: Boolean(payload.featured),
    published: Boolean(payload.published),
  };

  const appRef = doc(db, 'apps', appId);
  const batch = writeBatch(db);
  if (existingApp && state.firestoreAppIds.has(existingApp.id)) {
    batch.update(appRef, { ...normalized, updatedAt: serverTimestamp() });
  } else {
    batch.set(appRef, {
      ...normalized,
      downloadsCount: Math.max(0, Math.round(existingApp?.downloadsCount ?? 0)),
      ratingSum: existingApp?.ratingSum ?? 0,
      ratingCount: Math.max(0, Math.round(existingApp?.ratingCount ?? 0)),
      averageRating: existingApp?.averageRating ?? 0,
      commentsCount: Math.max(0, Math.round(existingApp?.commentsCount ?? 0)),
      createdBy: state.user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

async function loadAdminFeedback() {
  if (!state.isAdmin) return;
  state.feedbackLoading = true;
  renderAdminPage();
  const items = [];
  await Promise.all(
    state.apps.map(async (app) => {
      try {
        const snap = await getDocs(query(collection(db, 'apps', app.id, 'comments'), orderBy('createdAt', 'desc'), limit(50)));
        for (const d of snap.docs) {
          const data = d.data();
          items.push({
            id: d.id,
            appId: app.id,
            appName: app.name,
            userName: String(data.userName ?? 'Utilisateur'),
            rating: Number(data.rating ?? 5),
            text: String(data.text ?? ''),
            createdAtMs: toMillis(data.createdAt),
          });
        }
      } catch {
        // ignore
      }
    })
  );
  state.feedbackItems = items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  state.feedbackLoading = false;
  renderAdminPage();
}

function renderAdminModals() {
  let root = document.getElementById('admin-modal-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'admin-modal-root';
    document.body.appendChild(root);
  }

  if (state.adminAppModal) {
    const isEdit = state.adminAppModal.mode === 'edit';
    const app = state.adminAppModal.app || {};
    root.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/65 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto" role="dialog" aria-modal="true">
        <div class="w-full max-w-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden my-auto">
          <div class="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <h2 class="text-lg font-bold">${isEdit ? 'Modifier l’application' : 'Publier une nouvelle application'}</h2>
            <button id="admin-modal-close" type="button" class="px-2 py-1 text-sm text-zinc-500 hover:text-zinc-900 cursor-pointer">Fermer</button>
          </div>
          <form id="admin-app-form" class="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
            <div id="admin-form-err" class="hidden rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300"></div>
            <div class="rounded-xl border border-dashed border-[#01875F]/40 bg-[#01875F]/5 p-4 space-y-2">
              <label for="apk-file-picker" class="block text-xs font-bold text-[#01875F] dark:text-emerald-400">Fichier APK Android (.apk)</label>
              <input id="apk-file-picker" type="file" accept=".apk,application/vnd.android.package-archive" class="block w-full text-xs text-zinc-600 dark:text-zinc-300" />
              <p id="apk-upload-status" class="text-[11px] text-zinc-500">Choisissez un fichier .apk ou indiquez un lien direct HTTPS ci-dessous.</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold mb-1">Nom de l’application *</label>
                <input name="name" required maxlength="80" value="${escapeHtml(app.name || '')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Éditeur / Développeur *</label>
                <input name="developer" required maxlength="80" value="${escapeHtml(app.developer || '')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Catégorie *</label>
                <select name="category" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm">
                  ${APP_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${app.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Identifiant paquet (Package ID)</label>
                <input name="packageName" value="${escapeHtml(app.packageName || '')}" placeholder="com.exemple.monappli" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Version *</label>
                <input name="version" required value="${escapeHtml(app.version || '1.0.0')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Android minimum</label>
                <input name="minAndroid" value="${escapeHtml(app.minAndroid || 'Android 10+')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Nom du fichier APK *</label>
                <input name="apkFileName" required value="${escapeHtml(app.apkFileName || '')}" placeholder="mon-appli-v1.0.apk" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Taille (Mo) *</label>
                <input name="fileSizeMb" type="number" step="0.01" min="0.01" max="4096" required value="${escapeHtml(app.fileSizeMb ?? 12.5)}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">URL directe du fichier APK *</label>
              <input name="apkUrl" required value="${escapeHtml(app.apkUrl || '')}" placeholder="https://... ou /api/apks/file/..." class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm font-mono" />
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold mb-1">URL de l’icône (optionnel)</label>
                <input name="iconUrl" value="${escapeHtml(app.iconUrl || '')}" placeholder="https://..." class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Couleur d’icône par défaut</label>
                <select name="iconTheme" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm">
                  ${ICON_THEMES.map((t) => `<option value="${t}" ${app.iconTheme === t ? 'selected' : ''}>${t}</option>`).join('')}
                </select>
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Accroche courte *</label>
              <input name="tagline" required maxlength="140" value="${escapeHtml(app.tagline || '')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Description complète *</label>
              <textarea name="description" required rows="3" maxlength="4000" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm">${escapeHtml(app.description || '')}</textarea>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Captures d’écran (1 URL par ligne, optionnel)</label>
              <textarea name="screenshots" rows="2" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono">${escapeHtml((app.screenshots || []).join('\n'))}</textarea>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Notes de version</label>
              <textarea name="changelog" rows="2" maxlength="2000" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm">${escapeHtml(app.changelog || '')}</textarea>
            </div>
            <div class="flex flex-wrap items-center gap-6">
              <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input type="checkbox" name="published" ${app.published !== false ? 'checked' : ''} class="rounded" />
                Publier immédiatement sur la boutique
              </label>
              <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input type="checkbox" name="featured" ${app.featured ? 'checked' : ''} class="rounded" />
                Mettre à la une
              </label>
            </div>
            <div class="flex justify-end gap-3 pt-2">
              <button id="admin-modal-cancel" type="button" class="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer">Annuler</button>
              <button id="admin-app-submit" type="submit" class="px-5 py-2.5 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold cursor-pointer">${isEdit ? 'Enregistrer' : 'Publier l’application'}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    let uploadedSha = app.sha256 || '';
    const form = document.getElementById('admin-app-form');
    document.getElementById('admin-modal-close')?.addEventListener('click', () => {
      state.adminAppModal = null;
      renderAdminModals();
    });
    document.getElementById('admin-modal-cancel')?.addEventListener('click', () => {
      state.adminAppModal = null;
      renderAdminModals();
    });

    document.getElementById('apk-file-picker')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const statusEl = document.getElementById('apk-upload-status');
      const cleanApk = sanitizeApkFileName(file.name);
      const sizeMb = Number(Math.max(0.01, file.size / (1024 * 1024)).toFixed(2));
      form.apkFileName.value = cleanApk;
      form.fileSizeMb.value = String(sizeMb);
      if (!form.name.value.trim()) {
        form.name.value = cleanApk.replace(/\.apk$/i, '').replace(/[-_]+/g, ' ').slice(0, 60);
      }
      if (!form.packageName.value.trim()) {
        form.packageName.value = generatePackageName(form.name.value, form.developer.value || 'appstorepro');
      }
      if (statusEl) statusEl.textContent = `Téléversement de ${cleanApk} (${sizeMb} Mo)...`;
      try {
        const res = await uploadApkFileToServer(file, (pct) => {
          if (statusEl) statusEl.textContent = `Téléversement : ${pct}%`;
        });
        if (res?.apkUrl) {
          form.apkUrl.value = res.apkUrl;
          form.apkFileName.value = res.apkFileName || cleanApk;
          form.fileSizeMb.value = String(res.fileSizeMb || sizeMb);
          uploadedSha = res.sha256 || '';
          if (statusEl) statusEl.textContent = `APK prêt : ${res.apkFileName}`;
        }
      } catch (err) {
        if (statusEl) {
          statusEl.textContent =
            'Serveur d’hébergement APK absent ici : renseignez un lien HTTPS direct (.apk) dans le champ URL ci-dessous.';
        }
        console.warn('APK upload skipped:', err);
      }
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('admin-form-err');
      errEl.classList.add('hidden');
      try {
        await saveAdminApp(
          {
            name: form.name.value,
            developer: form.developer.value,
            category: form.category.value,
            packageName: form.packageName.value,
            version: form.version.value,
            minAndroid: form.minAndroid.value,
            apkFileName: form.apkFileName.value,
            apkUrl: form.apkUrl.value,
            fileSizeMb: Number(form.fileSizeMb.value),
            sha256: uploadedSha,
            iconUrl: form.iconUrl.value,
            iconTheme: form.iconTheme.value,
            tagline: form.tagline.value,
            description: form.description.value,
            screenshots: String(form.screenshots.value || '').split('\n'),
            changelog: form.changelog.value,
            published: form.published.checked,
            featured: form.featured.checked,
          },
          isEdit ? app : null
        );
        state.adminAppModal = null;
        renderAdminModals();
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : 'Erreur lors de la publication.';
        errEl.classList.remove('hidden');
      }
    });
    return;
  }

  if (state.adminAnnModal) {
    const isEdit = state.adminAnnModal.mode === 'edit';
    const ann = state.adminAnnModal.ann || {};
    root.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/65 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto" role="dialog" aria-modal="true">
        <div class="w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden">
          <div class="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <h2 class="text-lg font-bold">${isEdit ? 'Modifier l’annonce' : 'Nouvelle annonce'}</h2>
            <button id="ann-modal-close" type="button" class="px-2 py-1 text-sm text-zinc-500 cursor-pointer">Fermer</button>
          </div>
          <form id="admin-ann-form" class="p-6 space-y-4">
            <div id="ann-form-err" class="hidden rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 p-3 text-xs text-red-700"></div>
            <div>
              <label class="block text-xs font-semibold mb-1">Titre *</label>
              <input name="title" required maxlength="100" value="${escapeHtml(ann.title || '')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold mb-1">Badge *</label>
                <input name="badge" required maxlength="32" value="${escapeHtml(ann.badge || 'Nouveau')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Bouton CTA</label>
                <input name="ctaLabel" maxlength="40" value="${escapeHtml(ann.ctaLabel || 'Découvrir')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Message *</label>
              <textarea name="message" required rows="3" maxlength="600" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm">${escapeHtml(ann.message || '')}</textarea>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Application liée (optionnel)</label>
              <select name="linkedAppId" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm">
                <option value="">Aucune application liée</option>
                ${state.apps
                  .map(
                    (a) =>
                      `<option value="${escapeHtml(a.id)}" ${ann.linkedAppId === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Image bannière URL (optionnel)</label>
              <input name="imageUrl" maxlength="500" value="${escapeHtml(ann.imageUrl || '')}" class="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-sm" />
            </div>
            <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" name="active" ${ann.active !== false ? 'checked' : ''} />
              Afficher sur la boutique
            </label>
            <div class="flex justify-end gap-3 pt-2">
              <button id="ann-modal-cancel" type="button" class="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer">Annuler</button>
              <button type="submit" class="px-5 py-2 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold cursor-pointer">${isEdit ? 'Enregistrer' : 'Publier l’annonce'}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const closeAnn = () => {
      state.adminAnnModal = null;
      renderAdminModals();
    };
    document.getElementById('ann-modal-close')?.addEventListener('click', closeAnn);
    document.getElementById('ann-modal-cancel')?.addEventListener('click', closeAnn);
    document.getElementById('admin-ann-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const errEl = document.getElementById('ann-form-err');
      errEl.classList.add('hidden');
      const linkedAppId = form.linkedAppId.value;
      const linkedApp = state.apps.find((a) => a.id === linkedAppId);
      const rawSlug = form.title.value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 36);
      const annId = isEdit ? ann.id : `ann-${rawSlug || 'info'}-${Date.now().toString(36)}`;
      const data = {
        title: form.title.value.trim().slice(0, 100),
        message: form.message.value.trim().slice(0, 600),
        badge: (form.badge.value.trim() || 'Annonce').slice(0, 32),
        imageUrl: form.imageUrl.value.trim().slice(0, 500),
        linkedAppId: linkedAppId.slice(0, 128),
        linkedAppName: (linkedApp?.name || '').slice(0, 80),
        ctaLabel: form.ctaLabel.value.trim().slice(0, 40),
        active: form.active.checked,
      };
      try {
        const batch = writeBatch(db);
        const ref = doc(db, 'announcements', annId);
        if (isEdit) {
          batch.update(ref, { ...data, updatedAt: serverTimestamp() });
        } else {
          batch.set(ref, {
            ...data,
            createdBy: state.user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        closeAnn();
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : 'Erreur lors de la publication.';
        errEl.classList.remove('hidden');
      }
    });
    return;
  }

  root.innerHTML = '';
}

function renderAdminPage() {
  if (PAGE_TYPE !== 'admin') return;
  const mainEl = document.getElementById('admin-main');
  if (!mainEl) return;

  if (!state.authReady) {
    mainEl.innerHTML = `<div class="h-48 rounded-2xl bg-zinc-100 dark:bg-zinc-900 animate-pulse max-w-lg mx-auto"></div>`;
    return;
  }

  if (!state.user || !state.isAdmin) {
    mainEl.innerHTML = `
      <section class="max-w-lg mx-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center space-y-5 shadow-xs">
        <div class="w-12 h-12 mx-auto rounded-xl overflow-hidden bg-[#01875F] flex items-center justify-center">
          <img src="assets/logo.jpg" alt="Logo AppStore Pro" class="w-full h-full object-cover scale-[1.82]" />
        </div>
        <div class="space-y-2">
          <h1 class="font-display text-2xl font-bold">Console Administrateur</h1>
          <p class="text-sm text-zinc-600 dark:text-zinc-400">
            ${
              state.user
                ? `Connecté en tant que ${escapeHtml(state.user.email || '')}. L’accès administrateur est réservé au compte Google vérifié (${ADMIN_EMAIL}).`
                : 'Connectez-vous avec votre compte Google administrateur pour publier vos APK, gérer les annonces et modérer les avis.'
            }
          </p>
        </div>
        <div id="admin-signin-err" class="hidden text-xs text-red-600 dark:text-red-400"></div>
        <div class="flex flex-wrap justify-center gap-3">
          <button id="admin-google-signin" type="button" class="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-sm font-semibold transition-colors cursor-pointer">
            <span>Se connecter avec Google</span>
          </button>
          ${
            state.user
              ? `<button id="admin-signout-btn" type="button" class="px-5 py-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-semibold cursor-pointer">Changer de compte</button>`
              : ''
          }
        </div>
      </section>
    `;

    document.getElementById('admin-google-signin')?.addEventListener('click', async () => {
      const errEl = document.getElementById('admin-signin-err');
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (err) {
        const t = translateFirebaseAuthError(err);
        if (errEl && t.message !== 'Connexion annulée avant la fin.') {
          errEl.textContent = t.message;
          errEl.classList.remove('hidden');
        }
      }
    });

    document.getElementById('admin-signout-btn')?.addEventListener('click', async () => {
      await signOut(auth);
    });
    return;
  }

  const q = state.adminQuery.trim().toLowerCase();
  const apps = q
    ? state.apps.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.packageName.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q)
      )
    : state.apps;

  mainEl.innerHTML = `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 class="font-display text-2xl sm:text-3xl font-bold tracking-tight">Console Administrateur</h1>
        <p class="text-xs text-zinc-500 dark:text-zinc-400">Connecté : ${escapeHtml(state.user.email)}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <button id="admin-new-app" type="button" class="px-4 py-2.5 rounded-xl bg-[#01875F] hover:bg-[#016d4c] text-white text-xs font-semibold cursor-pointer">+ Publier une application</button>
        <button id="admin-new-ann" type="button" class="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold cursor-pointer">+ Nouvelle annonce</button>
      </div>
    </div>

    <div class="flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-2 overflow-x-auto">
      <button type="button" data-admin-tab="catalog" class="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${state.adminTab === 'catalog' ? 'bg-[#01875F] text-white' : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'}">Catalogue (${state.apps.length})</button>
      <button type="button" data-admin-tab="announcements" class="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${state.adminTab === 'announcements' ? 'bg-[#01875F] text-white' : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'}">Annonces (${state.announcements.length})</button>
      <button type="button" data-admin-tab="feedback" class="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${state.adminTab === 'feedback' ? 'bg-[#01875F] text-white' : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'}">Avis &amp; Notes</button>
    </div>

    ${
      state.adminTab === 'catalog'
        ? `<div class="space-y-4">
            <input id="admin-search" type="search" value="${escapeHtml(state.adminQuery)}" placeholder="Filtrer par nom, paquet ou catégorie..." class="w-full max-w-md px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm" />
            ${
              apps.length === 0
                ? `<div class="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">Aucune application dans le catalogue.</div>`
                : `<div class="space-y-3">
                    ${apps
                      .map(
                        (app) => `
                        <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div class="flex items-center gap-3.5 min-w-0">
                            ${renderAppIconHtml(app, 'w-12 h-12 rounded-xl text-lg')}
                            <div class="min-w-0">
                              <div class="flex items-center gap-2">
                                <p class="font-bold text-sm truncate">${escapeHtml(app.name)}</p>
                                <span class="px-2 py-0.5 rounded text-[10px] font-semibold ${app.published ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'}">${app.published ? 'Publiée' : 'Masquée'}</span>
                              </div>
                              <p class="text-xs text-zinc-500 font-mono truncate">${escapeHtml(app.packageName)} · v${escapeHtml(app.version)} · ${formatFileSize(app.fileSizeMb)}</p>
                            </div>
                          </div>
                          <div class="flex flex-wrap items-center gap-2 shrink-0">
                            <button type="button" data-edit-app="${escapeHtml(app.id)}" class="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer">Modifier</button>
                            <button type="button" data-toggle-app="${escapeHtml(app.id)}" class="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer">${app.published ? 'Masquer' : 'Publier'}</button>
                            <button type="button" data-del-app="${escapeHtml(app.id)}" class="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer">Supprimer</button>
                          </div>
                        </div>`
                      )
                      .join('')}
                  </div>`
            }
          </div>`
        : state.adminTab === 'announcements'
        ? `<div class="space-y-3">
            ${
              state.announcements.length === 0
                ? `<div class="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">Aucune annonce publiée.</div>`
                : state.announcements
                    .map(
                      (ann) => `
                      <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div class="space-y-1 min-w-0">
                          <div class="flex items-center gap-2">
                            <span class="px-2 py-0.5 rounded bg-[#01875F]/15 text-[#01875F] dark:text-emerald-300 text-[11px] font-semibold">${escapeHtml(ann.badge)}</span>
                            <span class="text-xs font-semibold ${ann.active ? 'text-emerald-600' : 'text-zinc-400'}">${ann.active ? 'Active' : 'Inactive'}</span>
                          </div>
                          <p class="font-bold text-sm">${escapeHtml(ann.title)}</p>
                          <p class="text-xs text-zinc-500 line-clamp-2">${escapeHtml(ann.message)}</p>
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                          <button type="button" data-edit-ann="${escapeHtml(ann.id)}" class="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer">Modifier</button>
                          <button type="button" data-toggle-ann="${escapeHtml(ann.id)}" class="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer">${ann.active ? 'Désactiver' : 'Activer'}</button>
                          <button type="button" data-del-ann="${escapeHtml(ann.id)}" class="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-xs font-semibold text-red-600 cursor-pointer">Supprimer</button>
                        </div>
                      </div>`
                    )
                    .join('')
            }
          </div>`
        : `<div class="space-y-3">
            ${
              state.feedbackLoading
                ? `<p class="text-sm text-zinc-500">Chargement des avis...</p>`
                : state.feedbackItems.length === 0
                ? `<div class="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">Aucun avis utilisateur trouvé.</div>`
                : state.feedbackItems
                    .map(
                      (item) => `
                      <div class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex items-start justify-between gap-4">
                        <div class="space-y-1 min-w-0">
                          <p class="text-xs font-bold">${escapeHtml(item.userName)} · <span class="text-[#01875F]">${escapeHtml(item.appName)}</span> · ${item.rating}/5 ★</p>
                          <p class="text-sm text-zinc-600 dark:text-zinc-300">${escapeHtml(item.text)}</p>
                        </div>
                        <button type="button" data-del-fb-app="${escapeHtml(item.appId)}" data-del-fb-id="${escapeHtml(item.id)}" class="text-xs font-semibold text-red-600 hover:underline shrink-0 cursor-pointer">Supprimer</button>
                      </div>`
                    )
                    .join('')
            }
          </div>`
    }
  `;

  document.getElementById('admin-new-app')?.addEventListener('click', () => {
    state.adminAppModal = { mode: 'create' };
    renderAdminModals();
  });
  document.getElementById('admin-new-ann')?.addEventListener('click', () => {
    state.adminAnnModal = { mode: 'create' };
    renderAdminModals();
  });
  mainEl.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adminTab = btn.getAttribute('data-admin-tab');
      if (state.adminTab === 'feedback') {
        void loadAdminFeedback();
      } else {
        renderAdminPage();
      }
    });
  });

  document.getElementById('admin-search')?.addEventListener('input', (e) => {
    state.adminQuery = e.target.value;
    renderAdminPage();
  });

  mainEl.querySelectorAll('[data-edit-app]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const app = state.apps.find((a) => a.id === btn.getAttribute('data-edit-app'));
      if (app) {
        state.adminAppModal = { mode: 'edit', app };
        renderAdminModals();
      }
    });
  });

  mainEl.querySelectorAll('[data-toggle-app]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const app = state.apps.find((a) => a.id === btn.getAttribute('data-toggle-app'));
      if (!app) return;
      const batch = writeBatch(db);
      batch.update(doc(db, 'apps', app.id), { published: !app.published, updatedAt: serverTimestamp() });
      await batch.commit();
    });
  });

  mainEl.querySelectorAll('[data-del-app]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-app');
      if (id) await deleteDoc(doc(db, 'apps', id));
    });
  });

  mainEl.querySelectorAll('[data-edit-ann]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ann = state.announcements.find((a) => a.id === btn.getAttribute('data-edit-ann'));
      if (ann) {
        state.adminAnnModal = { mode: 'edit', ann };
        renderAdminModals();
      }
    });
  });

  mainEl.querySelectorAll('[data-toggle-ann]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ann = state.announcements.find((a) => a.id === btn.getAttribute('data-toggle-ann'));
      if (!ann) return;
      const batch = writeBatch(db);
      batch.update(doc(db, 'announcements', ann.id), { active: !ann.active, updatedAt: serverTimestamp() });
      await batch.commit();
    });
  });

  mainEl.querySelectorAll('[data-del-ann]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-ann');
      if (id) await deleteDoc(doc(db, 'announcements', id));
    });
  });

  mainEl.querySelectorAll('[data-del-fb-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const appId = btn.getAttribute('data-del-fb-app');
      const cid = btn.getAttribute('data-del-fb-id');
      if (appId && cid) {
        await deleteDoc(doc(db, 'apps', appId, 'comments', cid));
        await loadAdminFeedback();
      }
    });
  });
}

function renderActivePage() {
  renderHeader();
  renderStorePage();
  renderRankingsPage();
  renderDetailPage();
  renderAdminPage();
}

function startFirestoreListeners() {
  if (state.unsubApps) state.unsubApps();
  if (state.unsubAnnouncements) state.unsubAnnouncements();

  const appsQuery = state.isAdmin
    ? query(collection(db, 'apps'), limit(80))
    : query(collection(db, 'apps'), where('published', '==', true), limit(80));

  state.unsubApps = onSnapshot(
    appsQuery,
    (snapshot) => {
      const ids = new Set();
      const items = [];
      for (const d of snapshot.docs) {
        ids.add(d.id);
        items.push(mapDocToApp(d.id, d.data()));
      }
      state.firestoreAppIds = ids;
      state.rawApps = items;
      state.loading = false;
      mergeAppsWithServerDownloads();
      renderActivePage();
    },
    (err) => {
      console.warn('Firestore apps listener error:', err);
      state.loading = false;
      renderActivePage();
    }
  );

  const annQuery = state.isAdmin
    ? query(collection(db, 'announcements'), limit(40))
    : query(collection(db, 'announcements'), where('active', '==', true), limit(20));

  state.unsubAnnouncements = onSnapshot(
    annQuery,
    (snapshot) => {
      state.announcements = snapshot.docs
        .map((d) => mapDocToAnnouncement(d.id, d.data()))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      renderActivePage();
    },
    (err) => {
      console.warn('Firestore announcements listener skipped:', err);
    }
  );
}

function initServerEvents() {
  if (typeof fetch === 'undefined') return;
  fetch('/api/apks/stats')
    .then((r) => (r.ok ? r.json() : null))
    .then((json) => {
      if (json?.downloads) {
        state.serverDownloads = json.downloads;
        mergeAppsWithServerDownloads();
        renderActivePage();
      }
    })
    .catch(() => null);
}

function boot() {
  applyTheme(getTheme());
  const params = new URLSearchParams(window.location.search);
  const vue = params.get('vue');
  if (PAGE_TYPE === 'store') {
    if (vue === 'jeux') {
      state.activeView = 'games';
      state.selectedCategory = 'Jeux';
    } else if (vue === 'applications') {
      state.activeView = 'apps';
      state.selectedCategory = 'Toutes';
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.authModalOpen) closeAuthModal();
      if (state.lightboxUrl) {
        state.lightboxUrl = null;
        renderDetailPage();
      }
    }
  });

  renderActivePage();
  void testConnection();
  initServerEvents();

  onAuthStateChanged(auth, async (nextUser) => {
    state.user = nextUser;
    if (nextUser && nextUser.emailVerified) {
      if (nextUser.email === ADMIN_EMAIL) {
        state.isAdmin = true;
      } else {
        try {
          const snap = await getDoc(doc(db, 'admins', nextUser.uid));
          state.isAdmin = snap.exists();
        } catch {
          state.isAdmin = false;
        }
      }
    } else {
      state.isAdmin = false;
    }
    state.authReady = true;
    startFirestoreListeners();
    if (PAGE_TYPE === 'detail' && state.detailAppId) {
      subscribeDetailForApp(state.detailAppId);
    }
    renderActivePage();
  });
}

boot();
