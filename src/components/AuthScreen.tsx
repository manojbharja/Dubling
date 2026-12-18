import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Palette, ShieldCheck } from 'lucide-react';
import { api, setUserSessionMemory } from '../lib/api';
import { THEME_OPTIONS } from '../lib/theme';
import type { PublicSettings, ThemeMode, User } from '../types';

interface Props {
  settings: PublicSettings;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  onAuthenticated: (user: User) => void;
  onNavigateAdmin: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AuthScreen({ settings, theme, onChangeTheme, onAuthenticated, onNavigateAdmin, notify }: Props) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [forgotSent, setForgotSent] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  // Login fields
  const [loginMobile, setLoginMobile] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Register fields
  const [fullName, setFullName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Forgot password field
  const [forgotMobile, setForgotMobile] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await api.post<{ token: string; csrfToken: string; user: User }>(
        '/api/auth/login',
        { mobile_number: loginMobile, password: loginPassword, remember_me: rememberMe },
        'public',
      );
      setUserSessionMemory(res.token, res.csrfToken);
      notify('success', `Welcome back, ${res.user.full_name}.`);
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (regPassword !== regConfirm) {
      setErrorMsg('Password and confirm password do not match.');
      return;
    }
    if (!termsAccepted) {
      setErrorMsg('You must accept the Terms and Conditions to continue.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post<{ token: string; csrfToken: string; user: User }>(
        '/api/auth/register',
        {
          full_name: fullName,
          mobile_number: regMobile,
          email: regEmail,
          password: regPassword,
          confirm_password: regConfirm,
          terms_accepted: termsAccepted,
        },
        'public',
      );
      setUserSessionMemory(res.token, res.csrfToken);
      notify('success', 'Account created. Welcome to your dashboard.');
      onAuthenticated(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setForgotSent(null);
    setLoading(true);
    try {
      const res = await api.post<{ message: string }>(
        '/api/auth/forgot-password',
        { mobile_number: forgotMobile },
        'public',
      );
      setForgotSent(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col lg:flex-row">
      {/* Left Brand & Architectural Vault Panel (Always Rich Dark Showcase for Contrast) */}
      <div className="relative lg:w-1/2 min-h-[260px] lg:min-h-screen flex flex-col justify-between p-7 lg:p-14 overflow-hidden border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[#070B14] text-slate-100">
        {!imgFailed ? (
          <img
            src="/src/assets/images/auth_vault_backdrop_1797569927004.jpg"
            alt="Institutional wealth vault and trading desk"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0A1324] via-[#070B14] to-[#06241B]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/70 to-[#070B14]/45" />

        {/* Brand Identity */}
        <div className="relative z-10 flex items-center gap-3.5">
          {settings.logo_url && !logoFailed ? (
            <img
              src={settings.logo_url}
              alt={settings.site_name}
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="h-11 w-11 rounded-lg object-cover border border-slate-700/80"
            />
          ) : (
            <div className="h-11 w-11 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-display font-bold">
              {settings.site_name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <span className="block font-display text-xl font-semibold tracking-tight text-white">
              {settings.site_name}
            </span>
            <span className="block text-xs text-amber-300/90">{settings.cms.brand_tagline}</span>
          </div>
        </div>

        {/* VIP Overview Copy */}
        <div className="relative z-10 max-w-xl mt-8 lg:mt-0">
          <span className="inline-block text-xs font-medium tracking-wider uppercase text-amber-300/90 mb-3">
            {settings.cms.auth_eyebrow}
          </span>
          <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-white text-balance leading-tight">
            {settings.cms.auth_headline}
          </h1>
          <p className="mt-3 sm:mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg">
            {settings.cms.auth_description}
          </p>

          <div className="mt-6 sm:mt-8 pt-5 border-t border-slate-800/80 grid grid-cols-3 gap-4 sm:gap-6 text-xs">
            <div>
              <span className="block text-slate-400">{settings.cms.auth_feature_1_label}</span>
              <span className="mt-1 block font-medium text-amber-200">{settings.cms.auth_feature_1_val}</span>
            </div>
            <div>
              <span className="block text-slate-400">{settings.cms.auth_feature_2_label}</span>
              <span className="mt-1 block font-medium text-emerald-300">{settings.cms.auth_feature_2_val}</span>
            </div>
            <div>
              <span className="block text-slate-400">{settings.cms.auth_feature_3_label}</span>
              <span className="mt-1 block font-medium text-slate-100">{settings.cms.auth_feature_3_val}</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 hidden lg:flex items-center justify-between text-xs text-slate-400">
          <span>Support: {settings.support_email || 'support@aurelianmarkets.example'}</span>
          <span>{settings.support_hours || 'Mon–Fri 08:00–20:00 UTC'}</span>
        </div>
      </div>

      {/* Right Authentication Form Panel (Follows Active Light/Dark Theme) */}
      <div className="lg:w-1/2 flex flex-col justify-center items-center px-5 py-8 sm:px-12">
        <div className="w-full max-w-md">
          {/* Quick Theme Switcher */}
          <div className="flex items-center justify-between gap-2 mb-5">
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <Palette className="h-3.5 w-3.5" />
              Theme
            </span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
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

          {/* Mode Tabs */}
          {mode !== 'forgot' && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] mb-7">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-emerald-600 text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {settings.cms.login_tab_label}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'register' ? 'bg-emerald-600 text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {settings.cms.register_tab_label}
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mb-5 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-200">
              {errorMsg}
            </div>
          )}

          {forgotSent && (
            <div className="mb-5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-200">
              {forgotSent}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{settings.cms.login_title}</h2>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{settings.cms.login_subtitle}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5" htmlFor="login-mobile">
                  Mobile Number
                </label>
                <input
                  id="login-mobile"
                  type="tel"
                  required
                  value={loginMobile}
                  onChange={(e) => setLoginMobile(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="login-password">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setErrorMsg(null);
                      setForgotSent(null);
                    }}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-subtle)] bg-[var(--bg-card)] text-emerald-600 focus:ring-emerald-500"
                />
                <span>Remember me on this device (30-day secure session)</span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-3 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                <Lock className="h-4 w-4" />
                <span>{loading ? 'Authenticating…' : settings.cms.login_btn_label}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{settings.cms.register_title}</h2>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{settings.cms.register_subtitle}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1" htmlFor="reg-name">
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1" htmlFor="reg-mobile">
                    Mobile Number
                  </label>
                  <input
                    id="reg-mobile"
                    type="tel"
                    required
                    value={regMobile}
                    onChange={(e) => setRegMobile(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1" htmlFor="reg-email">
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="alex@domain.com"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1" htmlFor="reg-pass">
                    Password (min 8 chars)
                  </label>
                  <input
                    id="reg-pass"
                    type="password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1" htmlFor="reg-confirm">
                    Confirm Password
                  </label>
                  <input
                    id="reg-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-subtle)] bg-[var(--bg-card)] text-emerald-600 focus:ring-emerald-500"
                />
                <span>{settings.cms.terms_label}</span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-3 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{loading ? 'Creating Account…' : settings.cms.register_btn_label}</span>
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgot} className="space-y-5">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">Reset account password</h2>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Enter your registered mobile number to dispatch reset verification to your email.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5" htmlFor="forgot-mobile">
                  Registered Mobile Number
                </label>
                <input
                  id="forgot-mobile"
                  type="tel"
                  required
                  value={forgotMobile}
                  onChange={(e) => setForgotMobile(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                  }}
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Back to Login
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
                >
                  {loading ? 'Sending…' : 'Send Reset Notice'}
                </button>
              </div>
            </form>
          )}

          <div className="mt-8 pt-5 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Encrypted Session · Role-Isolated Access</span>
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="text-[var(--text-secondary)] hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
            >
              Administrator Portal →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
