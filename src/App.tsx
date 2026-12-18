import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Layers,
  LogOut,
  Palette,
  RotateCw,
  User as UserIcon,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { AdminPortal } from './components/AdminPortal';
import { AuthScreen } from './components/AuthScreen';
import { CandlestickChart } from './components/CandlestickChart';
import { InvestmentPlansPanel } from './components/InvestmentPlansPanel';
import { ProfilePanel } from './components/ProfilePanel';
import { TreasuryPanel } from './components/TreasuryPanel';
import { useAnimatedWallet } from './hooks/useAnimatedWallet';
import { api, formatCurrency, setUserSessionMemory } from './lib/api';
import { DEFAULT_CMS_CONTENT } from './lib/cmsDefaults';
import {
  applyDocumentTheme,
  getSavedUserTheme,
  isValidTheme,
  saveUserTheme,
  THEME_OPTIONS,
} from './lib/theme';
import type { PublicSettings, ThemeMode, ToastMessage, TransactionRecord, User, UserInvestment } from './types';

type UserSection = 'markets' | 'treasury' | 'plans' | 'profile';

const DEFAULT_SETTINGS: PublicSettings = {
  site_name: 'Aurelian Markets',
  logo_url: '/src/assets/images/brand_emblem_1797569927050.jpg',
  chart_data_source: 'binance_public',
  default_symbol: 'BTCUSDT',
  default_theme: 'vip_dark',
  ekyc_charge_amount: 499,
  withdrawal_charge_amount: 250,
  support_email: 'support@aurelianmarkets.example',
  support_phone: '+91 22 6128 0194',
  support_telegram: 'aurelian_support',
  support_whatsapp: '+912261280194',
  support_hours: '24×7 VIP Desk (IST)',
  banners: [],
  cms: DEFAULT_CMS_CONTENT,
};

function parseInitialClientNav(): { section: UserSection; treasuryTab: 'deposit' | 'withdrawal' } {
  const params = new URLSearchParams(window.location.search);
  const rawSec = params.get('tab');
  const section: UserSection =
    rawSec === 'treasury' || rawSec === 'plans' || rawSec === 'profile' ? rawSec : 'markets';
  const rawMode = params.get('mode');
  const treasuryTab: 'deposit' | 'withdrawal' = rawMode === 'withdrawal' ? 'withdrawal' : 'deposit';
  return { section, treasuryTab };
}

function isAdminLocation(): boolean {
  const p = window.location.pathname.toLowerCase();
  const q = new URLSearchParams(window.location.search);
  const h = window.location.hash.toLowerCase();
  return (
    p === '/admin' ||
    p.startsWith('/admin/') ||
    p === '/admin.html' ||
    q.get('page') === 'admin' ||
    q.has('admin') ||
    h.startsWith('#/admin')
  );
}

export default function App() {
  const [route, setRoute] = useState<'client' | 'admin'>(() => (isAdminLocation() ? 'admin' : 'client'));
  const [settings, setSettings] = useState<PublicSettings>(DEFAULT_SETTINGS);
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedUserTheme() || 'vip_dark');
  const [user, setUser] = useState<User | null>(null);
  const [bootLoading, setBootLoading] = useState(true);

  const [section, setSection] = useState<UserSection>(() => parseInitialClientNav().section);
  const [treasuryTab, setTreasuryTab] = useState<'deposit' | 'withdrawal'>(
    () => parseInitialClientNav().treasuryTab,
  );
  const [summary, setSummary] = useState({
    available_balance: 0,
    active_invested: 0,
    pending_deposits: 0,
    pending_withdrawals: 0,
  });
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [investments, setInvestments] = useState<UserInvestment[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [logoError, setLogoError] = useState(false);

  const wallet = useAnimatedWallet(summary.available_balance, Boolean(user && route === 'client'));

  useEffect(() => {
    applyDocumentTheme(theme);
  }, [theme]);

  const handleChangeTheme = useCallback((nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    saveUserTheme(nextTheme);
    applyDocumentTheme(nextTheme);
  }, []);

  const cycleTheme = useCallback(() => {
    const idx = THEME_OPTIONS.findIndex((t) => t.id === theme);
    const next = THEME_OPTIONS[(idx + 1) % THEME_OPTIONS.length].id;
    handleChangeTheme(next);
  }, [theme, handleChangeTheme]);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const s = await api.get<PublicSettings>('/api/dashboard/public-settings', 'public');
      setSettings({
        ...DEFAULT_SETTINGS,
        ...s,
        cms: { ...DEFAULT_CMS_CONTENT, ...(s.cms || {}) },
      });
      if (s.site_name) {
        document.title = `${s.site_name} — VIP Investment & Trading`;
      }
      if (!getSavedUserTheme() && isValidTheme(s.default_theme)) {
        setTheme(s.default_theme);
        applyDocumentTheme(s.default_theme);
      }
    } catch {
      // keep defaults
    }
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const res = await api.get<{
        user: User;
        summary: typeof summary;
        transactions: TransactionRecord[];
        investments: UserInvestment[];
      }>('/api/dashboard/overview');
      setUser(res.user);
      setSummary(res.summary);
      setTransactions(res.transactions);
      setInvestments(res.investments);
    } catch {
      // session invalid
    }
  }, []);

  useEffect(() => {
    if (!window.history.state || !window.history.state.route) {
      const initRoute = isAdminLocation() ? 'admin' : 'client';
      const initNav = parseInitialClientNav();
      window.history.replaceState(
        { route: initRoute, section: initNav.section, treasuryTab: initNav.treasuryTab },
        '',
        window.location.href,
      );
    }

    const onPop = (ev: PopStateEvent) => {
      const isAdmin = isAdminLocation();
      setRoute(isAdmin ? 'admin' : 'client');
      if (!isAdmin) {
        const st = ev.state as { section?: UserSection; treasuryTab?: 'deposit' | 'withdrawal' } | null;
        if (st?.section) {
          setSection(st.section);
          if (st.treasuryTab) setTreasuryTab(st.treasuryTab);
        } else {
          const parsed = parseInitialClientNav();
          setSection(parsed.section);
          setTreasuryTab(parsed.treasuryTab);
        }
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    (async () => {
      await loadSettings();
      try {
        const me = await api.get<{ csrfToken: string; user: User }>('/api/auth/me');
        setUserSessionMemory(null, me.csrfToken);
        setUser(me.user);
        await loadOverview();
      } catch {
        setUser(null);
      } finally {
        setBootLoading(false);
      }
    })();
  }, [loadOverview, loadSettings]);

  // Periodically sync wallet & matured 30-minute allocations while authenticated
  useEffect(() => {
    if (!user || route !== 'client') return;
    const timer = window.setInterval(() => {
      loadOverview();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [user, route, loadOverview]);

  const navigateTo = (target: 'client' | 'admin') => {
    const nextPath = target === 'admin' ? '/admin/' : '/';
    window.history.pushState(
      { route: target, section: 'markets', treasuryTab: 'deposit' },
      '',
      nextPath,
    );
    setRoute(target);
    if (target === 'client') {
      setSection('markets');
      setTreasuryTab('deposit');
    }
  };

  const navigateClient = useCallback(
    (nextSection: UserSection, nextTab?: 'deposit' | 'withdrawal') => {
      const targetTab = nextTab ?? treasuryTab;
      if (nextSection === section && (nextSection !== 'treasury' || targetTab === treasuryTab)) {
        return;
      }
      const nextUrl =
        nextSection === 'markets'
          ? '/'
          : nextSection === 'treasury'
            ? `/?tab=treasury&mode=${targetTab}`
            : `/?tab=${nextSection}`;
      window.history.pushState(
        { route: 'client', section: nextSection, treasuryTab: targetTab },
        '',
        nextUrl,
      );
      setSection(nextSection);
      if (nextTab) setTreasuryTab(nextTab);
    },
    [section, treasuryTab],
  );

  const handleAuthenticated = async (authedUser: User) => {
    setUser(authedUser);
    await loadOverview();
  };

  const handleLogout = async () => {
    await api.post('/api/auth/logout', {}).catch(() => {});
    setUserSessionMemory(null, null);
    setUser(null);
    setSection('markets');
    window.history.replaceState({ route: 'client', section: 'markets', treasuryTab: 'deposit' }, '', '/');
    notify('info', 'Signed out securely.');
  };

  const openTreasury = (tab: 'deposit' | 'withdrawal') => {
    navigateClient('treasury', tab);
  };

  const refreshWalletWithSound = async () => {
    await loadOverview();
    wallet.replayBalanceWithSound();
  };

  const navItems: Array<{ id: UserSection; label: string; icon: typeof BarChart3 }> = [
    { id: 'markets', label: settings.cms.nav_markets, icon: BarChart3 },
    { id: 'treasury', label: settings.cms.nav_treasury, icon: Wallet },
    { id: 'plans', label: settings.cms.nav_plans, icon: Layers },
    { id: 'profile', label: settings.cms.nav_profile, icon: UserIcon },
  ];

  const currentThemeShort = THEME_OPTIONS.find((t) => t.id === theme)?.shortLabel || 'Theme';

  return (
    <>
      {/* Global Toast Notifications */}
      <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs shadow-lg ${
              t.type === 'success'
                ? 'bg-emerald-50 dark:bg-[#0D1F1A] border-emerald-500/50 text-emerald-900 dark:text-emerald-100'
                : t.type === 'error'
                  ? 'bg-red-50 dark:bg-[#1F0E14] border-red-500/50 text-red-900 dark:text-red-100'
                  : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)]'
            }`}
          >
            <span>{t.text}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {route === 'admin' ? (
        <AdminPortal
          settings={settings}
          theme={theme}
          onChangeTheme={handleChangeTheme}
          onBackToClient={() => navigateTo('client')}
          onSettingsUpdated={loadSettings}
          notify={notify}
        />
      ) : bootLoading ? (
        <div className="min-h-screen bg-[var(--bg-page)] flex items-center justify-center text-sm text-[var(--text-secondary)]">
          Loading {settings.site_name}…
        </div>
      ) : !user ? (
        <AuthScreen
          settings={settings}
          theme={theme}
          onChangeTheme={handleChangeTheme}
          onAuthenticated={handleAuthenticated}
          onNavigateAdmin={() => navigateTo('admin')}
          notify={notify}
        />
      ) : (
        <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col lg:flex-row pb-16 lg:pb-0">
          {/* Desktop Sidebar Navigation */}
          <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-5 justify-between shrink-0 sticky top-0 h-screen">
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                {settings.logo_url && !logoError ? (
                  <img
                    src={settings.logo_url}
                    alt={settings.site_name}
                    referrerPolicy="no-referrer"
                    onError={() => setLogoError(true)}
                    className="h-9 w-9 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
                  />
                ) : (
                  <div className="h-9 w-9 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    {settings.site_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <span className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
                  {settings.site_name}
                </span>
              </div>

              <div className="rounded-lg border border-amber-500/30 bg-gradient-to-r from-amber-500/10 to-emerald-500/10 px-3 py-2">
                <span className="block text-[11px] font-medium text-[var(--accent-gold)]">
                  {settings.cms.vip_badge_text}
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)] truncate">
                  {settings.cms.brand_tagline}
                </span>
              </div>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateClient(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-2 flex items-center justify-between gap-1.5">
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChangeTheme(opt.id)}
                    className={`flex-1 py-1 rounded text-[11px] font-medium cursor-pointer ${
                      theme === opt.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>

              <div className="px-1 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="block text-xs text-[var(--text-secondary)] truncate">{user.full_name}</span>
                  <span className="block font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatCurrency(wallet.displayBalance)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={wallet.toggleMute}
                  className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer shrink-0"
                  title={wallet.muted ? 'Unmute Coin Sound' : 'Mute Coin Sound'}
                >
                  {wallet.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                {settings.cms.logout_btn_label}
              </button>
            </div>
          </aside>

          {/* Main Client Workspace */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Top Bar Contract (Clean, uncluttered) */}
            <header className="flex items-center justify-between gap-2 sm:gap-4 px-3.5 sm:px-4 lg:px-8 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] sticky top-0 z-30">
              <div className="flex items-center gap-2 min-w-0">
                {section !== 'markets' && (
                  <button
                    type="button"
                    onClick={() => window.history.back()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] text-xs font-medium text-[var(--text-primary)] hover:border-emerald-500/50 shrink-0 cursor-pointer"
                    title="Go back one step"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back</span>
                  </button>
                )}
                <span className="lg:hidden font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
                  {settings.site_name}
                </span>
                <span className="hidden lg:inline font-display text-base font-semibold text-[var(--text-primary)]">
                  {navItems.find((n) => n.id === section)?.label}
                </span>
              </div>

              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <button
                  type="button"
                  onClick={cycleTheme}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[38px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[11px] font-medium text-[var(--text-primary)] hover:border-emerald-500/50 cursor-pointer"
                  title="Switch Theme (White / Dark / Emerald)"
                >
                  <Palette className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">{currentThemeShort}</span>
                </button>

                <div className="flex items-center gap-1.5 text-right">
                  <div>
                    <span className="block text-[10px] sm:text-[11px] text-[var(--accent-gold)] leading-tight">
                      {settings.cms.wallet_label}
                    </span>
                    <span className="block font-mono text-xs sm:text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatCurrency(wallet.displayBalance)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={refreshWalletWithSound}
                    className="p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                    title="Refresh Wallet & Play Coin Counter"
                  >
                    <RotateCw className={`h-3.5 w-3.5 ${wallet.isCounting ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => openTreasury('deposit')}
                  className="px-3 sm:px-4 py-2 min-h-[38px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {settings.cms.header_deposit_btn}
                </button>
              </div>
            </header>

            <main className="flex-1 p-3.5 sm:p-5 lg:p-8 max-w-[1360px] w-full mx-auto space-y-5 sm:space-y-6">
              {/* Configurable Admin Banners */}
              {settings.banners?.filter((b) => b.active).map((b) => (
                <div
                  key={b.id}
                  className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                    b.tone === 'amber'
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-100'
                      : b.tone === 'emerald'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card-alt)] text-[var(--text-primary)]'
                  }`}
                >
                  <div>
                    <strong className="font-semibold">{b.title}:</strong>{' '}
                    <span className="text-[var(--text-secondary)]">{b.message}</span>
                  </div>
                </div>
              ))}

              {section === 'markets' && (
                <div className="space-y-5 sm:space-y-6">
                  {/* Compact Phone-Friendly Live Trading Chart */}
                  <CandlestickChart defaultSymbol={settings.default_symbol} theme={theme} />

                  {/* Two Large Prominent INR Deposit & Withdrawal Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                    <button
                      type="button"
                      onClick={() => openTreasury('deposit')}
                      className="flex items-center justify-between p-4 sm:p-5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white transition-colors cursor-pointer"
                    >
                      <div className="text-left">
                        <span className="block font-display text-base sm:text-lg font-semibold">
                          {settings.cms.deposit_cta_title}
                        </span>
                        <span className="mt-0.5 block text-xs text-emerald-100">
                          {settings.cms.deposit_cta_subtitle}
                        </span>
                      </div>
                      <ArrowDownLeft className="h-5 w-5 sm:h-6 sm:w-6 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => openTreasury('withdrawal')}
                      className="flex items-center justify-between p-4 sm:p-5 rounded-xl border border-amber-500/40 bg-[var(--bg-card)] dark:bg-gradient-to-r dark:from-[#0E172A] dark:to-[#0B1221] hover:border-amber-500 text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <div className="text-left">
                        <span className="block font-display text-base sm:text-lg font-semibold">
                          {settings.cms.withdraw_cta_title}
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                          {settings.cms.withdraw_cta_subtitle}
                        </span>
                      </div>
                      <ArrowUpRight className="h-5 w-5 sm:h-6 sm:w-6 text-[var(--accent-gold)] shrink-0" />
                    </button>
                  </div>

                  {/* VIP Portfolio Metrics Strip */}
                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    <div className="rounded-xl border border-amber-500/35 bg-[var(--bg-card)] dark:bg-gradient-to-b dark:from-[#0E172A] dark:to-[#0B1221] p-3.5 sm:p-4">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] sm:text-xs text-[var(--accent-gold)]">
                          {settings.cms.stat_wallet_label}
                        </span>
                        <button
                          type="button"
                          onClick={wallet.toggleMute}
                          className="text-[var(--text-secondary)] hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                          title={wallet.muted ? 'Unmute Coin Sound' : 'Mute Coin Sound'}
                        >
                          {wallet.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <span className="mt-1 block font-mono text-lg sm:text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatCurrency(wallet.displayBalance)}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-alt)] p-3.5 sm:p-4">
                      <span className="text-[11px] sm:text-xs text-[var(--text-secondary)]">
                        {settings.cms.stat_invested_label}
                      </span>
                      <span className="mt-1 block font-mono text-lg sm:text-xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(summary.active_invested)}
                      </span>
                    </div>
                  </div>

                  {/* Preview of Investment Plans right below */}
                  <InvestmentPlansPanel
                    cms={settings.cms}
                    availableBalance={summary.available_balance}
                    onRefreshDashboard={loadOverview}
                    notify={notify}
                  />
                </div>
              )}

              {section === 'treasury' && (
                <TreasuryPanel
                  user={user}
                  settings={settings}
                  cms={settings.cms}
                  initialTab={treasuryTab}
                  onTabChange={(t) => navigateClient('treasury', t)}
                  availableBalance={summary.available_balance}
                  onRefreshDashboard={loadOverview}
                  notify={notify}
                />
              )}

              {section === 'plans' && (
                <InvestmentPlansPanel
                  cms={settings.cms}
                  availableBalance={summary.available_balance}
                  onRefreshDashboard={loadOverview}
                  notify={notify}
                />
              )}

              {section === 'profile' && (
                <ProfilePanel
                  user={user}
                  settings={settings}
                  theme={theme}
                  onChangeTheme={handleChangeTheme}
                  transactions={transactions}
                  investments={investments}
                  onRefreshDashboard={loadOverview}
                  onLogout={handleLogout}
                  notify={notify}
                />
              )}
            </main>
          </div>

          {/* Mobile Bottom Navigation (<= 15% height, >= 44px touch targets) */}
          <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--bg-sidebar)]/95 backdrop-blur border-t border-[var(--border-subtle)] grid grid-cols-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateClient(item.id)}
                  className={`flex flex-col items-center justify-center py-2.5 min-h-[52px] text-[11px] font-medium cursor-pointer ${
                    active ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon className="h-4 w-4 mb-1" />
                  <span className="truncate max-w-[78px]">{item.label.split(' ')[0]}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </>
  );
}
