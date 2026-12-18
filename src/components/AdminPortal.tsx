import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  CreditCard,
  Download,
  FileCheck,
  FileEdit,
  Layers,
  Lock,
  LogOut,
  Menu,
  Palette,
  Plus,
  QrCode,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  ShieldBan,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api, formatCurrency, setAdminSessionMemory } from '../lib/api';
import { CMS_FIELD_GROUPS, DEFAULT_CMS_CONTENT } from '../lib/cmsDefaults';
import { isValidTheme, THEME_OPTIONS } from '../lib/theme';
import type {
  AdminOverviewData,
  AdminUser,
  Banner,
  InvestmentPlan,
  PaymentMethod,
  PublicSettings,
  SiteCmsContent,
  ThemeMode,
} from '../types';

interface Props {
  settings: PublicSettings;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  onBackToClient: () => void;
  onSettingsUpdated: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type AdminTab =
  | 'overview'
  | 'requests'
  | 'plans'
  | 'users'
  | 'payments'
  | 'transactions'
  | 'settings'
  | 'cms'
  | 'logs';

export function AdminPortal({
  settings,
  theme,
  onChangeTheme,
  onBackToClient,
  onSettingsUpdated,
  notify,
}: Props) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  // Auth forms
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Workspace data
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const t = new URLSearchParams(window.location.search).get('tab') as AdminTab | null;
    const valid: AdminTab[] = ['overview', 'requests', 'plans', 'users', 'payments', 'transactions', 'settings', 'cms', 'logs'];
    return t && valid.includes(t) ? t : 'overview';
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  // Search / filters
  const [userSearch, setUserSearch] = useState('');
  const [txFilter, setTxFilter] = useState('all');

  // Plan modal
  const [editingPlan, setEditingPlan] = useState<Partial<InvestmentPlan> | null>(null);
  // Payment method modal
  const [editingMethod, setEditingMethod] = useState<Partial<PaymentMethod> | null>(null);
  // Block user modal
  const [blockingUser, setBlockingUser] = useState<{ id: number; name: string; nextStatus: 'blocked' | 'active' } | null>(
    null,
  );
  const [blockReason, setBlockReason] = useState('');
  // Custom rejection error modal
  const [rejectTarget, setRejectTarget] = useState<{
    type: 'withdrawal' | 'deposit' | 'fee' | 'kyc';
    id: number;
    label: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Settings form state
  const [siteName, setSiteName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [chartSource, setChartSource] = useState('binance_public');
  const [defaultSymbol, setDefaultSymbol] = useState('BTCUSDT');
  const [defaultTheme, setDefaultTheme] = useState<ThemeMode>('vip_dark');
  const [ekycChargeAmount, setEkycChargeAmount] = useState('499');
  const [withdrawalChargeAmount, setWithdrawalChargeAmount] = useState('250');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [supportTelegram, setSupportTelegram] = useState('');
  const [supportWhatsapp, setSupportWhatsapp] = useState('');
  const [supportHours, setSupportHours] = useState('');
  const [banners, setBanners] = useState<Banner[]>([]);
  const [newBannerTitle, setNewBannerTitle] = useState('');
  const [newBannerMsg, setNewBannerMsg] = useState('');
  const [newBannerTone, setNewBannerTone] = useState<'emerald' | 'amber' | 'slate'>('emerald');
  const [cmsDraft, setCmsDraft] = useState<SiteCmsContent>(DEFAULT_CMS_CONTENT);
  const [cmsSearch, setCmsSearch] = useState('');
  const [savingCms, setSavingCms] = useState(false);

  const checkAdminSession = async () => {
    setCheckingAuth(true);
    try {
      const me = await api.get<{ csrfToken: string; admin: AdminUser }>('/api/admin/me', 'admin');
      setAdminSessionMemory(null, me.csrfToken);
      setAdmin(me.admin);
    } catch {
      setAdmin(null);
      try {
        const boot = await api.get<{ needs_setup: boolean }>('/api/admin/bootstrap-status', 'public');
        setNeedsSetup(boot.needs_setup);
      } catch (err) {
        setNeedsSetup(false);
        setAuthError(err instanceof Error ? err.message : 'Unable to reach admin backend API.');
      }
    } finally {
      setCheckingAuth(false);
    }
  };

  const loadOverview = async () => {
    setLoadingData(true);
    try {
      const res = await api.get<AdminOverviewData>('/api/admin/overview', 'admin');
      setData(res);
      setSiteName(res.settings.site_name || 'Aurelian Markets');
      setLogoUrl(res.settings.logo_url || '');
      setChartSource(res.settings.chart_data_source || 'binance_public');
      setDefaultSymbol(res.settings.default_symbol || 'BTCUSDT');
      setDefaultTheme(isValidTheme(res.settings.default_theme) ? res.settings.default_theme : 'vip_dark');
      setEkycChargeAmount(res.settings.ekyc_charge_amount ?? '499');
      setWithdrawalChargeAmount(res.settings.withdrawal_charge_amount ?? '250');
      setSupportEmail(res.settings.support_email || '');
      setSupportPhone(res.settings.support_phone || '');
      setSupportTelegram(res.settings.support_telegram || 'aurelian_support');
      setSupportWhatsapp(res.settings.support_whatsapp || '+912261280194');
      setSupportHours(res.settings.support_hours || '');
      try {
        setBanners(JSON.parse(res.settings.banners_json || '[]'));
      } catch {
        setBanners([]);
      }
      try {
        const parsedCms = JSON.parse(res.settings.cms_json || '{}');
        setCmsDraft({ ...DEFAULT_CMS_CONTENT, ...(parsedCms && typeof parsedCms === 'object' ? parsedCms : {}) });
      } catch {
        setCmsDraft(DEFAULT_CMS_CONTENT);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    checkAdminSession();
  }, []);

  useEffect(() => {
    if (admin) {
      loadOverview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin]);

  useEffect(() => {
    const onPop = () => {
      const p = window.location.pathname.toLowerCase();
      const q = new URLSearchParams(window.location.search);
      const h = window.location.hash.toLowerCase();
      const isAdmin =
        p === '/admin' || p.startsWith('/admin/') || p === '/admin.html' || q.get('page') === 'admin' || q.has('admin') || h.startsWith('#/admin');
      if (!isAdmin) return;
      const valid: AdminTab[] = ['overview', 'requests', 'plans', 'users', 'payments', 'transactions', 'settings', 'cms', 'logs'];
      const st = window.history.state;
      const qTab = new URLSearchParams(window.location.search).get('tab') as AdminTab | null;
      const nextTab = st?.adminTab && valid.includes(st.adminTab) ? st.adminTab : qTab && valid.includes(qTab) ? qTab : 'overview';
      setActiveTab(nextTab);
      if (!st?.adminMenu) setMenuOpen(false);
      if (!st?.adminModal) {
        setRejectTarget(null);
        setEditingPlan(null);
        setEditingMethod(null);
        setBlockingUser(null);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.post<{ token: string; csrfToken: string; admin: AdminUser }>(
        '/api/admin/bootstrap',
        { username, email, password },
        'public',
      );
      setAdminSessionMemory(res.token, res.csrfToken);
      setAdmin(res.admin);
      setNeedsSetup(false);
      notify('success', 'Super Administrator account initialized.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.post<{ token: string; csrfToken: string; admin: AdminUser }>(
        '/api/admin/login',
        { username, password },
        'public',
      );
      setAdminSessionMemory(res.token, res.csrfToken);
      setAdmin(res.admin);
      notify('success', `Signed in as ${res.admin.username} (${res.admin.role}).`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid credentials.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await api.post('/api/admin/logout', {}, 'admin').catch(() => {});
    setAdminSessionMemory(null, null);
    setAdmin(null);
    setData(null);
    setMenuOpen(false);
  };

  const reviewDeposit = async (depositId: number, decision: 'approved' | 'rejected', customNote?: string) => {
    try {
      const res = await api.post<{ message: string }>(
        '/api/admin/review-deposit',
        { deposit_id: depositId, decision, admin_note: customNote || `Reviewed by ${admin?.username}` },
        'admin',
      );
      notify('success', res.message);
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Review failed.');
    }
  };

  const reviewWithdrawal = async (withdrawalId: number, decision: 'approved' | 'rejected', customNote?: string) => {
    try {
      const res = await api.post<{ message: string }>(
        '/api/admin/review-withdrawal',
        { withdrawal_id: withdrawalId, decision, admin_note: customNote || `Reviewed by ${admin?.username}` },
        'admin',
      );
      notify('success', res.message);
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Review failed.');
    }
  };

  const reviewFeeRequest = async (feeRequestId: number, decision: 'approved' | 'rejected', customNote?: string) => {
    try {
      const res = await api.post<{ message: string }>(
        '/api/admin/review-fee-request',
        { fee_request_id: feeRequestId, decision, admin_note: customNote || `Reviewed by ${admin?.username}` },
        'admin',
      );
      notify('success', res.message);
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Fee request review failed.');
    }
  };

  const reviewKyc = async (kycId: number, decision: 'verified' | 'rejected', customNote?: string) => {
    try {
      const res = await api.post<{ message: string }>(
        '/api/admin/review-kyc',
        { kyc_id: kycId, decision, reviewer_note: customNote || `Compliance decision by ${admin?.username}` },
        'admin',
      );
      notify('success', res.message);
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'KYC update failed.');
    }
  };

  const submitRejectModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const note = rejectReason.trim() || 'Rejected by administration.';
    const target = rejectTarget;
    setRejectTarget(null);
    setRejectReason('');
    if (target.type === 'withdrawal') {
      await reviewWithdrawal(target.id, 'rejected', note);
    } else if (target.type === 'deposit') {
      await reviewDeposit(target.id, 'rejected', note);
    } else if (target.type === 'fee') {
      await reviewFeeRequest(target.id, 'rejected', note);
    } else if (target.type === 'kyc') {
      await reviewKyc(target.id, 'rejected', note);
    }
  };

  const submitUserStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingUser) return;
    try {
      await api.post(
        '/api/admin/user-status',
        { user_id: blockingUser.id, status: blockingUser.nextStatus, reason: blockReason },
        'admin',
      );
      notify('success', `User #${blockingUser.id} marked ${blockingUser.nextStatus}.`);
      setBlockingUser(null);
      setBlockReason('');
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    try {
      const res = await api.post<{ message: string }>('/api/admin/save-plan', editingPlan, 'admin');
      notify('success', res.message);
      setEditingPlan(null);
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const deletePlan = async (id: number) => {
    try {
      const res = await api.post<{ message: string }>('/api/admin/delete-plan', { id }, 'admin');
      notify('info', res.message);
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleQrFileUpload = (file: File | undefined) => {
    if (!file || !editingMethod) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      notify('error', 'Please upload a PNG, JPG, or WEBP QR image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 360;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/png', 0.9);
        if (dataUrl.length > 340000) {
          notify('error', 'QR image is too large. Please choose a simpler image.');
          return;
        }
        setEditingMethod((prev) => (prev ? { ...prev, qr_image_url: dataUrl } : prev));
        notify('info', 'QR image loaded. Click Save Payment Method to publish.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const saveMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMethod) return;
    try {
      const res = await api.post<{ message: string }>('/api/admin/save-payment-method', editingMethod, 'admin');
      notify('success', res.message);
      setEditingMethod(null);
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post<{ message: string }>(
        '/api/admin/save-settings',
        {
          site_name: siteName,
          logo_url: logoUrl,
          chart_data_source: chartSource,
          default_symbol: defaultSymbol,
          default_theme: defaultTheme,
          ekyc_charge_amount: String(Math.max(0, Number(ekycChargeAmount || 0))),
          withdrawal_charge_amount: String(Math.max(0, Number(withdrawalChargeAmount || 0))),
          support_email: supportEmail,
          support_phone: supportPhone,
          support_telegram: supportTelegram,
          support_whatsapp: supportWhatsapp,
          support_hours: supportHours,
          banners_json: banners,
        },
        'admin',
      );
      notify('success', res.message);
      onSettingsUpdated();
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const saveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCms(true);
    try {
      const res = await api.post<{ message: string }>(
        '/api/admin/save-settings',
        { cms_json: cmsDraft },
        'admin',
      );
      notify('success', res.message || 'Website text updated across all screens.');
      onSettingsUpdated();
      await loadOverview();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save website text.');
    } finally {
      setSavingCms(false);
    }
  };

  const resetCmsDefaults = () => {
    setCmsDraft(DEFAULT_CMS_CONTENT);
    notify('info', 'Reset fields to default copy. Click Save All Website Text to publish.');
  };

  const addBanner = () => {
    if (!newBannerTitle.trim() || !newBannerMsg.trim()) return;
    setBanners((prev) => [
      ...prev,
      {
        id: `b-${Date.now()}`,
        title: newBannerTitle.trim(),
        message: newBannerMsg.trim(),
        tone: newBannerTone,
        active: true,
      },
    ]);
    setNewBannerTitle('');
    setNewBannerMsg('');
  };

  const exportTransactionsCsv = () => {
    if (!data) return;
    const header = ['Reference', 'Client', 'Mobile', 'Type', 'Amount', 'BalanceAfter', 'Status', 'Description', 'Date'];
    const rows = data.transactions.map((t) => [
      t.reference_code,
      `"${(t.user_name || '').replace(/"/g, '""')}"`,
      t.mobile_number || '',
      t.type,
      t.amount.toFixed(2),
      t.balance_after.toFixed(2),
      t.status,
      `"${t.description.replace(/"/g, '""')}"`,
      t.created_at,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transactions-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[var(--bg-page)] flex items-center justify-center text-sm text-[var(--text-secondary)]">
        Verifying administrator session…
      </div>
    );
  }

  if (!admin) {
    return (
      <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col justify-center items-center px-6 py-12">
        <div className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 space-y-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{settings.site_name}</span>
              <h1 className="mt-1 font-display text-2xl font-semibold text-[var(--text-primary)]">
                {needsSetup ? 'Initialize Super Admin' : 'Administrator Sign In'}
              </h1>
            </div>
            <Lock className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <Palette className="h-3.5 w-3.5" />
              Theme
            </span>
            <div className="flex gap-1">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    theme === opt.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {needsSetup
              ? 'No administrator account exists yet. Create the initial Super Administrator account below. Once claimed, this setup route locks permanently.'
              : 'Restricted operations console. All administrator actions are recorded with IP and timestamp audit logs.'}
          </p>

          {authError && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-200">
              {authError}
            </div>
          )}

          <form onSubmit={needsSetup ? handleBootstrap : handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Admin Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="superadmin"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {needsSetup && (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Administrator Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@yourdomain.com"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-3 text-sm font-semibold text-white cursor-pointer"
            >
              {authBusy ? 'Processing…' : needsSetup ? 'Create Super Admin & Enter' : 'Sign In to Admin Panel'}
            </button>
          </form>

          <div className="pt-4 border-t border-[var(--border-subtle)] flex justify-between items-center text-xs">
            <button
              type="button"
              onClick={onBackToClient}
              className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Client Portal
            </button>
            <span className="text-[var(--text-muted)]">Role-Based Access</span>
          </div>
        </div>
      </div>
    );
  }

  const pendingTreasuryCount =
    (data?.deposits.filter((d) => d.status === 'pending').length ?? 0) +
    (data?.withdrawals.filter((w) => w.status === 'pending').length ?? 0) +
    (data?.feeRequests?.filter((f) => f.status === 'pending').length ?? 0);
  const pendingKycCount = data?.kyc.filter((k) => k.status === 'pending').length ?? 0;

  const navItems: Array<{ id: AdminTab; label: string; desc: string; icon: typeof Activity; badge?: number }> = [
    { id: 'overview', label: 'Overview', desc: 'KPI metrics & queue summary', icon: Activity },
    {
      id: 'requests',
      label: 'Deposits, Fees & Withdrawals',
      desc: 'Approve deposits, e-KYC/WD charges & payouts',
      icon: CreditCard,
      badge: pendingTreasuryCount,
    },
    { id: 'plans', label: 'Investment Plans', desc: 'Configure Invest, Return & Time', icon: Layers },
    {
      id: 'users',
      label: 'Users & KYC',
      desc: 'Block/unblock & verify KYC',
      icon: Users,
      badge: pendingKycCount,
    },
    { id: 'payments', label: 'Payment Methods & QR', desc: 'Bank/UPI rails & QR codes', icon: FileCheck },
    { id: 'transactions', label: 'Transaction Reports', desc: 'Complete ledger & CSV export', icon: ScrollText },
    { id: 'settings', label: 'Website, Theme & Charges', desc: 'Charges, theme, site name & banners', icon: Settings },
    { id: 'cms', label: 'Website Text (CMS)', desc: 'Edit every headline & button', icon: FileEdit },
    { id: 'logs', label: 'Admin Audit Logs', desc: 'Security & action trail', icon: ShieldCheck },
  ];

  const selectTab = (tabId: AdminTab) => {
    setMenuOpen(false);
    if (tabId !== activeTab) {
      const p = window.location.pathname.toLowerCase();
      const targetUrl =
        p.startsWith('/admin') && p !== '/admin.html' ? `/admin/?tab=${tabId}` : `/?page=admin&tab=${tabId}`;
      window.history.pushState({ route: 'admin', adminTab: tabId }, '', targetUrl);
      setActiveTab(tabId);
    }
  };

  const filteredUsers =
    data?.users.filter(
      (u) =>
        u.full_name.toLowerCase().includes(userSearch.toLowerCase()) ||
        u.mobile_number.includes(userSearch) ||
        u.email.toLowerCase().includes(userSearch.toLowerCase()),
    ) || [];

  const filteredTx =
    data?.transactions.filter((t) => txFilter === 'all' || t.type === txFilter || t.status === txFilter) || [];

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col lg:flex-row">
      {/* Desktop Admin Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-5 justify-between shrink-0 sticky top-0 h-screen">
        <div className="space-y-6 overflow-y-auto">
          <div>
            <span className="block text-xs font-medium text-emerald-600 dark:text-emerald-400">
              Operations Console
            </span>
            <span className="mt-0.5 block font-display text-lg font-semibold text-[var(--text-primary)] truncate">
              {settings.site_name}
            </span>
            <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
              {admin.username} · {admin.role}
            </span>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={onBackToClient}
            className="w-full flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Client Portal
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs text-red-600 dark:text-red-300 hover:bg-red-500/10 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Full Admin Menu Drawer (All Admin Options Inside) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] h-full flex flex-col justify-between p-5 overflow-y-auto shadow-2xl">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <span className="block text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    Admin Navigation Menu
                  </span>
                  <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    {settings.site_name}
                  </h2>
                  <span className="block text-xs text-[var(--text-secondary)]">
                    {admin.username} ({admin.role})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="p-2 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Close Admin Menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-emerald-500/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <div className="min-w-0">
                          <span className="block text-xs font-semibold truncate">{item.label}</span>
                          <span
                            className={`block text-[11px] truncate ${
                              active ? 'text-emerald-100' : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {item.desc}
                          </span>
                        </div>
                      </div>
                      {item.badge ? (
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[11px] shrink-0 ${
                            active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 pt-5 mt-5 border-t border-[var(--border-subtle)]">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-secondary)]">Theme</span>
                <div className="flex gap-1">
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeTheme(opt.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                        theme === opt.id
                          ? 'bg-emerald-600 text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onBackToClient();
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:border-emerald-500/50 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Client Portal
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-red-500/40 text-xs font-medium text-red-600 dark:text-red-300 hover:bg-red-500/10 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Admin Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shrink-0 cursor-pointer"
            >
              <Menu className="h-4 w-4" />
              <span>Menu</span>
            </button>
            {activeTab !== 'overview' && (
              <button
                type="button"
                onClick={() => window.history.back()}
                className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:border-emerald-500/50 shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <h1 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden sm:flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    theme === opt.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={loadOverview}
              className="px-3 sm:px-3.5 py-2 min-h-[40px] rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:border-emerald-500/50 cursor-pointer"
            >
              {loadingData ? 'Refreshing…' : 'Refresh Data'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-8 overflow-y-auto">
          {!data ? (
            <div className="text-sm text-[var(--text-secondary)]">Loading platform records…</div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
                      <span className="text-xs text-[var(--text-secondary)]">Total Registered Users</span>
                      <span className="mt-2 block font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                        {data.stats.total_users}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
                      <span className="text-xs text-[var(--text-secondary)]">Active Users</span>
                      <span className="mt-2 block font-mono text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {data.stats.active_users}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
                      <span className="text-xs text-[var(--text-secondary)]">Total Approved Deposits</span>
                      <span className="mt-2 block font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatCurrency(data.stats.total_deposits)}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
                      <span className="text-xs text-[var(--text-secondary)]">Total Approved Withdrawals</span>
                      <span className="mt-2 block font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatCurrency(data.stats.total_withdrawals)}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
                      <span className="text-xs text-[var(--text-secondary)]">Pending Withdrawal Requests</span>
                      <span className="mt-2 block font-mono text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                        {data.stats.pending_withdrawals}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5">
                      <span className="text-xs text-[var(--text-secondary)]">Total Ledger Transactions</span>
                      <span className="mt-2 block font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                        {data.stats.total_transactions}
                      </span>
                    </div>
                  </div>

                  {/* Quick Pending Queue + All Controls Shortcut */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-4">
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Pending Treasury Queue
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {data.feeRequests?.filter((f) => f.status === 'pending').length ?? 0} pending e-KYC/Withdrawal fee(s) ·{' '}
                      {data.deposits.filter((d) => d.status === 'pending').length} pending deposit(s) ·{' '}
                      {data.withdrawals.filter((w) => w.status === 'pending').length} pending withdrawal(s) ·{' '}
                      {data.kyc.filter((k) => k.status === 'pending').length} pending KYC review(s)
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => selectTab('requests')}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                      >
                        Review Deposits &amp; Withdrawals
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTab('payments')}
                        className="px-4 py-2 rounded-lg border border-[var(--border-subtle)] hover:border-emerald-500/50 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                      >
                        Manage Payment QR Codes
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTab('settings')}
                        className="px-4 py-2 rounded-lg border border-[var(--border-subtle)] hover:border-emerald-500/50 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                      >
                        Theme &amp; Site Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        className="px-4 py-2 rounded-lg border border-[var(--border-subtle)] hover:border-emerald-500/50 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                      >
                        Open Full Menu
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'requests' && (
                <div className="space-y-8">
                  {/* e-KYC Charge & Withdrawal Charge Fee Requests */}
                  <div className="rounded-xl border border-amber-500/40 bg-[var(--bg-card)] overflow-hidden">
                    <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                      <div>
                        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                          e-KYC Charge &amp; Withdrawal Charge Requests
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Approving an e-KYC charge completes KYC verification; approving a Withdrawal Charge unlocks payout.
                        </p>
                      </div>
                      <span className="text-xs text-[var(--text-secondary)] font-mono">
                        {data.feeRequests?.length ?? 0} total
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                          <tr>
                            <th className="py-3 px-4">Type &amp; Ref</th>
                            <th className="py-3 px-4">Client</th>
                            <th className="py-3 px-4">Payment &amp; UTR</th>
                            <th className="py-3 px-4 text-right">Charge (INR)</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {!data.feeRequests || data.feeRequests.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-6 px-4 text-center text-[var(--text-secondary)]">
                                No e-KYC or Withdrawal Charge requests submitted yet.
                              </td>
                            </tr>
                          ) : (
                            data.feeRequests.map((fr) => (
                              <tr key={fr.id}>
                                <td className="py-3 px-4">
                                  <span className="block font-semibold text-[var(--text-primary)]">
                                    {fr.fee_type === 'ekyc_charge' ? 'e-KYC Charge' : 'Withdrawal Charge'}
                                  </span>
                                  <span className="block font-mono text-[var(--text-secondary)]">{fr.payment_reference}</span>
                                </td>
                                <td className="py-3 px-4">
                                  <span className="block text-[var(--text-primary)] font-medium">{fr.user_name}</span>
                                  <span className="block font-mono text-[var(--text-secondary)]">{fr.mobile_number}</span>
                                </td>
                                <td className="py-3 px-4 text-[var(--text-secondary)]">
                                  {fr.payment_method_name || 'N/A'}
                                  {fr.payer_note && (
                                    <span className="block font-mono text-[var(--text-primary)]">UTR: {fr.payer_note}</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[var(--accent-gold)]">
                                  {formatCurrency(fr.amount)}
                                </td>
                                <td className="py-3 px-4 capitalize text-[var(--text-primary)]">
                                  {fr.status}
                                  {fr.admin_note && (
                                    <span className="block text-[11px] text-red-600 dark:text-red-400">
                                      {fr.admin_note}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right">
                                  {fr.status === 'pending' ? (
                                    <div className="inline-flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => reviewFeeRequest(fr.id, 'approved')}
                                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                                      >
                                        Approve
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRejectReason('');
                                          setRejectTarget({
                                            type: 'fee',
                                            id: fr.id,
                                            label: `${fr.fee_type === 'ekyc_charge' ? 'e-KYC Charge' : 'Withdrawal Charge'} (${fr.payment_reference})`,
                                          });
                                        }}
                                        className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-medium cursor-pointer"
                                      >
                                        Reject
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-[var(--text-muted)]">Reviewed</span>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Deposit Requests */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden">
                    <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        Deposit Requests
                      </h2>
                      <span className="text-xs text-[var(--text-secondary)] font-mono">
                        {data.deposits.length} total
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                          <tr>
                            <th className="py-3 px-4">Reference</th>
                            <th className="py-3 px-4">Client</th>
                            <th className="py-3 px-4">Method &amp; Note</th>
                            <th className="py-3 px-4 text-right">Amount</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {data.deposits.map((d) => (
                            <tr key={d.id}>
                              <td className="py-3 px-4 font-mono text-[var(--text-primary)]">{d.payment_reference}</td>
                              <td className="py-3 px-4">
                                <span className="block text-[var(--text-primary)] font-medium">{d.user_name}</span>
                                <span className="block text-[var(--text-secondary)] font-mono">{d.mobile_number}</span>
                              </td>
                              <td className="py-3 px-4 text-[var(--text-secondary)]">
                                {d.payment_method_name}
                                {d.payer_note && (
                                  <span className="block text-[var(--text-muted)]">Note: {d.payer_note}</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[var(--text-primary)]">
                                {formatCurrency(d.amount)}
                              </td>
                              <td className="py-3 px-4 capitalize text-[var(--text-primary)]">
                                {d.status}
                                {d.status === 'rejected' && d.admin_note && (
                                  <span className="block text-[11px] text-red-600 dark:text-red-400">
                                    Error: {d.admin_note}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                {d.status === 'pending' ? (
                                  <div className="inline-flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => reviewDeposit(d.id, 'approved')}
                                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectReason('');
                                        setRejectTarget({
                                          type: 'deposit',
                                          id: d.id,
                                          label: `Deposit ${d.payment_reference} (${formatCurrency(d.amount)})`,
                                        });
                                      }}
                                      className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-medium cursor-pointer"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[var(--text-muted)]">Reviewed</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Withdrawal Requests */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden">
                    <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        Withdrawal Requests
                      </h2>
                      <span className="text-xs text-[var(--text-secondary)] font-mono">
                        {data.withdrawals.length} total
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                          <tr>
                            <th className="py-3 px-4">Client</th>
                            <th className="py-3 px-4">Bank / Payout Details</th>
                            <th className="py-3 px-4 text-right">Amount</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {data.withdrawals.map((w) => (
                            <tr key={w.id}>
                              <td className="py-3 px-4">
                                <span className="block text-[var(--text-primary)] font-medium">{w.user_name}</span>
                                <span className="block text-[var(--text-secondary)] font-mono">{w.mobile_number}</span>
                              </td>
                              <td className="py-3 px-4">
                                <span className="block text-[var(--text-primary)]">
                                  {w.bank_name} · {w.account_holder_name}
                                </span>
                                <span className="block font-mono text-[var(--text-secondary)]">
                                  {w.account_number_or_address} {w.routing_or_ifsc ? `(${w.routing_or_ifsc})` : ''}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[var(--text-primary)]">
                                {formatCurrency(w.amount)}
                              </td>
                              <td className="py-3 px-4 capitalize text-[var(--text-primary)]">
                                {w.status}
                                {w.status === 'rejected' && w.admin_note && (
                                  <span className="block text-[11px] text-red-600 dark:text-red-400">
                                    Error: {w.admin_note}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                {w.status === 'pending' ? (
                                  <div className="inline-flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => reviewWithdrawal(w.id, 'approved')}
                                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectReason('');
                                        setRejectTarget({
                                          type: 'withdrawal',
                                          id: w.id,
                                          label: `Withdrawal #${w.id} · ${w.user_name} (${formatCurrency(w.amount)})`,
                                        });
                                      }}
                                      className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-medium cursor-pointer"
                                    >
                                      Reject with Error
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[var(--text-muted)]">Reviewed</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'plans' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-[var(--text-secondary)]">
                      Configure Invest Amount, Return Amount (INR), durations, risk disclosures, and return methodologies.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPlan({
                          name: '',
                          target_audience: '',
                          min_amount: 500,
                          max_amount: 100000,
                          return_amount: 550,
                          duration_days: 1,
                          duration_minutes: 30,
                          settlement_rate_pct: 10.0,
                          risk_level: 'moderate',
                          risk_disclosure: '',
                          return_methodology: '',
                          is_active: 1,
                          sort_order: data.plans.length + 1,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Add Plan
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {data.plans.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">{p.name}</h3>
                            <span className="text-xs text-[var(--text-secondary)]">
                              {p.duration_minutes || 30} Minutes · +{p.settlement_rate_pct ?? 0}% · {p.risk_level} risk ·{' '}
                              {p.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingPlan({
                                  ...p,
                                  return_amount:
                                    Number(p.return_amount || 0) > 0
                                      ? Number(p.return_amount)
                                      : Math.round(p.min_amount * (1 + Number(p.settlement_rate_pct || 0) / 100) * 100) /
                                        100,
                                })
                              }
                              className="px-2.5 py-1 rounded border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] hover:border-emerald-500/50 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deletePlan(p.id)}
                              className="p-1.5 rounded border border-[var(--border-subtle)] text-red-600 dark:text-red-400 hover:border-red-500/40 cursor-pointer"
                              title="Delete plan"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] p-2.5 text-xs font-mono">
                          <div>
                            <span className="block text-[10px] text-[var(--text-secondary)] font-sans">Invest</span>
                            <span className="text-[var(--text-primary)]">{formatCurrency(p.min_amount)}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[var(--text-secondary)] font-sans">Return</span>
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(
                                Number(p.return_amount || 0) > 0
                                  ? Number(p.return_amount)
                                  : p.min_amount * (1 + Number(p.settlement_rate_pct || 0) / 100),
                              )}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[var(--text-secondary)] font-sans">Time</span>
                            <span className="text-[var(--accent-gold)]">{p.duration_minutes || 30} Min</span>
                          </div>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">{p.return_methodology}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'users' && (
                <div className="space-y-8">
                  {/* Users Table */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden">
                    <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        Registered Clients
                      </h2>
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search name, mobile, email…"
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                          <tr>
                            <th className="py-3 px-4">Client</th>
                            <th className="py-3 px-4">Contact</th>
                            <th className="py-3 px-4 text-right">Balance</th>
                            <th className="py-3 px-4">KYC</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Control</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {filteredUsers.map((u) => (
                            <tr key={u.id}>
                              <td className="py-3 px-4 text-[var(--text-primary)] font-medium">{u.full_name}</td>
                              <td className="py-3 px-4 text-[var(--text-secondary)]">
                                <span className="block font-mono">{u.mobile_number}</span>
                                <span className="block text-[var(--text-muted)]">{u.email}</span>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[var(--text-primary)]">
                                {formatCurrency(u.balance)}
                              </td>
                              <td className="py-3 px-4 capitalize text-[var(--text-secondary)]">{u.kyc_status}</td>
                              <td className="py-3 px-4">
                                <span
                                  className={
                                    u.status === 'active'
                                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                      : 'text-red-600 dark:text-red-400 font-medium'
                                  }
                                >
                                  {u.status}
                                </span>
                                {u.block_reason && (
                                  <span className="block text-[var(--text-muted)]">{u.block_reason}</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                {u.status === 'active' ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBlockingUser({ id: u.id, name: u.full_name, nextStatus: 'blocked' })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-500/40 text-red-600 dark:text-red-300 hover:bg-red-500/10 cursor-pointer"
                                  >
                                    <ShieldBan className="h-3.5 w-3.5" />
                                    Block
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBlockingUser({ id: u.id, name: u.full_name, nextStatus: 'active' })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    Unblock
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* KYC Queue */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden">
                    <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        KYC Verification Submissions
                      </h2>
                      <span className="text-xs text-[var(--text-secondary)] font-mono">{data.kyc.length} records</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                          <tr>
                            <th className="py-3 px-4">Client</th>
                            <th className="py-3 px-4">Document</th>
                            <th className="py-3 px-4">Country</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {data.kyc.map((k) => (
                            <tr key={k.id}>
                              <td className="py-3 px-4">
                                <span className="block text-[var(--text-primary)] font-medium">
                                  {k.full_legal_name}
                                </span>
                                <span className="block text-[var(--text-secondary)] font-mono">{k.mobile_number}</span>
                              </td>
                              <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">
                                {k.document_type} · {k.document_number}
                              </td>
                              <td className="py-3 px-4 text-[var(--text-secondary)]">{k.country}</td>
                              <td className="py-3 px-4 capitalize text-[var(--text-primary)]">{k.status}</td>
                              <td className="py-3 px-4 text-right">
                                {k.status === 'pending' ? (
                                  <div className="inline-flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => reviewKyc(k.id, 'verified')}
                                      className="px-2.5 py-1 rounded bg-emerald-600 text-white cursor-pointer"
                                    >
                                      Verify
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectReason('');
                                        setRejectTarget({
                                          type: 'kyc',
                                          id: k.id,
                                          label: `e-KYC: ${k.full_legal_name} (${k.document_number})`,
                                        });
                                      }}
                                      className="px-2.5 py-1 rounded bg-red-600 text-white cursor-pointer"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[var(--text-muted)]">Reviewed</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'payments' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-[var(--text-secondary)]">
                      Configure approved deposit &amp; withdrawal rails and upload custom QR codes for clients.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingMethod({
                          name: '',
                          method_type: 'upi',
                          account_holder: '',
                          account_identifier: '',
                          qr_image_url: '',
                          instructions: '',
                          min_amount: 100,
                          max_amount: 500000,
                          supports_deposit: 1,
                          supports_withdrawal: 1,
                          is_active: 1,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Add Payment Method
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {data.paymentMethods.map((pm) => (
                      <div
                        key={pm.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 space-y-2.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">{pm.name}</h3>
                            <span className="text-[var(--text-secondary)]">
                              {pm.method_type} · {pm.is_active ? 'Active' : 'Disabled'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingMethod(pm)}
                            className="px-2.5 py-1 rounded border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-emerald-500/50 cursor-pointer"
                          >
                            Edit
                          </button>
                        </div>
                        <div className="text-[var(--text-secondary)]">Holder: {pm.account_holder}</div>
                        <div className="font-mono text-[var(--text-primary)] break-all">{pm.account_identifier}</div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="font-mono text-[var(--text-secondary)]">
                            Limits: {formatCurrency(pm.min_amount)} – {formatCurrency(pm.max_amount)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <QrCode className="h-3.5 w-3.5" />
                            {pm.qr_image_url ? 'Custom QR Uploaded' : 'Auto QR Enabled'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'transactions' && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden">
                  <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        Complete Transaction Report
                      </h2>
                      <select
                        value={txFilter}
                        onChange={(e) => setTxFilter(e.target.value)}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <option value="all">All Entries</option>
                        <option value="deposit">Deposits</option>
                        <option value="withdrawal">Withdrawals</option>
                        <option value="investment_allocation">Allocations</option>
                        <option value="investment_settlement">30m Settlements</option>
                        <option value="pending">Pending Only</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={exportTransactionsCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-emerald-500/50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                        <tr>
                          <th className="py-3 px-4">Reference</th>
                          <th className="py-3 px-4">Client</th>
                          <th className="py-3 px-4">Type</th>
                          <th className="py-3 px-4 text-right">Amount</th>
                          <th className="py-3 px-4 text-right">Balance After</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {filteredTx.map((t) => (
                          <tr key={t.id}>
                            <td className="py-3 px-4 font-mono text-[var(--text-primary)]">{t.reference_code}</td>
                            <td className="py-3 px-4 text-[var(--text-secondary)]">{t.user_name}</td>
                            <td className="py-3 px-4 text-[var(--text-secondary)]">{t.type}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[var(--text-primary)]">
                              {formatCurrency(t.amount)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                              {formatCurrency(t.balance_after)}
                            </td>
                            <td className="py-3 px-4 capitalize text-[var(--text-secondary)]">{t.status}</td>
                            <td className="py-3 px-4 font-mono text-[var(--text-muted)]">{t.created_at.slice(0, 16)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'settings' && (
                <form onSubmit={saveSettings} className="space-y-6 max-w-4xl">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-4">
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Brand, Default Theme &amp; Market Feed Configuration
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Website Name
                        </label>
                        <input
                          type="text"
                          value={siteName}
                          onChange={(e) => setSiteName(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Logo Image URL
                        </label>
                        <input
                          type="text"
                          value={logoUrl}
                          onChange={(e) => setLogoUrl(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Default Website Theme (For All Visitors)
                        </label>
                        <select
                          value={defaultTheme}
                          onChange={(e) => {
                            const next = e.target.value as ThemeMode;
                            setDefaultTheme(next);
                            onChangeTheme(next);
                          }}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        >
                          {THEME_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Trading Chart Data Source
                        </label>
                        <select
                          value={chartSource}
                          onChange={(e) => setChartSource(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        >
                          <option value="binance_public">Binance Public Market API (Live)</option>
                          <option value="coingecko_public">CoinGecko Public API (Live)</option>
                          <option value="demo_simulated">Demo Mode (Simulated Feed)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Default Trading Pair
                        </label>
                        <select
                          value={defaultSymbol}
                          onChange={(e) => setDefaultSymbol(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        >
                          <option value="BTCUSDT">BTC / USDT</option>
                          <option value="ETHUSDT">ETH / USDT</option>
                          <option value="SOLUSDT">SOL / USDT</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-amber-500/40 bg-[var(--bg-card)] p-6 space-y-4">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        Withdrawal e-KYC &amp; Charge Configuration (INR ₹)
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Configure the e-KYC Verification Fee and post-KYC Withdrawal Charge required before client withdrawals. Set 0 to waive any charge.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          e-KYC Charge Amount (INR ₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={ekycChargeAmount}
                          onChange={(e) => setEkycChargeAmount(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Withdrawal Charge Amount (INR ₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={withdrawalChargeAmount}
                          onChange={(e) => setWithdrawalChargeAmount(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-4">
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Support Information
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Support Email
                        </label>
                        <input
                          type="email"
                          value={supportEmail}
                          onChange={(e) => setSupportEmail(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Support Phone
                        </label>
                        <input
                          type="text"
                          value={supportPhone}
                          onChange={(e) => setSupportPhone(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Telegram Support Username
                        </label>
                        <input
                          type="text"
                          value={supportTelegram}
                          onChange={(e) => setSupportTelegram(e.target.value)}
                          placeholder="@aurelian_support"
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          WhatsApp Support Number
                        </label>
                        <input
                          type="text"
                          value={supportWhatsapp}
                          onChange={(e) => setSupportWhatsapp(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-1">
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          Operating Hours
                        </label>
                        <input
                          type="text"
                          value={supportHours}
                          onChange={(e) => setSupportHours(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-4">
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">Website Banners</h2>
                    <div className="space-y-2.5">
                      {banners.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 text-xs"
                        >
                          <div>
                            <strong className="text-[var(--text-primary)]">{b.title}</strong>
                            <p className="text-[var(--text-secondary)]">{b.message}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setBanners((prev) =>
                                  prev.map((x) => (x.id === b.id ? { ...x, active: !x.active } : x)),
                                )
                              }
                              className="px-2.5 py-1 rounded border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                            >
                              {b.active ? 'Active' : 'Hidden'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setBanners((prev) => prev.filter((x) => x.id !== b.id))}
                              className="p-1 text-red-600 dark:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--border-subtle)]">
                      <input
                        type="text"
                        value={newBannerTitle}
                        onChange={(e) => setNewBannerTitle(e.target.value)}
                        placeholder="Banner title"
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
                      />
                      <input
                        type="text"
                        value={newBannerMsg}
                        onChange={(e) => setNewBannerMsg(e.target.value)}
                        placeholder="Banner message"
                        className="sm:col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
                      />
                      <div className="flex gap-2">
                        <select
                          value={newBannerTone}
                          onChange={(e) => setNewBannerTone(e.target.value as 'emerald' | 'amber' | 'slate')}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-2 text-xs text-[var(--text-primary)]"
                        >
                          <option value="emerald">Emerald</option>
                          <option value="amber">Amber</option>
                          <option value="slate">Slate</option>
                        </select>
                        <button
                          type="button"
                          onClick={addBanner}
                          className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] hover:border-emerald-500/50 cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-6 py-3 text-sm font-semibold text-white cursor-pointer"
                  >
                    Save All Platform Settings
                  </button>
                </form>
              )}

              {activeTab === 'cms' && (
                <form onSubmit={saveCms} className="space-y-6 max-w-5xl">
                  <div className="rounded-xl border border-amber-500/30 bg-[var(--bg-card)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        Full Website Line-by-Line Text Editor
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Edit any headline, button, tab, or description across Login, Dashboard, Deposit/Withdraw, Plans,
                        and Profile without touching code.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={cmsSearch}
                          onChange={(e) => setCmsSearch(e.target.value)}
                          placeholder="Search any text…"
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] pl-8 pr-3 py-2 text-xs text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={resetCmsDefaults}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset Defaults
                      </button>
                    </div>
                  </div>

                  {CMS_FIELD_GROUPS.map((group) => {
                    const q = cmsSearch.trim().toLowerCase();
                    const visibleFields = q
                      ? group.fields.filter(
                          (f) =>
                            f.label.toLowerCase().includes(q) ||
                            String(f.key).toLowerCase().includes(q) ||
                            (cmsDraft[f.key] || '').toLowerCase().includes(q),
                        )
                      : group.fields;
                    if (visibleFields.length === 0) return null;
                    return (
                      <div
                        key={group.group}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6 space-y-4"
                      >
                        <h3 className="font-display text-sm sm:text-base font-semibold text-[var(--accent-gold)]">
                          {group.group}
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {visibleFields.map((field) => (
                            <div key={field.key} className={field.multiline ? 'sm:col-span-2' : ''}>
                              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                                {field.label}
                              </label>
                              {field.multiline ? (
                                <textarea
                                  rows={2}
                                  value={cmsDraft[field.key] ?? ''}
                                  onChange={(e) =>
                                    setCmsDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                                  }
                                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                                />
                              ) : (
                                <input
                                  type="text"
                                  value={cmsDraft[field.key] ?? ''}
                                  onChange={(e) =>
                                    setCmsDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                                  }
                                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  <div className="sticky bottom-4 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingCms}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-6 py-3 text-sm font-semibold text-white shadow-lg cursor-pointer"
                    >
                      {savingCms ? 'Saving Website Text…' : 'Save All Website Text'}
                    </button>
                  </div>
                </form>
              )}

              {activeTab === 'logs' && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden">
                  <div className="px-6 py-4 border-b border-[var(--border-subtle)]">
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Administrator Audit Trail
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                        <tr>
                          <th className="py-3 px-4">Timestamp</th>
                          <th className="py-3 px-4">Admin</th>
                          <th className="py-3 px-4">Action</th>
                          <th className="py-3 px-4">Target</th>
                          <th className="py-3 px-4">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {data.logs.map((l) => (
                          <tr key={l.id}>
                            <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{l.created_at}</td>
                            <td className="py-3 px-4 text-[var(--text-primary)]">{l.admin_username || 'system'}</td>
                            <td className="py-3 px-4 font-mono text-emerald-600 dark:text-emerald-400">{l.action}</td>
                            <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">
                              {l.target_type}:{l.target_id}
                            </td>
                            <td className="py-3 px-4 text-[var(--text-secondary)]">{l.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Block / Unblock Modal */}
      {blockingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={submitUserStatus}
            className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {blockingUser.nextStatus === 'blocked' ? 'Block Client Account' : 'Reactivate Client Account'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Account: <strong className="text-[var(--text-primary)]">{blockingUser.name}</strong>. This decision is
              recorded in the admin audit log.
            </p>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Audit Reason</label>
              <input
                type="text"
                required
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Reason for status change"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setBlockingUser(null)}
                className="flex-1 rounded-lg border border-[var(--border-subtle)] py-2 text-xs text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Plan Modal */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto">
          <form
            onSubmit={savePlan}
            className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-4"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {editingPlan.id ? 'Edit Investment Plan' : 'New Investment Plan'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Plan name"
                value={editingPlan.name || ''}
                onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              <input
                type="text"
                placeholder="Target audience"
                value={editingPlan.target_audience || ''}
                onChange={(e) => setEditingPlan({ ...editingPlan, target_audience: e.target.value })}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                  Invest Amount Min (INR ₹)
                </label>
                <input
                  type="number"
                  required
                  placeholder="Min Invest INR"
                  value={editingPlan.min_amount ?? 500}
                  onChange={(e) => {
                    const nextMin = Number(e.target.value);
                    const rate = Number(editingPlan.settlement_rate_pct ?? 4);
                    const nextRet =
                      nextMin > 0 ? Math.round(nextMin * (1 + rate / 100) * 100) / 100 : editingPlan.return_amount;
                    setEditingPlan({ ...editingPlan, min_amount: nextMin, return_amount: nextRet });
                  }}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                  Return Amount (INR ₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  min={editingPlan.min_amount ?? 1}
                  placeholder="Total Return INR"
                  value={editingPlan.return_amount ?? 550}
                  onChange={(e) => {
                    const nextRet = Number(e.target.value);
                    const minAmt = Number(editingPlan.min_amount || 0);
                    const nextRate =
                      minAmt > 0 && nextRet >= minAmt
                        ? Math.round(((nextRet - minAmt) / minAmt) * 10000) / 100
                        : editingPlan.settlement_rate_pct;
                    setEditingPlan({ ...editingPlan, return_amount: nextRet, settlement_rate_pct: nextRate });
                  }}
                  className="w-full rounded-lg border border-emerald-500/40 bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-emerald-600 dark:text-emerald-400 font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                  Invest Max Limit (INR ₹)
                </label>
                <input
                  type="number"
                  required
                  placeholder="Max Invest INR"
                  value={editingPlan.max_amount ?? 100000}
                  onChange={(e) => setEditingPlan({ ...editingPlan, max_amount: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                  Settlement Time (Minutes)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="30"
                  value={editingPlan.duration_minutes ?? 30}
                  onChange={(e) => setEditingPlan({ ...editingPlan, duration_minutes: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                  Return Rate (%) — Synced with Return ₹
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  min={0}
                  max={10000}
                  placeholder="10.0"
                  value={editingPlan.settlement_rate_pct ?? 10.0}
                  onChange={(e) => {
                    const nextRate = Number(e.target.value);
                    const minAmt = Number(editingPlan.min_amount || 0);
                    const nextRet = minAmt > 0 ? Math.round(minAmt * (1 + nextRate / 100) * 100) / 100 : 0;
                    setEditingPlan({ ...editingPlan, settlement_rate_pct: nextRate, return_amount: nextRet });
                  }}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Risk Classification</label>
                <select
                  value={editingPlan.risk_level || 'moderate'}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, risk_level: e.target.value as InvestmentPlan['risk_level'] })
                  }
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="low">Low Risk</option>
                  <option value="moderate">Moderate Risk</option>
                  <option value="elevated">Elevated Risk</option>
                  <option value="high">High Risk</option>
                </select>
              </div>
            </div>
            <textarea
              required
              rows={2}
              placeholder="Return methodology"
              value={editingPlan.return_methodology || ''}
              onChange={(e) => setEditingPlan({ ...editingPlan, return_methodology: e.target.value })}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <textarea
              rows={2}
              placeholder="Risk disclosure (optional — hidden on client plan cards)"
              value={editingPlan.risk_disclosure || ''}
              onChange={(e) => setEditingPlan({ ...editingPlan, risk_disclosure: e.target.value })}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={Boolean(editingPlan.is_active)}
                onChange={(e) => setEditingPlan({ ...editingPlan, is_active: e.target.checked ? 1 : 0 })}
              />
              Plan Active &amp; Visible to Clients
            </label>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              Save Investment Plan
            </button>
          </form>
        </div>
      )}

      {/* Payment Method Modal (with Custom QR Upload / URL) */}
      {editingMethod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto">
          <form
            onSubmit={saveMethod}
            className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 space-y-4 my-auto"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {editingMethod.id ? 'Edit Payment Method' : 'New Payment Method'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMethod(null)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Method Name"
                value={editingMethod.name || ''}
                onChange={(e) => setEditingMethod({ ...editingMethod, name: e.target.value })}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              <select
                value={editingMethod.method_type || 'bank_transfer'}
                onChange={(e) =>
                  setEditingMethod({ ...editingMethod, method_type: e.target.value as PaymentMethod['method_type'] })
                }
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer / IMPS / NEFT</option>
                <option value="wire">Bank Wire / RTGS</option>
                <option value="usdt_trc20">USDT (TRC-20)</option>
                <option value="erc20">ERC-20</option>
              </select>
              <input
                type="text"
                required
                placeholder="Account Holder"
                value={editingMethod.account_holder || ''}
                onChange={(e) => setEditingMethod({ ...editingMethod, account_holder: e.target.value })}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              <input
                type="text"
                required
                placeholder="UPI ID / Account / Wallet"
                value={editingMethod.account_identifier || ''}
                onChange={(e) => setEditingMethod({ ...editingMethod, account_identifier: e.target.value })}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
              />
              <input
                type="number"
                required
                placeholder="Min amount"
                value={editingMethod.min_amount ?? 50}
                onChange={(e) => setEditingMethod({ ...editingMethod, min_amount: Number(e.target.value) })}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
              />
              <input
                type="number"
                required
                placeholder="Max amount"
                value={editingMethod.max_amount ?? 100000}
                onChange={(e) => setEditingMethod({ ...editingMethod, max_amount: Number(e.target.value) })}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm font-mono text-[var(--text-primary)]"
              />
            </div>

            {/* Custom QR Image Upload or URL */}
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                  <QrCode className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Deposit QR Code (Optional — auto-generated if empty)
                </span>
                {editingMethod.qr_image_url && (
                  <button
                    type="button"
                    onClick={() => setEditingMethod({ ...editingMethod, qr_image_url: '' })}
                    className="text-[11px] text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    Clear QR
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  placeholder="Paste QR image URL (https://…) or upload file →"
                  value={editingMethod.qr_image_url || ''}
                  onChange={(e) => setEditingMethod({ ...editingMethod, qr_image_url: e.target.value })}
                  className="flex-1 min-w-[180px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-mono text-[var(--text-primary)]"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-xs font-medium text-[var(--text-primary)] hover:border-emerald-500/50 cursor-pointer shrink-0">
                  <Upload className="h-3.5 w-3.5" />
                  Upload QR
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => handleQrFileUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
              {editingMethod.qr_image_url && (
                <div className="flex items-center gap-3 pt-1">
                  <img
                    src={editingMethod.qr_image_url}
                    alt="QR preview"
                    className="h-16 w-16 rounded-lg bg-white p-1 border border-slate-200 object-contain"
                  />
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Clients will see this exact QR code when choosing {editingMethod.name || 'this method'}.
                  </span>
                </div>
              )}
            </div>

            <textarea
              rows={2}
              placeholder="Client instructions"
              value={editingMethod.instructions || ''}
              onChange={(e) => setEditingMethod({ ...editingMethod, instructions: e.target.value })}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <div className="flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editingMethod.supports_deposit)}
                  onChange={(e) => setEditingMethod({ ...editingMethod, supports_deposit: e.target.checked ? 1 : 0 })}
                />
                Supports Deposits
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editingMethod.supports_withdrawal)}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, supports_withdrawal: e.target.checked ? 1 : 0 })
                  }
                />
                Supports Withdrawals
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editingMethod.is_active)}
                  onChange={(e) => setEditingMethod({ ...editingMethod, is_active: e.target.checked ? 1 : 0 })}
                />
                Active
              </label>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              Save Payment Method
            </button>
          </form>
        </div>
      )}
      {/* Custom Rejection Error Message Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={submitRejectModal}
            className="w-full max-w-md rounded-xl border border-red-500/50 bg-[var(--bg-card)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-red-600 dark:text-red-400">
                  Reject &amp; Send Error Message
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">{rejectTarget.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Rejection Error Message (Visible to Client) *
              </label>
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Invalid bank IFSC code or Withdrawal Charge mismatch. Please re-verify and try again."
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:border-red-500 focus:outline-none"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="flex-1 rounded-lg border border-[var(--border-subtle)] py-2.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-lg bg-red-600 hover:bg-red-500 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
