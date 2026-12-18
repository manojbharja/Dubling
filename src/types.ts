export type ThemeMode = 'vip_dark' | 'vip_white' | 'royal_emerald';

export interface SiteCmsContent {
  brand_tagline: string;
  vip_badge_text: string;

  // Auth Screen
  auth_eyebrow: string;
  auth_headline: string;
  auth_description: string;
  auth_feature_1_label: string;
  auth_feature_1_val: string;
  auth_feature_2_label: string;
  auth_feature_2_val: string;
  auth_feature_3_label: string;
  auth_feature_3_val: string;
  login_tab_label: string;
  login_title: string;
  login_subtitle: string;
  login_btn_label: string;
  register_tab_label: string;
  register_title: string;
  register_subtitle: string;
  register_btn_label: string;
  terms_label: string;

  // Navigation & Header
  nav_markets: string;
  nav_treasury: string;
  nav_plans: string;
  nav_profile: string;
  wallet_label: string;
  header_deposit_btn: string;

  // Dashboard Actions & Stats
  deposit_cta_title: string;
  deposit_cta_subtitle: string;
  withdraw_cta_title: string;
  withdraw_cta_subtitle: string;
  stat_wallet_label: string;
  stat_invested_label: string;
  stat_pending_label: string;
  stat_kyc_label: string;

  // Investment Plans
  plans_eyebrow: string;
  plans_title: string;
  plans_subtitle: string;
  plan_invest_label: string;
  plan_return_label: string;
  plan_duration_label: string;
  plan_cta_label: string;
  allocations_title: string;

  // Deposit & Withdrawal
  deposit_tab_title: string;
  deposit_tab_subtitle: string;
  deposit_form_title: string;
  deposit_form_desc: string;
  deposit_btn_label: string;
  deposit_history_title: string;
  withdraw_tab_title: string;
  withdraw_form_title: string;
  withdraw_form_desc: string;
  withdraw_btn_label: string;
  withdraw_history_title: string;

  // Profile & KYC
  profile_kyc_title: string;
  profile_kyc_desc: string;
  profile_tx_title: string;
  profile_password_title: string;
  logout_btn_label: string;
}

export interface User {
  id: number;
  full_name: string;
  mobile_number: string;
  email: string;
  balance: number;
  status: 'active' | 'blocked' | 'suspended';
  block_reason?: string | null;
  kyc_status: 'unverified' | 'pending' | 'verified' | 'rejected';
  withdrawal_fee_status?: 'none' | 'pending' | 'approved' | 'rejected';
  saved_payout_method_id?: number | null;
  saved_bank_name?: string;
  saved_account_holder?: string;
  saved_account_number?: string;
  saved_routing_ifsc?: string;
  created_at?: string;
}

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  role: 'super_admin' | 'finance_admin' | 'compliance_admin' | 'support_admin';
}

export interface Banner {
  id: string;
  title: string;
  message: string;
  tone: 'emerald' | 'amber' | 'slate';
  active: boolean;
}

export interface PublicSettings {
  site_name: string;
  logo_url: string;
  chart_data_source: 'binance_public' | 'coingecko_public' | 'demo_simulated' | string;
  default_symbol: string;
  default_theme?: ThemeMode;
  ekyc_charge_amount: number;
  withdrawal_charge_amount: number;
  support_email: string;
  support_phone: string;
  support_telegram?: string;
  support_whatsapp?: string;
  support_hours: string;
  banners: Banner[];
  cms: SiteCmsContent;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketFeed {
  symbol: string;
  interval: string;
  source: string;
  is_simulated: boolean;
  price: number;
  change_pct: number;
  high_24h: number;
  low_24h: number;
  candles: Candle[];
}

export interface InvestmentPlan {
  id: number;
  name: string;
  target_audience: string;
  min_amount: number;
  max_amount: number;
  return_amount: number;
  duration_days: number;
  duration_minutes: number;
  settlement_rate_pct: number;
  risk_level: 'low' | 'moderate' | 'elevated' | 'high';
  risk_disclosure: string;
  return_methodology: string;
  is_active: number;
  sort_order?: number;
}

export interface UserInvestment {
  id: number;
  plan_id: number;
  plan_name: string;
  risk_level: string;
  amount: number;
  status: 'active' | 'matured' | 'cancelled';
  methodology_snapshot: string;
  settlement_rate_pct?: number;
  return_amount?: number;
  started_at: string;
  matures_at: string;
  settled_amount?: number | null;
  settled_at?: string | null;
}

export interface FeeRequest {
  id: number;
  user_id: number;
  user_name?: string;
  mobile_number?: string;
  fee_type: 'ekyc_charge' | 'withdrawal_charge';
  amount: number;
  payment_method_id: number | null;
  payment_method_name?: string;
  payment_reference: string;
  payer_note: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note?: string | null;
  created_at: string;
  reviewed_at?: string | null;
}

export interface PaymentMethod {
  id: number;
  name: string;
  method_type: 'bank_transfer' | 'wire' | 'upi' | 'usdt_trc20' | 'erc20' | 'gateway_pending';
  account_holder: string;
  account_identifier: string;
  qr_image_url?: string;
  instructions: string;
  min_amount: number;
  max_amount: number;
  supports_deposit: number;
  supports_withdrawal: number;
  is_active: number;
}

export interface DepositRecord {
  id: number;
  user_id?: number;
  user_name?: string;
  mobile_number?: string;
  amount: number;
  payment_reference: string;
  payer_note: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note?: string | null;
  payment_method_name: string;
  created_at: string;
  reviewed_at?: string | null;
}

export interface WithdrawalRecord {
  id: number;
  user_id?: number;
  user_name?: string;
  mobile_number?: string;
  amount: number;
  bank_name: string;
  account_holder_name: string;
  account_number_or_address: string;
  routing_or_ifsc: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note?: string | null;
  payment_method_name: string;
  created_at: string;
  reviewed_at?: string | null;
}

export interface TransactionRecord {
  id: number;
  user_id?: number;
  user_name?: string;
  mobile_number?: string;
  type: 'deposit' | 'withdrawal' | 'investment_allocation' | 'investment_settlement' | 'adjustment';
  reference_code: string;
  amount: number;
  balance_before: number;
  balance_after: number;
  status: 'pending' | 'completed' | 'rejected' | 'cancelled';
  description: string;
  created_at: string;
}

export interface KycSubmission {
  id: number;
  user_id?: number;
  user_name?: string;
  mobile_number?: string;
  document_type: 'passport' | 'national_id' | 'drivers_license';
  document_number: string;
  full_legal_name: string;
  country: string;
  submission_note: string;
  status: 'pending' | 'verified' | 'rejected';
  reviewer_note?: string | null;
  created_at: string;
}

export interface AdminLog {
  id: number;
  admin_id: number | null;
  admin_username: string | null;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  ip_address: string;
  created_at: string;
}

export interface AdminOverviewData {
  stats: {
    total_users: number;
    active_users: number;
    total_deposits: number;
    total_withdrawals: number;
    pending_withdrawals: number;
    total_transactions: number;
  };
  users: User[];
  plans: InvestmentPlan[];
  deposits: DepositRecord[];
  withdrawals: WithdrawalRecord[];
  feeRequests: FeeRequest[];
  paymentMethods: PaymentMethod[];
  transactions: TransactionRecord[];
  kyc: KycSubmission[];
  logs: AdminLog[];
  settings: Record<string, string>;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
