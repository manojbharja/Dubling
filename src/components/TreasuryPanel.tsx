import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Pencil,
  QrCode,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ApiError, api, formatCurrency } from '../lib/api';
import type {
  DepositRecord,
  FeeRequest,
  PaymentMethod,
  PublicSettings,
  SiteCmsContent,
  User,
  WithdrawalRecord,
} from '../types';

interface Props {
  user: User;
  settings: PublicSettings;
  cms: SiteCmsContent;
  initialTab?: 'deposit' | 'withdrawal';
  onTabChange?: (tab: 'deposit' | 'withdrawal') => void;
  availableBalance: number;
  onRefreshDashboard: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const DEPOSIT_PRESETS = [500, 2500, 10000, 50000];

export function TreasuryPanel({
  user,
  settings,
  cms,
  initialTab = 'deposit',
  availableBalance,
  onRefreshDashboard,
  notify,
}: Props) {
  const [tab, setTab] = useState<'deposit' | 'withdrawal'>(initialTab);
  const [depositMethods, setDepositMethods] = useState<PaymentMethod[]>([]);
  const [withdrawalMethods, setWithdrawalMethods] = useState<PaymentMethod[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [feeRequests, setFeeRequests] = useState<FeeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Server-driven withdrawal compliance & fee gates
  const [kycStatus, setKycStatus] = useState<User['kyc_status']>(user.kyc_status);
  const [wdFeeStatus, setWdFeeStatus] = useState<NonNullable<User['withdrawal_fee_status']>>(
    user.withdrawal_fee_status || 'none',
  );
  const [ekycCharge, setEkycCharge] = useState<number>(settings.ekyc_charge_amount ?? 499);
  const [wdCharge, setWdCharge] = useState<number>(settings.withdrawal_charge_amount ?? 250);

  // Deposit form state
  const [depMethodId, setDepMethodId] = useState<number>(0);
  const [depAmount, setDepAmount] = useState<string>('');
  const [depNote, setDepNote] = useState<string>('');
  const [generatedRef, setGeneratedRef] = useState<string | null>(null);
  const [showQr, setShowQr] = useState<boolean>(true);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Withdrawal form state (persisted payout account details)
  const initialHasSavedBank = Boolean(
    user.saved_bank_name && user.saved_account_holder && user.saved_account_number,
  );
  const [wdMethodId, setWdMethodId] = useState<number>(user.saved_payout_method_id || 0);
  const [wdAmount, setWdAmount] = useState<string>('');
  const [bankName, setBankName] = useState<string>(user.saved_bank_name || '');
  const [holderName, setHolderName] = useState<string>(user.saved_account_holder || '');
  const [accountNumber, setAccountNumber] = useState<string>(user.saved_account_number || '');
  const [routingCode, setRoutingCode] = useState<string>(user.saved_routing_ifsc || '');
  const [hasSavedBank, setHasSavedBank] = useState<boolean>(initialHasSavedBank);
  const [editingBank, setEditingBank] = useState<boolean>(!initialHasSavedBank);
  const [savingBank, setSavingBank] = useState<boolean>(false);
  const [wdErrorBanner, setWdErrorBanner] = useState<string | null>(null);

  // Pre-withdrawal e-KYC Form + Fee Modal
  const [kycModalOpen, setKycModalOpen] = useState(false);
  const [kycDocType, setKycDocType] = useState<'national_id' | 'passport' | 'drivers_license'>('national_id');
  const [kycDocNumber, setKycDocNumber] = useState('');
  const [kycLegalName, setKycLegalName] = useState(user.full_name || '');
  const [kycCountry, setKycCountry] = useState('India');
  const [kycPayMethodId, setKycPayMethodId] = useState<number>(0);
  const [kycPayRef, setKycPayRef] = useState('');
  const [kycQrUrl, setKycQrUrl] = useState('');
  const [kycSubmitting, setKycSubmitting] = useState(false);

  // Post-KYC Withdrawal Charge Error + Fee Modal
  const [wdChargeModalOpen, setWdChargeModalOpen] = useState(false);
  const [wdChargePayMethodId, setWdChargePayMethodId] = useState<number>(0);
  const [wdChargePayRef, setWdChargePayRef] = useState('');
  const [wdChargeQrUrl, setWdChargeQrUrl] = useState('');
  const [wdChargeSubmitting, setWdChargeSubmitting] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setKycStatus(user.kyc_status);
    setWdFeeStatus(user.withdrawal_fee_status || 'none');
    if (user.saved_bank_name && user.saved_account_holder && user.saved_account_number) {
      setHasSavedBank(true);
      if (!editingBank) {
        setBankName(user.saved_bank_name);
        setHolderName(user.saved_account_holder);
        setAccountNumber(user.saved_account_number);
        setRoutingCode(user.saved_routing_ifsc || '');
        if (user.saved_payout_method_id) {
          setWdMethodId(user.saved_payout_method_id);
        }
      }
    }
  }, [
    user.kyc_status,
    user.withdrawal_fee_status,
    user.saved_payout_method_id,
    user.saved_bank_name,
    user.saved_account_holder,
    user.saved_account_number,
    user.saved_routing_ifsc,
    editingBank,
  ]);

  // Close open fee/e-KYC modals on Back button before leaving tab
  useEffect(() => {
    const onPop = () => {
      if (window.history.state?.modal !== 'ekyc') {
        setKycModalOpen(false);
      }
      if (window.history.state?.modal !== 'wdcharge') {
        setWdChargeModalOpen(false);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openModalWithHistory = (modalName: 'ekyc' | 'wdcharge') => {
    window.history.pushState({ ...(window.history.state || {}), modal: modalName }, '', window.location.href);
    if (modalName === 'ekyc') setKycModalOpen(true);
    else setWdChargeModalOpen(true);
  };

  const closeModalWithHistory = (modalName: 'ekyc' | 'wdcharge') => {
    if (window.history.state?.modal === modalName) {
      window.history.back();
    } else {
      if (modalName === 'ekyc') setKycModalOpen(false);
      else setWdChargeModalOpen(false);
    }
  };

  const loadTreasury = async () => {
    setLoading(true);
    try {
      const [depRes, wdRes] = await Promise.all([
        api.get<{ payment_methods: PaymentMethod[]; deposits: DepositRecord[] }>('/api/deposits'),
        api.get<{
          payment_methods: PaymentMethod[];
          deposit_methods?: PaymentMethod[];
          withdrawals: WithdrawalRecord[];
          fee_requests?: FeeRequest[];
          kyc_status?: User['kyc_status'];
          withdrawal_fee_status?: User['withdrawal_fee_status'];
          ekyc_charge_amount?: number;
          withdrawal_charge_amount?: number;
          saved_bank?: {
            payment_method_id: number | null;
            bank_name: string;
            account_holder_name: string;
            account_number_or_address: string;
            routing_or_ifsc: string;
          };
        }>('/api/withdrawals'),
      ]);
      const depList = wdRes.deposit_methods?.length ? wdRes.deposit_methods : depRes.payment_methods;
      setDepositMethods(depList);
      setDeposits(depRes.deposits);
      if (depList.length > 0) {
        if (depMethodId === 0) setDepMethodId(depList[0].id);
        if (kycPayMethodId === 0) setKycPayMethodId(depList[0].id);
        if (wdChargePayMethodId === 0) setWdChargePayMethodId(depList[0].id);
      }
      setWithdrawalMethods(wdRes.payment_methods);
      setWithdrawals(wdRes.withdrawals);
      setFeeRequests(wdRes.fee_requests || []);
      if (wdRes.kyc_status) setKycStatus(wdRes.kyc_status);
      if (wdRes.withdrawal_fee_status) setWdFeeStatus(wdRes.withdrawal_fee_status);
      if (typeof wdRes.ekyc_charge_amount === 'number') setEkycCharge(wdRes.ekyc_charge_amount);
      if (typeof wdRes.withdrawal_charge_amount === 'number') setWdCharge(wdRes.withdrawal_charge_amount);
      const sb = wdRes.saved_bank;
      if (sb && sb.bank_name && sb.account_holder_name && sb.account_number_or_address) {
        setHasSavedBank(true);
        setBankName((prev) => prev || sb.bank_name);
        setHolderName((prev) => prev || sb.account_holder_name);
        setAccountNumber((prev) => prev || sb.account_number_or_address);
        setRoutingCode((prev) => prev || sb.routing_or_ifsc || '');
        if (sb.payment_method_id && wdMethodId === 0) {
          setWdMethodId(sb.payment_method_id);
        } else if (wdRes.payment_methods.length > 0 && wdMethodId === 0) {
          setWdMethodId(wdRes.payment_methods[0].id);
        }
        setEditingBank(false);
      } else if (wdRes.payment_methods.length > 0 && wdMethodId === 0) {
        setWdMethodId(wdRes.payment_methods[0].id);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load INR treasury data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTreasury();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedDepMethod = depositMethods.find((m) => m.id === depMethodId);
  const selectedWdMethod = withdrawalMethods.find((m) => m.id === wdMethodId);
  const selectedKycMethod = depositMethods.find((m) => m.id === kycPayMethodId);
  const selectedWdChargeMethod = depositMethods.find((m) => m.id === wdChargePayMethodId);

  const buildMethodQr = async (method: PaymentMethod | undefined, amountNum: number, noteTag: string) => {
    if (!method) return '';
    if (method.qr_image_url && method.qr_image_url.trim()) {
      return method.qr_image_url.trim();
    }
    const isUpi = method.method_type === 'upi' || method.account_identifier.includes('@');
    let payload = method.account_identifier;
    if (isUpi) {
      const params = new URLSearchParams({
        pa: method.account_identifier,
        pn: method.account_holder || 'Merchant',
        cu: 'INR',
      });
      if (Number.isFinite(amountNum) && amountNum > 0) {
        params.set('am', amountNum.toFixed(2));
      }
      if (noteTag) {
        params.set('tn', noteTag);
      }
      payload = `upi://pay?${params.toString()}`;
    } else if (Number.isFinite(amountNum) && amountNum > 0) {
      payload = `${method.name}\nAccount: ${method.account_identifier}\nHolder: ${method.account_holder}\nAmount: INR ${amountNum.toFixed(2)}`;
    }
    return QRCode.toDataURL(payload, {
      width: 220,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
  };

  // Deposit QR
  useEffect(() => {
    let active = true;
    if (!selectedDepMethod || !showQr) {
      setQrDataUrl('');
      return;
    }
    buildMethodQr(selectedDepMethod, Number(depAmount), generatedRef ? `Deposit ${generatedRef}` : '')
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [selectedDepMethod, depAmount, generatedRef, showQr]);

  // e-KYC Charge QR
  useEffect(() => {
    let active = true;
    if (!kycModalOpen || !selectedKycMethod || ekycCharge <= 0) {
      setKycQrUrl('');
      return;
    }
    buildMethodQr(selectedKycMethod, ekycCharge, 'e-KYC Verification Fee')
      .then((url) => {
        if (active) setKycQrUrl(url);
      })
      .catch(() => {
        if (active) setKycQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [kycModalOpen, selectedKycMethod, ekycCharge]);

  // Withdrawal Charge QR
  useEffect(() => {
    let active = true;
    if (!wdChargeModalOpen || !selectedWdChargeMethod || wdCharge <= 0) {
      setWdChargeQrUrl('');
      return;
    }
    buildMethodQr(selectedWdChargeMethod, wdCharge, 'Withdrawal Processing Charge')
      .then((url) => {
        if (active) setWdChargeQrUrl(url);
      })
      .catch(() => {
        if (active) setWdChargeQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [wdChargeModalOpen, selectedWdChargeMethod, wdCharge]);

  const handleSaveBankDetails = async () => {
    if (!bankName.trim() || !holderName.trim() || !accountNumber.trim()) {
      notify('error', 'Please enter Bank Name, Account Holder Name, and Account No. / UPI ID.');
      return;
    }
    setSavingBank(true);
    try {
      await api.post('/api/withdrawals/save-bank-details', {
        payment_method_id: wdMethodId,
        bank_name: bankName.trim(),
        account_holder_name: holderName.trim(),
        account_number_or_address: accountNumber.trim(),
        routing_or_ifsc: routingCode.trim(),
      });
      setHasSavedBank(true);
      setEditingBank(false);
      notify('success', 'Withdrawal account details saved for future payouts.');
      await loadTreasury();
      onRefreshDashboard();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save account details.');
    } finally {
      setSavingBank(false);
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post<{ payment_reference: string; message: string }>('/api/deposits', {
        payment_method_id: depMethodId,
        amount: Number(depAmount),
        payer_note: depNote,
      });
      setGeneratedRef(res.payment_reference);
      setDepAmount('');
      setDepNote('');
      notify('success', res.message);
      await loadTreasury();
      onRefreshDashboard();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'INR deposit submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdErrorBanner(null);

    if (!bankName.trim() || !holderName.trim() || !accountNumber.trim()) {
      notify('error', 'Please fill your Bank Name, Account Holder Name, and Account No. / UPI ID first.');
      return;
    }

    // GATE 1: Pre-Withdrawal e-KYC Form + Admin-configured e-KYC Charge
    if (kycStatus !== 'verified') {
      try {
        await api.post('/api/withdrawals/save-bank-details', {
          payment_method_id: wdMethodId,
          bank_name: bankName.trim(),
          account_holder_name: holderName.trim(),
          account_number_or_address: accountNumber.trim(),
          routing_or_ifsc: routingCode.trim(),
        });
        setHasSavedBank(true);
        setEditingBank(false);
        onRefreshDashboard();
      } catch {
        // Proceed cleanly to e-KYC modal; ekyc-submit also saves bank details
      }
      if (!kycLegalName.trim()) {
        setKycLegalName(holderName.trim() || user.full_name || '');
      }
      openModalWithHistory('ekyc');
      if (kycStatus === 'pending') {
        notify('info', 'Your bank details are saved and e-KYC fee payment is pending Admin approval.');
      } else {
        notify('info', 'Bank details saved. Complete e-KYC verification & charge payment before withdrawing.');
      }
      return;
    }

    const numericAmt = Number(wdAmount);
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      notify('error', 'Please select or enter a valid Withdrawal Amount (INR ₹).');
      return;
    }

    // GATE 2: Post-KYC Withdrawal Charge Error Gate
    if (wdCharge > 0 && wdFeeStatus !== 'approved') {
      const msg = `Withdrawal Charge Error: ₹${wdCharge.toLocaleString('en-IN')} Withdrawal Charge must be paid and approved by Admin before your withdrawal can proceed.`;
      setWdErrorBanner(msg);
      openModalWithHistory('wdcharge');
      notify('error', msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post<{ reference_code: string; message: string }>('/api/withdrawals', {
        payment_method_id: wdMethodId,
        amount: numericAmt,
        bank_name: bankName.trim(),
        account_holder_name: holderName.trim(),
        account_number_or_address: accountNumber.trim(),
        routing_or_ifsc: routingCode.trim(),
      });
      setWdAmount('');
      setHasSavedBank(true);
      setEditingBank(false);
      setWdErrorBanner(null);
      notify('success', `${res.reference_code}: ${res.message}`);
      await loadTreasury();
      onRefreshDashboard();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EKYC_REQUIRED') {
        openModalWithHistory('ekyc');
        notify('error', err.message);
      } else if (err instanceof ApiError && err.code === 'WITHDRAWAL_CHARGE_REQUIRED') {
        setWdErrorBanner(err.message);
        openModalWithHistory('wdcharge');
        notify('error', err.message);
      } else {
        const msg = err instanceof Error ? err.message : 'INR withdrawal submission failed.';
        setWdErrorBanner(msg);
        notify('error', msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleEkycFeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycSubmitting(true);
    try {
      const res = await api.post<{ message: string; payment_reference: string }>('/api/withdrawals/ekyc-submit', {
        document_type: kycDocType,
        document_number: kycDocNumber,
        full_legal_name: kycLegalName,
        country: kycCountry,
        payment_method_id: kycPayMethodId,
        payer_note: kycPayRef,
        payout_method_id: wdMethodId,
        bank_name: bankName.trim(),
        account_holder_name: holderName.trim(),
        account_number_or_address: accountNumber.trim(),
        routing_or_ifsc: routingCode.trim(),
      });
      if (bankName.trim() && holderName.trim() && accountNumber.trim()) {
        setHasSavedBank(true);
        setEditingBank(false);
      }
      notify('success', `${res.payment_reference}: ${res.message}`);
      setKycPayRef('');
      await loadTreasury();
      onRefreshDashboard();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'e-KYC submission failed.');
    } finally {
      setKycSubmitting(false);
    }
  };

  const handleWdChargeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdChargeSubmitting(true);
    try {
      const res = await api.post<{ message: string; payment_reference: string }>('/api/withdrawals/charge-submit', {
        payment_method_id: wdChargePayMethodId,
        payer_note: wdChargePayRef,
      });
      notify('success', `${res.payment_reference}: ${res.message}`);
      setWdChargePayRef('');
      await loadTreasury();
      onRefreshDashboard();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Withdrawal Charge submission failed.');
    } finally {
      setWdChargeSubmitting(false);
    }
  };

  const copyRef = (text: string) => {
    navigator.clipboard?.writeText(text);
    notify('info', 'Copied to clipboard.');
  };

  const renderStatus = (status: 'pending' | 'approved' | 'rejected') => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Approved
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
          <XCircle className="h-3.5 w-3.5" />
          Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
        <Clock className="h-3.5 w-3.5" />
        Pending Review
      </span>
    );
  };

  const latestEkycReq = feeRequests.find((f) => f.fee_type === 'ekyc_charge');
  const latestWdChargeReq = feeRequests.find((f) => f.fee_type === 'withdrawal_charge');
  const latestRejectedWithdrawal = withdrawals.find((w) => w.status === 'rejected' && w.admin_note);

  return (
    <div className="space-y-6">
      {/* Dedicated Single-Mode Header (Deposit page shows Deposit only; Withdrawal page shows Withdrawal only) */}
      {tab === 'deposit' ? (
        <div className="flex items-center justify-between p-5 rounded-xl border border-emerald-500/45 bg-emerald-50 dark:bg-gradient-to-br dark:from-emerald-950/60 dark:to-[#0B1221] text-[var(--text-primary)]">
          <div>
            <span className="block font-display text-lg font-semibold text-[var(--text-primary)]">
              {cms.deposit_tab_title}
            </span>
            <span className="mt-1 block text-xs text-[var(--text-secondary)]">{cms.deposit_tab_subtitle}</span>
          </div>
          <div className="p-3 rounded-lg bg-emerald-600 text-white shrink-0">
            <ArrowDownLeft className="h-5 w-5" />
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between p-5 rounded-xl border border-amber-500/45 bg-amber-50 dark:bg-gradient-to-br dark:from-amber-950/35 dark:to-[#0B1221] text-[var(--text-primary)]">
          <div>
            <span className="block font-display text-lg font-semibold text-[var(--text-primary)]">
              {cms.withdraw_tab_title}
            </span>
            <span className="mt-1 block text-xs text-[var(--text-secondary)]">
              {cms.wallet_label}:{' '}
              <strong className="font-mono text-[var(--accent-gold)]">{formatCurrency(availableBalance)}</strong>
            </span>
          </div>
          <div className="p-3 rounded-lg bg-amber-600 text-white shrink-0">
            <ArrowUpRight className="h-5 w-5" />
          </div>
        </div>
      )}

      {tab === 'deposit' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleDepositSubmit}
            className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-alt)] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">{cms.deposit_form_title}</h3>
              <span className="text-xs font-mono font-semibold text-[var(--accent-gold)]">INR ₹</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{cms.deposit_form_desc}</p>

            {generatedRef && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-1.5">
                <span className="block text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Active Payment Reference Generated
                </span>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-base font-semibold text-[var(--text-primary)]">{generatedRef}</code>
                  <button
                    type="button"
                    onClick={() => copyRef(generatedRef)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </button>
                </div>
                <span className="block text-xs text-[var(--text-secondary)]">
                  Status: Pending Verification by Treasury
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Approved INR Payment Method
              </label>
              <select
                value={depMethodId}
                onChange={(e) => setDepMethodId(Number(e.target.value))}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
              >
                {depositMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {selectedDepMethod && (
              <div className="rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] p-4 space-y-3 text-xs">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Beneficiary</span>
                  <span className="text-[var(--text-primary)] font-medium">{selectedDepMethod.account_holder}</span>
                </div>
                <div className="flex justify-between items-center gap-2 text-[var(--text-secondary)]">
                  <span>UPI / Account</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[var(--accent-gold)] font-mono text-right break-all">
                      {selectedDepMethod.account_identifier}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyRef(selectedDepMethod.account_identifier)}
                      className="p-1 rounded border border-[var(--border-subtle)] hover:border-emerald-500/50 text-[var(--text-secondary)] hover:text-emerald-500 shrink-0 cursor-pointer"
                      title="Copy Payment ID"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>INR Limits</span>
                  <span className="text-[var(--text-primary)] font-mono">
                    {formatCurrency(selectedDepMethod.min_amount)} – {formatCurrency(selectedDepMethod.max_amount)}
                  </span>
                </div>

                {/* Scan & Pay QR Code Section */}
                <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <QrCode className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Scan &amp; Pay QR Code
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowQr((prev) => !prev)}
                      className="px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[11px] font-medium text-[var(--text-primary)] hover:border-emerald-500/60 cursor-pointer"
                    >
                      {showQr ? 'Hide QR' : 'Show QR Code'}
                    </button>
                  </div>

                  {showQr && qrDataUrl && (
                    <div className="flex flex-col items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 text-center">
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
                        <img
                          src={qrDataUrl}
                          alt={`QR code for ${selectedDepMethod.name}`}
                          className="w-40 h-40 sm:w-44 sm:h-44 object-contain"
                        />
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                        {selectedDepMethod.qr_image_url
                          ? `Scan with PhonePe, GPay, Paytm or BHIM (${selectedDepMethod.account_holder})`
                          : Number(depAmount) > 0
                            ? `Dynamic QR pre-filled for ${formatCurrency(Number(depAmount))}`
                            : 'Enter INR amount below to embed amount into QR, or scan to pay'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <a
                          href={qrDataUrl}
                          download={`deposit-qr-${selectedDepMethod.id}.png`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[11px] font-medium text-[var(--text-primary)] hover:border-emerald-500/60"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download QR
                        </a>
                        <button
                          type="button"
                          onClick={() => copyRef(selectedDepMethod.account_identifier)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[11px] font-medium text-[var(--text-primary)] hover:border-emerald-500/60 cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy ID
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <p className="pt-2 border-t border-[var(--border-subtle)] text-[var(--text-secondary)] leading-relaxed">
                  {selectedDepMethod.instructions}
                </p>
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="dep-amount">
                  Deposit Amount (INR ₹)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DEPOSIT_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setDepAmount(String(amt))}
                      className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[11px] font-mono text-[var(--text-secondary)] hover:border-emerald-500/60 hover:text-emerald-600 dark:hover:text-emerald-300 cursor-pointer"
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="dep-amount"
                type="number"
                step="0.01"
                min={selectedDepMethod?.min_amount ?? 1}
                max={selectedDepMethod?.max_amount ?? 50000000}
                required
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                placeholder="5000.00"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm font-mono text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5" htmlFor="dep-note">
                12-Digit UTR / Bank Reference (Recommended)
              </label>
              <input
                id="dep-note"
                type="text"
                value={depNote}
                onChange={(e) => setDepNote(e.target.value)}
                placeholder="e.g. UTR 412985021944"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || depositMethods.length === 0}
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-3 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {submitting ? 'Generating Reference…' : cms.deposit_btn_label}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-alt)] overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {cms.deposit_history_title}
              </h3>
              <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">
                {deposits.length} records
              </span>
            </div>
            {loading ? (
              <div className="p-6 text-sm text-[var(--text-secondary)]">Loading deposit ledger…</div>
            ) : deposits.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--text-secondary)]">
                No INR deposits submitted yet. Scan the QR code or generate a payment reference on the left to begin.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Reference</th>
                      <th className="py-3 px-4 font-medium">Method</th>
                      <th className="py-3 px-4 font-medium text-right">Amount (INR)</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {deposits.map((d) => (
                      <tr key={d.id} className="hover:bg-black/5 dark:hover:bg-white/5">
                        <td className="py-3 px-4 font-mono text-[var(--text-primary)]">{d.payment_reference}</td>
                        <td className="py-3 px-4 text-[var(--text-secondary)]">{d.payment_method_name}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[var(--text-primary)]">
                          {formatCurrency(d.amount)}
                        </td>
                        <td className="py-3 px-4">
                          {renderStatus(d.status)}
                          {d.status === 'rejected' && d.admin_note && (
                            <span className="block mt-1 text-[11px] text-red-600 dark:text-red-400">
                              Error: {d.admin_note}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{d.created_at.slice(0, 16)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Withdrawal Verification & Charge Progress + Error Alerts */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                {kycStatus === 'verified' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : kycStatus === 'pending' ? (
                  <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                )}
                <span>
                  <strong className="text-[var(--text-primary)]">Step 1 · e-KYC:</strong>{' '}
                  <span className="capitalize text-[var(--text-secondary)]">
                    {kycStatus === 'verified'
                      ? 'Verified'
                      : kycStatus === 'pending'
                        ? 'Pending Admin Approval'
                        : `Required (Fee ${formatCurrency(ekycCharge)})`}
                  </span>
                </span>
              </div>

              {wdCharge > 0 && (
                <div className="flex items-center gap-2">
                  {wdFeeStatus === 'approved' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : wdFeeStatus === 'pending' ? (
                    <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  )}
                  <span>
                    <strong className="text-[var(--text-primary)]">Step 2 · Withdrawal Charge:</strong>{' '}
                    <span className="capitalize text-[var(--text-secondary)]">
                      {wdFeeStatus === 'approved'
                        ? 'Approved — Ready to Withdraw'
                        : wdFeeStatus === 'pending'
                          ? 'Pending Admin Approval'
                          : `Required (${formatCurrency(wdCharge)})`}
                    </span>
                  </span>
                </div>
              )}
            </div>

            {kycStatus !== 'verified' ? (
              <button
                type="button"
                onClick={() => openModalWithHistory('ekyc')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
              >
                {kycStatus === 'pending' ? 'View e-KYC Status' : 'Open e-KYC Form'}
              </button>
            ) : wdCharge > 0 && wdFeeStatus !== 'approved' ? (
              <button
                type="button"
                onClick={() => openModalWithHistory('wdcharge')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
              >
                {wdFeeStatus === 'pending' ? 'View Charge Status' : `Pay Charge (${formatCurrency(wdCharge)})`}
              </button>
            ) : null}
          </div>

          {wdErrorBanner && (
            <div className="rounded-xl border border-red-500/50 bg-red-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-red-700 dark:text-red-200">
              <div className="flex items-start gap-2.5">
                <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-semibold">Withdrawal Charge / Validation Error</strong>
                  <span>{wdErrorBanner}</span>
                </div>
              </div>
              {kycStatus === 'verified' && wdCharge > 0 && wdFeeStatus !== 'approved' && (
                <button
                  type="button"
                  onClick={() => openModalWithHistory('wdcharge')}
                  className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer shrink-0"
                >
                  Complete Withdrawal Charge ({formatCurrency(wdCharge)})
                </button>
              )}
            </div>
          )}

          {latestRejectedWithdrawal && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-200">
              <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block font-semibold">
                  Latest Withdrawal Rejected ({formatCurrency(latestRejectedWithdrawal.amount)})
                </strong>
                <span>Admin Error Message: {latestRejectedWithdrawal.admin_note}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleWithdrawalSubmit}
              className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-alt)] p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  {cms.withdraw_form_title}
                </h3>
                <span className="text-xs font-mono font-semibold text-[var(--accent-gold)]">INR ₹</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{cms.withdraw_form_desc}</p>

              {hasSavedBank && !editingBank ? (
                <div className="rounded-xl border border-emerald-500/35 bg-[var(--bg-input)] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      <Building2 className="h-4 w-4" />
                      Saved Payout Account
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingBank(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[11px] font-medium text-[var(--text-primary)] hover:border-emerald-500/60 cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      Change Account Details
                    </button>
                  </div>
                  <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Bank / UPI</span>
                      <span className="font-medium text-[var(--text-primary)] text-right">{bankName}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Holder Name</span>
                      <span className="font-medium text-[var(--text-primary)] text-right">{holderName}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">Account / UPI ID</span>
                      <span className="font-mono text-[var(--accent-gold)] text-right break-all">
                        {accountNumber}
                      </span>
                    </div>
                    {routingCode && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">IFSC Code</span>
                        <span className="font-mono text-[var(--text-primary)]">{routingCode}</span>
                      </div>
                    )}
                    {selectedWdMethod && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Payout Rail</span>
                        <span className="text-[var(--text-primary)]">{selectedWdMethod.name}</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)]/60 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {hasSavedBank ? 'Update Payout Account Details' : 'Payout Account Details'}
                    </span>
                    {hasSavedBank && (
                      <button
                        type="button"
                        onClick={() => {
                          setBankName(user.saved_bank_name || bankName);
                          setHolderName(user.saved_account_holder || holderName);
                          setAccountNumber(user.saved_account_number || accountNumber);
                          setRoutingCode(user.saved_routing_ifsc || '');
                          setEditingBank(false);
                        }}
                        className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Payout Rail</label>
                    <select
                      value={wdMethodId}
                      onChange={(e) => setWdMethodId(Number(e.target.value))}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                    >
                      {withdrawalMethods.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Bank Name / UPI App
                    </label>
                    <input
                      type="text"
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="HDFC Bank / ICICI Bank / Google Pay UPI"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Account Holder Name
                    </label>
                    <input
                      type="text"
                      required
                      value={holderName}
                      onChange={(e) => setHolderName(e.target.value)}
                      placeholder="Full legal name matching e-KYC"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                        Bank Account No. / UPI ID
                      </label>
                      <input
                        type="text"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="Acct # or name@upi"
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm font-mono text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">IFSC Code</label>
                      <input
                        type="text"
                        value={routingCode}
                        onChange={(e) => setRoutingCode(e.target.value)}
                        placeholder="HDFC0001234"
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm font-mono text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {(hasSavedBank || kycStatus === 'verified') && (
                    <button
                      type="button"
                      disabled={savingBank}
                      onClick={handleSaveBankDetails}
                      className="w-full rounded-lg border border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                    >
                      {savingBank ? 'Saving Account Details…' : 'Save Account Details'}
                    </button>
                  )}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor="wd-amount">
                    Withdrawal Amount (INR ₹)
                  </label>
                  {availableBalance > 0 && (
                    <button
                      type="button"
                      onClick={() => setWdAmount(String(availableBalance))}
                      className="text-[11px] font-mono text-[var(--accent-gold)] hover:underline cursor-pointer"
                    >
                      Max: {formatCurrency(availableBalance)}
                    </button>
                  )}
                </div>
                <input
                  id="wd-amount"
                  type="number"
                  step="0.01"
                  min={kycStatus === 'verified' ? (selectedWdMethod?.min_amount ?? 1) : undefined}
                  max={
                    kycStatus === 'verified' && availableBalance > 0
                      ? Math.min(availableBalance, selectedWdMethod?.max_amount ?? availableBalance)
                      : undefined
                  }
                  required={kycStatus === 'verified'}
                  value={wdAmount}
                  onChange={(e) => setWdAmount(e.target.value)}
                  placeholder="2500.00"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm font-mono text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {kycStatus === 'verified' && wdCharge > 0 && wdFeeStatus === 'approved' && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Withdrawal Charge approved by Admin. Submit below to finalize withdrawal.</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || (kycStatus === 'verified' && (availableBalance <= 0 || withdrawalMethods.length === 0))}
                className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-3 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Submitting Request…'
                  : kycStatus !== 'verified'
                    ? 'Submit Bank Details & Complete e-KYC'
                    : wdCharge > 0 && wdFeeStatus !== 'approved'
                      ? `Proceed & Verify Withdrawal Charge (${formatCurrency(wdCharge)})`
                      : cms.withdraw_btn_label}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-alt)] overflow-hidden">
              <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {cms.withdraw_history_title}
                </h3>
                <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">
                  {withdrawals.length} records
                </span>
              </div>
              {loading ? (
                <div className="p-6 text-sm text-[var(--text-secondary)]">Loading withdrawal ledger…</div>
              ) : withdrawals.length === 0 ? (
                <div className="p-10 text-center text-sm text-[var(--text-secondary)]">
                  No INR withdrawal requests submitted yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-input)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)]">
                      <tr>
                        <th className="py-3 px-4 font-medium">Bank / UPI</th>
                        <th className="py-3 px-4 font-medium">Rail</th>
                        <th className="py-3 px-4 font-medium text-right">Amount (INR)</th>
                        <th className="py-3 px-4 font-medium">Status &amp; Message</th>
                        <th className="py-3 px-4 font-medium">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {withdrawals.map((w) => (
                        <tr key={w.id} className="hover:bg-black/5 dark:hover:bg-white/5">
                          <td className="py-3 px-4">
                            <span className="block text-[var(--text-primary)] font-medium">{w.bank_name}</span>
                            <span className="block font-mono text-[var(--text-secondary)] truncate max-w-[180px]">
                              {w.account_number_or_address}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-[var(--text-secondary)]">{w.payment_method_name}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[var(--text-primary)]">
                            {formatCurrency(w.amount)}
                          </td>
                          <td className="py-3 px-4">
                            {renderStatus(w.status)}
                            {w.status === 'rejected' && w.admin_note && (
                              <span className="block mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
                                Rejection Error: {w.admin_note}
                              </span>
                            )}
                            {w.status === 'approved' && w.admin_note && (
                              <span className="block mt-1 text-[11px] text-[var(--text-secondary)]">
                                {w.admin_note}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{w.created_at.slice(0, 16)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pre-Withdrawal e-KYC Form + Admin-Set Charge Modal */}
      {kycModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6 space-y-4 my-auto shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <div>
                  <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    Pre-Withdrawal e-KYC Verification
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Complete e-KYC details and e-KYC fee payment before withdrawal submission.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => closeModalWithHistory('ekyc')}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {kycStatus === 'pending' && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                <strong className="block">e-KYC &amp; Fee Payment Pending Admin Approval</strong>
                <span>
                  {latestEkycReq
                    ? `Reference ${latestEkycReq.payment_reference} (${formatCurrency(latestEkycReq.amount)}) is in the Admin queue.`
                    : 'Your e-KYC submission is awaiting Admin review.'}{' '}
                  Once Admin approves it, your KYC will be marked Verified and you can proceed.
                </span>
              </div>
            )}

            {kycStatus === 'rejected' && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-200 space-y-1">
                <strong className="block">e-KYC Rejected by Admin</strong>
                <span>
                  {latestEkycReq?.admin_note || 'Please re-submit valid KYC details and payment reference.'}
                </span>
              </div>
            )}

            <form onSubmit={handleEkycFeeSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Full Legal Name
                  </label>
                  <input
                    type="text"
                    required
                    value={kycLegalName}
                    onChange={(e) => setKycLegalName(e.target.value)}
                    placeholder="Full name as on ID"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Document Type
                  </label>
                  <select
                    value={kycDocType}
                    onChange={(e) => setKycDocType(e.target.value as 'national_id' | 'passport' | 'drivers_license')}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  >
                    <option value="national_id">Aadhaar / PAN Card</option>
                    <option value="passport">Passport</option>
                    <option value="drivers_license">Driving License</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                    Document / ID Number
                  </label>
                  <input
                    type="text"
                    required
                    value={kycDocNumber}
                    onChange={(e) => setKycDocNumber(e.target.value)}
                    placeholder="PAN / Aadhaar / Passport #"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs font-mono text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Country</label>
                  <input
                    type="text"
                    required
                    value={kycCountry}
                    onChange={(e) => setKycCountry(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>
              </div>

              {ekycCharge > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-[var(--bg-input)] p-3.5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-primary)]">Required e-KYC Verification Fee</span>
                    <span className="font-mono text-base font-bold text-[var(--accent-gold)]">
                      {formatCurrency(ekycCharge)}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                      Select Payment Method
                    </label>
                    <select
                      value={kycPayMethodId}
                      onChange={(e) => setKycPayMethodId(Number(e.target.value))}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    >
                      {depositMethods.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.account_identifier})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedKycMethod && kycQrUrl && (
                    <div className="flex flex-col sm:flex-row items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
                      <div className="bg-white p-1.5 rounded-lg border border-slate-200 shrink-0">
                        <img src={kycQrUrl} alt="e-KYC Fee QR" className="w-28 h-28 object-contain" />
                      </div>
                      <div className="space-y-1.5 text-[11px] min-w-0">
                        <div className="font-medium text-[var(--text-primary)]">
                          Scan &amp; Pay {formatCurrency(ekycCharge)}
                        </div>
                        <div className="font-mono text-[var(--accent-gold)] break-all">
                          {selectedKycMethod.account_identifier}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyRef(selectedKycMethod.account_identifier)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                          Copy UPI / Account
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                      Payment UTR / Transaction Reference *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={4}
                      value={kycPayRef}
                      onChange={(e) => setKycPayRef(e.target.value)}
                      placeholder="Enter 12-digit UTR after paying e-KYC charge"
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-mono text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => closeModalWithHistory('ekyc')}
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] py-2.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={kycSubmitting}
                  className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {kycSubmitting ? 'Submitting…' : 'Submit e-KYC & Fee Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Post-KYC Withdrawal Charge Error + Fee Payment Modal */}
      {wdChargeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl border border-red-500/50 bg-[var(--bg-card)] p-5 sm:p-6 space-y-4 my-auto shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0" />
                <div>
                  <h3 className="font-display text-lg font-semibold text-red-600 dark:text-red-400">
                    Withdrawal Charge Required
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pay the Admin-configured Withdrawal Charge to unlock your payout request.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => closeModalWithHistory('wdcharge')}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-200">
              <strong className="block mb-0.5">Withdrawal Charge Error</strong>
              <span>
                You must complete the <strong>{formatCurrency(wdCharge)}</strong> Withdrawal Charge payment and obtain
                Admin approval before your withdrawal of{' '}
                <strong>{wdAmount ? formatCurrency(Number(wdAmount)) : 'your selected amount'}</strong> can proceed.
              </span>
            </div>

            {wdFeeStatus === 'pending' && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                <strong className="block">Withdrawal Charge Pending Admin Approval</strong>
                <span>
                  {latestWdChargeReq
                    ? `Reference ${latestWdChargeReq.payment_reference} (${formatCurrency(latestWdChargeReq.amount)}) was sent to Admin.`
                    : 'Your Withdrawal Charge request is awaiting Admin approval.'}{' '}
                  Once approved, return and click Submit to finalize your withdrawal.
                </span>
              </div>
            )}

            {wdFeeStatus === 'rejected' && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-200">
                <strong className="block">Previous Charge Rejected by Admin</strong>
                <span>{latestWdChargeReq?.admin_note || 'Please submit a valid payment reference.'}</span>
              </div>
            )}

            <form onSubmit={handleWdChargeSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  Payment Method
                </label>
                <select
                  value={wdChargePayMethodId}
                  onChange={(e) => setWdChargePayMethodId(Number(e.target.value))}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {depositMethods.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.account_identifier})
                    </option>
                  ))}
                </select>
              </div>

              {selectedWdChargeMethod && wdChargeQrUrl && (
                <div className="flex flex-col sm:flex-row items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3">
                  <div className="bg-white p-1.5 rounded-lg border border-slate-200 shrink-0">
                    <img src={wdChargeQrUrl} alt="Withdrawal Charge QR" className="w-28 h-28 object-contain" />
                  </div>
                  <div className="space-y-1.5 text-[11px] min-w-0">
                    <div className="font-semibold text-[var(--text-primary)]">
                      Pay Withdrawal Charge: {formatCurrency(wdCharge)}
                    </div>
                    <div className="font-mono text-[var(--accent-gold)] break-all">
                      {selectedWdChargeMethod.account_identifier}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyRef(selectedWdChargeMethod.account_identifier)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      Copy UPI / Account
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  Payment UTR / Reference *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={wdChargePayRef}
                  onChange={(e) => setWdChargePayRef(e.target.value)}
                  placeholder="Enter 12-digit UTR after paying Withdrawal Charge"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-xs font-mono text-[var(--text-primary)]"
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => closeModalWithHistory('wdcharge')}
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] py-2.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={wdChargeSubmitting}
                  className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {wdChargeSubmitting ? 'Submitting…' : `Submit Charge Payment (${formatCurrency(wdCharge)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
