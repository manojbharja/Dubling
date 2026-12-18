import { useEffect, useState } from 'react';
import { Clock, TrendingUp, X } from 'lucide-react';
import { api, formatCurrency } from '../lib/api';
import type { InvestmentPlan, SiteCmsContent, UserInvestment } from '../types';

interface Props {
  cms: SiteCmsContent;
  availableBalance: number;
  onRefreshDashboard: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

function parseUtcDate(sqliteOrIso: string): number {
  const normalized = sqliteOrIso.includes('T') ? sqliteOrIso : sqliteOrIso.replace(' ', 'T') + 'Z';
  return Date.parse(normalized);
}

function formatCountdown(maturesAt: string, nowMs: number): { label: string; matured: boolean } {
  const target = parseUtcDate(maturesAt);
  if (Number.isNaN(target)) return { label: '—', matured: false };
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec === 0) return { label: 'Settling…', matured: true };
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    label: `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`,
    matured: false,
  };
}

export function InvestmentPlansPanel({ cms, availableBalance, onRefreshDashboard, notify }: Props) {
  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [investments, setInvestments] = useState<UserInvestment[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState<InvestmentPlan | null>(null);
  const [amount, setAmount] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const loadPlans = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get<{ plans: InvestmentPlan[]; investments: UserInvestment[] }>('/api/investments');
      setPlans(res.plans);
      setInvestments(res.investments);
    } catch (err) {
      if (!silent) {
        notify('error', err instanceof Error ? err.message : 'Unable to load investment plans.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live 1-second timer for 30-minute settlement countdown + auto-sync when matured
  useEffect(() => {
    const hasActive = investments.some((i) => i.status === 'active');
    if (!hasActive) return;

    let syncedAfterZero = false;
    const ticker = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      const due = investments.some((i) => i.status === 'active' && parseUtcDate(i.matures_at) <= now);
      if (due && !syncedAfterZero) {
        syncedAfterZero = true;
        window.setTimeout(() => {
          loadPlans(true);
          onRefreshDashboard();
        }, 1200);
      }
    }, 1000);

    return () => window.clearInterval(ticker);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [investments]);

  useEffect(() => {
    const onPop = () => {
      if (window.history.state?.modal !== 'invest') {
        setSelectedPlan(null);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openInvest = (plan: InvestmentPlan) => {
    window.history.pushState({ ...(window.history.state || {}), modal: 'invest' }, '', window.location.href);
    setSelectedPlan(plan);
    setAmount(String(plan.min_amount));
  };

  const closeInvestModal = () => {
    if (window.history.state?.modal === 'invest') {
      window.history.back();
    } else {
      setSelectedPlan(null);
    }
  };

  const handleInvest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;
    setSubmitting(true);
    try {
      const res = await api.post<{ message: string }>('/api/investments', {
        plan_id: selectedPlan.id,
        amount: Number(amount),
      });
      notify('success', res.message);
      closeInvestModal();
      await loadPlans(true);
      onRefreshDashboard();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Allocation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const riskLabelColor = (risk: string) => {
    if (risk === 'low') return 'text-emerald-600 dark:text-emerald-400';
    if (risk === 'moderate') return 'text-sky-600 dark:text-sky-400';
    if (risk === 'elevated') return 'text-amber-700 dark:text-amber-300';
    return 'text-red-600 dark:text-red-400';
  };

  const getQuickPresets = (plan: InvestmentPlan) => {
    const candidates = [plan.min_amount, plan.min_amount * 2, plan.min_amount * 5];
    const unique = Array.from(new Set(candidates.map((v) => Math.min(plan.max_amount, Math.max(plan.min_amount, v)))));
    return unique;
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <span className="text-xs font-medium tracking-wider uppercase text-[var(--accent-gold)]">
            {cms.plans_eyebrow}
          </span>
          <h2 className="mt-1 font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
            {cms.plans_title}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)] max-w-2xl">{cms.plans_subtitle}</p>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-64 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] animate-pulse" />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-10 text-center text-sm text-[var(--text-secondary)]">
          No active investment plans configured by administration yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {plans.map((plan) => {
            const mins = plan.duration_minutes || 30;
            const rate = Number(plan.settlement_rate_pct || 0);
            const expectedReturn =
              Number(plan.return_amount || 0) > 0
                ? Number(plan.return_amount)
                : plan.min_amount * (1 + rate / 100);
            return (
              <article
                key={plan.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-5 hover:border-amber-500/50 transition-colors"
              >
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <span className={`font-medium capitalize ${riskLabelColor(plan.risk_level)}`}>
                        {plan.risk_level} Risk
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[var(--accent-gold)] font-medium">{mins} Min</span>
                      {plan.target_audience && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{plan.target_audience}</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--text-primary)]">{plan.name}</h3>
                  </div>

                  {/* Simple, crystal-clear Invest / Return / Time strip */}
                  <div className="grid grid-cols-3 gap-2.5 py-3 border-y border-[var(--border-subtle)] text-xs">
                    <div>
                      <span className="block text-[var(--text-secondary)]">{cms.plan_invest_label}</span>
                      <span className="mt-0.5 block font-mono text-sm sm:text-base font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatCurrency(plan.min_amount)}
                      </span>
                      {plan.max_amount > plan.min_amount && (
                        <span className="block text-[10px] font-mono text-[var(--text-muted)] mt-0.5 tabular-nums">
                          Up to {formatCurrency(plan.max_amount)}
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="block text-[var(--text-secondary)]">{cms.plan_return_label}</span>
                      <span className="mt-0.5 block font-mono text-sm sm:text-base font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(expectedReturn)}
                      </span>
                      <span className="block text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80 mt-0.5 tabular-nums">
                        {rate > 0 ? `+${rate}% payout` : 'NAV'}
                      </span>
                    </div>

                    <div>
                      <span className="block text-[var(--text-secondary)]">{cms.plan_duration_label}</span>
                      <span className="mt-0.5 block font-mono text-sm sm:text-base font-semibold text-[var(--accent-gold)] tabular-nums">
                        {mins} Min
                      </span>
                      <span className="block text-[10px] text-[var(--text-muted)] mt-0.5">Auto Wallet</span>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs leading-relaxed">
                    <div>
                      <span className="block font-medium text-[var(--text-primary)]">Return Method</span>
                      <p className="mt-0.5 text-[var(--text-secondary)]">{plan.return_methodology}</p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openInvest(plan)}
                  className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  <TrendingUp className="h-4 w-4" />
                  <span>
                    {cms.plan_cta_label} ({mins}m)
                  </span>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Active & Matured Allocations with Live 30-Min Countdown */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h3 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">{cms.allocations_title}</h3>
          <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">{investments.length} plans</span>
        </div>
        {investments.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
            No active plans yet. Tap {cms.plan_cta_label} on any plan above to start.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-card-alt)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                <tr>
                  <th className="py-3 px-4 font-medium">Plan</th>
                  <th className="py-3 px-4 font-medium text-right">{cms.plan_invest_label}</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">{cms.plan_duration_label} Left</th>
                  <th className="py-3 px-4 font-medium text-right">{cms.plan_return_label}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {investments.map((inv) => {
                  const cd = formatCountdown(inv.matures_at, nowMs);
                  const expectedPayout =
                    inv.return_amount && Number(inv.return_amount) > 0
                      ? Number(inv.return_amount)
                      : inv.amount * (1 + Number(inv.settlement_rate_pct || 0) / 100);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-500/5">
                      <td className="py-3 px-4 font-medium text-[var(--text-primary)]">{inv.plan_name}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-primary)]">
                        {formatCurrency(inv.amount)}
                      </td>
                      <td className="py-3 px-4 capitalize">
                        <span
                          className={
                            inv.status === 'matured'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-[var(--accent-gold)] font-medium'
                          }
                        >
                          {inv.status === 'matured' ? 'Added to Wallet' : 'Running'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {inv.status === 'active' ? (
                          <span className="inline-flex items-center gap-1.5 text-[var(--accent-gold)]">
                            <Clock className="h-3.5 w-3.5" />
                            {cd.label}
                          </span>
                        ) : (
                          <span className="text-[var(--text-secondary)]">
                            {inv.settled_at ? inv.settled_at.slice(0, 16) : inv.matures_at.slice(0, 16)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {inv.settled_amount != null
                          ? formatCurrency(inv.settled_amount)
                          : formatCurrency(expectedPayout)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invest & Return Confirmation Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">{selectedPlan.name}</h3>
                <span className="text-xs text-[var(--text-secondary)]">
                  {selectedPlan.duration_minutes || 30} Minutes · {cms.plan_invest_label}:{' '}
                  {formatCurrency(selectedPlan.min_amount)} – {formatCurrency(selectedPlan.max_amount)}
                </span>
              </div>
              <button
                type="button"
                onClick={closeInvestModal}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleInvest} className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label className="font-medium text-[var(--text-primary)]" htmlFor="inv-amt">
                    {cms.plan_invest_label} Amount (INR ₹)
                  </label>
                  <span className="text-[var(--text-secondary)] font-mono tabular-nums">
                    Wallet: {formatCurrency(availableBalance)}
                  </span>
                </div>
                <input
                  id="inv-amt"
                  type="number"
                  step="0.01"
                  min={selectedPlan.min_amount}
                  max={selectedPlan.max_amount}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm font-mono text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {getQuickPresets(selectedPlan).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(String(preset))}
                      className="px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[11px] font-mono text-[var(--text-secondary)] hover:border-amber-500/60 hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {formatCurrency(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>You {cms.plan_invest_label}</span>
                  <span className="font-mono text-[var(--text-primary)] tabular-nums">
                    {formatCurrency(Number(amount) || 0)}
                  </span>
                </div>
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Wallet {cms.plan_duration_label}</span>
                  <span className="font-mono text-[var(--accent-gold)]">{selectedPlan.duration_minutes || 30} Minutes</span>
                </div>
                <div className="flex justify-between text-[var(--text-primary)] pt-1.5 border-t border-[var(--border-subtle)]">
                  <span>
                    Total {cms.plan_return_label} (+{selectedPlan.settlement_rate_pct || 0}%)
                  </span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatCurrency(
                      Number(selectedPlan.return_amount || 0) > 0 && selectedPlan.min_amount > 0
                        ? Math.abs((Number(amount) || 0) - selectedPlan.min_amount) < 0.01
                          ? Number(selectedPlan.return_amount)
                          : (Number(amount) || 0) * (Number(selectedPlan.return_amount) / selectedPlan.min_amount)
                        : (Number(amount) || 0) * (1 + Number(selectedPlan.settlement_rate_pct || 0) / 100),
                    )}
                  </span>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={closeInvestModal}
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] px-4 py-2.5 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || availableBalance < selectedPlan.min_amount}
                  className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white cursor-pointer"
                >
                  {submitting ? 'Starting…' : `Confirm ${cms.plan_invest_label}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
