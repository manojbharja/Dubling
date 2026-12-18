import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  Palette,
  Phone,
  Send,
  XCircle,
} from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import { THEME_OPTIONS } from '../lib/theme';
import type { KycSubmission, PublicSettings, ThemeMode, TransactionRecord, User, UserInvestment } from '../types';

interface Props {
  user: User;
  settings: PublicSettings;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  transactions: TransactionRecord[];
  investments: UserInvestment[];
  onRefreshDashboard: () => void;
  onLogout: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ProfilePanel({
  user,
  settings,
  theme,
  onChangeTheme,
  transactions,
  investments,
  onRefreshDashboard,
  onLogout,
  notify,
}: Props) {
  const [kycStatus, setKycStatus] = useState(user.kyc_status);
  const [submissions, setSubmissions] = useState<KycSubmission[]>([]);
  const [docType, setDocType] = useState<'passport' | 'national_id' | 'drivers_license'>('passport');
  const [docNumber, setDocNumber] = useState('');
  const [legalName, setLegalName] = useState(user.full_name);
  const [country, setCountry] = useState('');
  const [submittingKyc, setSubmittingKyc] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const loadKyc = async () => {
    try {
      const res = await api.get<{ kyc_status: User['kyc_status']; submissions: KycSubmission[] }>('/api/kyc');
      setKycStatus(res.kyc_status);
      setSubmissions(res.submissions);
    } catch {
      // ignore initial
    }
  };

  useEffect(() => {
    loadKyc();
  }, []);

  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingKyc(true);
    try {
      const res = await api.post<{ kyc_status: User['kyc_status']; message: string }>('/api/kyc', {
        document_type: docType,
        document_number: docNumber,
        full_legal_name: legalName,
        country,
      });
      setKycStatus(res.kyc_status);
      setDocNumber('');
      notify('success', res.message);
      await loadKyc();
      onRefreshDashboard();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'KYC submission failed.');
    } finally {
      setSubmittingKyc(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPass(true);
    try {
      const res = await api.post<{ message: string }>('/api/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('success', res.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setChangingPass(false);
    }
  };

  const kycIndicator = () => {
    if (kycStatus === 'verified') {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4" />
          Verified
        </span>
      );
    }
    if (kycStatus === 'pending') {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-gold)]">
          <Clock className="h-4 w-4" />
          Pending Review
        </span>
      );
    }
    if (kycStatus === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-red-600 dark:text-red-400">
          <XCircle className="h-4 w-4" />
          Rejected — Resubmit
        </span>
      );
    }
    return <span className="text-sm font-medium text-[var(--text-secondary)]">Unverified</span>;
  };

  return (
    <div className="space-y-6">
      {/* Account Summary & Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">{user.full_name}</h2>
              <span className="text-xs text-[var(--text-secondary)]">
                Client ID #{user.id} · {user.mobile_number} · {user.email}
              </span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] hover:border-red-500/50 hover:text-red-600 dark:hover:text-red-300 px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              {settings.cms.logout_btn_label}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <span className="block text-xs text-[var(--text-secondary)]">Account Balance</span>
              <span className="mt-1 block font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {formatCurrency(user.balance)}
              </span>
            </div>
            <div>
              <span className="block text-xs text-[var(--text-secondary)]">KYC Verification Status</span>
              <div className="mt-1.5">{kycIndicator()}</div>
            </div>
            <div>
              <span className="block text-xs text-[var(--text-secondary)]">Active Mandates</span>
              <span className="mt-1 block font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {investments.filter((i) => i.status === 'active').length}
              </span>
            </div>
          </div>

          {/* Appearance Theme Selector */}
          <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <Palette className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Display Theme
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    theme === opt.id
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-slate-400/50"
                    style={{ backgroundColor: opt.swatchBg }}
                  />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Help & Support Desk Info (Configured by Admin) */}
          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
            <div className="flex flex-wrap items-center gap-5 text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {settings.support_email || 'support@aurelianmarkets.example'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {settings.support_phone || '+91 22 6128 0194'}
              </span>
              <span>Hours: {settings.support_hours || '24×7 VIP Desk (IST)'}</span>
            </div>

            {(() => {
              const rawTg = (settings.support_telegram || 'aurelian_support').trim();
              const cleanTgUser = rawTg
                .replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '')
                .replace(/^@/, '')
                .replace(/[^a-zA-Z0-9_]/g, '');
              const tgHref = cleanTgUser ? `https://t.me/${cleanTgUser}` : '';

              const rawWa = (settings.support_whatsapp || '+912261280194').trim();
              const waDigits = rawWa.replace(/[^\d]/g, '');
              const waHref = waDigits ? `https://wa.me/${waDigits}` : '';

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {tgHref && (
                    <a
                      href={tgHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/15 px-3.5 py-2.5 text-xs transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-1.5 rounded-md bg-sky-500 text-white shrink-0">
                          <Send className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="block font-semibold text-[var(--text-primary)]">Telegram Help Support</span>
                          <span className="block font-mono text-[11px] text-sky-700 dark:text-sky-300 truncate">
                            @{cleanTgUser}
                          </span>
                        </div>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    </a>
                  )}

                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/15 px-3.5 py-2.5 text-xs transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-1.5 rounded-md bg-emerald-600 text-white shrink-0">
                          <MessageCircle className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="block font-semibold text-[var(--text-primary)]">WhatsApp Help Support</span>
                          <span className="block font-mono text-[11px] text-emerald-700 dark:text-emerald-300 truncate">
                            {rawWa}
                          </span>
                        </div>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    </a>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Change Password */}
        <form onSubmit={handlePasswordChange} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-6 space-y-3.5">
          <div className="flex items-center gap-2 text-[var(--text-primary)] font-display font-semibold">
            <KeyRound className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3>{settings.cms.profile_password_title}</h3>
          </div>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 chars)"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={changingPass}
            className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            {changingPass ? 'Updating…' : 'Update Password'}
          </button>
        </form>
      </div>

      {/* KYC Verification Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleKycSubmit} className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-6 space-y-4">
          <div className="flex items-center gap-2 font-display text-base font-semibold text-[var(--text-primary)]">
            <FileCheck2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3>{settings.cms.profile_kyc_title}</h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">{settings.cms.profile_kyc_desc}</p>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Document Type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as 'passport' | 'national_id' | 'drivers_license')}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
            >
              <option value="passport">Passport</option>
              <option value="national_id">National ID / Aadhaar / PAN</option>
              <option value="drivers_license">Driver&apos;s License</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Full Legal Name</label>
            <input
              type="text"
              required
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Document Number</label>
              <input
                type="text"
                required
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="ID / PAN #"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2.5 text-sm font-mono text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Issuing Country</label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="India"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={submittingKyc || kycStatus === 'verified'}
            className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            {kycStatus === 'verified' ? 'Identity Verified' : submittingKyc ? 'Submitting…' : 'Submit KYC Details'}
          </button>
          {submissions.length > 0 && submissions[0].reviewer_note && (
            <p className="text-xs text-[var(--text-secondary)]">Latest compliance note: {submissions[0].reviewer_note}</p>
          )}
        </form>

        {/* Complete Transaction History */}
        <div className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">{settings.cms.profile_tx_title}</h3>
            <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">{transactions.length} entries</span>
          </div>
          {transactions.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-secondary)]">No ledger transactions recorded yet.</div>
          ) : (
            <div className="overflow-x-auto max-h-[380px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-card-alt)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)] sticky top-0">
                  <tr>
                    <th className="py-3 px-4 font-medium">Ref</th>
                    <th className="py-3 px-4 font-medium">Description</th>
                    <th className="py-3 px-4 font-medium text-right">Amount</th>
                    <th className="py-3 px-4 font-medium text-right">Balance After</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {transactions.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-500/5">
                      <td className="py-3 px-4 font-mono text-[var(--text-primary)]">{t.reference_code}</td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">{t.description}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-primary)]">{formatCurrency(t.amount)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {formatCurrency(t.balance_after)}
                      </td>
                      <td className="py-3 px-4 capitalize text-[var(--text-secondary)]">{t.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
