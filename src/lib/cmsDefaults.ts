import type { SiteCmsContent } from '../types';

export const DEFAULT_CMS_CONTENT: SiteCmsContent = {
  brand_tagline: 'Private Wealth · INR Desk',
  vip_badge_text: 'VIP Member Desk',

  auth_eyebrow: 'Private Wealth · INR Custody Desk',
  auth_headline: 'Simple INR trading, live charts, and 30-minute wallet settlements.',
  auth_description:
    'Sign in or create your VIP client account to view live market charts, deposit or withdraw in INR via UPI and bank transfer, and start 30-minute investment cycles.',
  auth_feature_1_label: 'INR Payments',
  auth_feature_1_val: 'UPI · IMPS · RTGS',
  auth_feature_2_label: 'Return Time',
  auth_feature_2_val: '30-Min Auto Wallet',
  auth_feature_3_label: 'Security',
  auth_feature_3_val: 'Encrypted Sessions',
  login_tab_label: 'Client Login',
  login_title: 'Sign in to your account',
  login_subtitle: 'Enter your registered mobile number and password to open your VIP dashboard.',
  login_btn_label: 'Sign In to Dashboard',
  register_tab_label: 'Create Account',
  register_title: 'Open a VIP client account',
  register_subtitle: 'New accounts begin with a ₹0.00 INR balance until a deposit is verified.',
  register_btn_label: 'Create VIP Account',
  terms_label:
    'I accept the platform Terms and Conditions, Risk Disclosures, and manual treasury verification rules.',

  nav_markets: 'Home & Chart',
  nav_treasury: 'Deposit & Withdraw',
  nav_plans: 'VIP Plans',
  nav_profile: 'Profile & KYC',
  wallet_label: 'VIP INR Wallet',
  header_deposit_btn: 'Deposit ₹',

  deposit_cta_title: 'Deposit INR (₹)',
  deposit_cta_subtitle: 'Add money via UPI, IMPS, NEFT or RTGS',
  withdraw_cta_title: 'Withdraw INR (₹)',
  withdraw_cta_subtitle: 'Send balance to your bank account or UPI',
  stat_wallet_label: 'VIP INR Wallet',
  stat_invested_label: 'Running Investments',
  stat_pending_label: 'Pending Deposits',
  stat_kyc_label: 'KYC Status',

  plans_eyebrow: 'VIP 30-Minute Plans',
  plans_title: 'Invest & Return Plans',
  plans_subtitle:
    'Pick a plan below. Your invest amount and return automatically arrive in your INR wallet when the timer finishes.',
  plan_invest_label: 'Invest',
  plan_return_label: 'Return',
  plan_duration_label: 'Time',
  plan_cta_label: 'Invest Now',
  allocations_title: 'Your Active & Settled Plans',

  deposit_tab_title: 'Deposit INR (₹)',
  deposit_tab_subtitle: 'UPI, IMPS, NEFT & RTGS verified treasury rails',
  deposit_form_title: 'Add INR to Wallet',
  deposit_form_desc:
    'Select a payment method, enter your INR amount, and generate your reference ID. Balance updates once treasury verifies your payment.',
  deposit_btn_label: 'Generate Payment Reference',
  deposit_history_title: 'Deposit History',
  withdraw_tab_title: 'Withdraw INR (₹)',
  withdraw_form_title: 'Withdraw INR to Bank / UPI',
  withdraw_form_desc:
    'Enter the amount and your verified bank or UPI details. If rejected, the reserved INR amount is refunded automatically.',
  withdraw_btn_label: 'Submit Withdrawal Request',
  withdraw_history_title: 'Withdrawal History',

  profile_kyc_title: 'Identity Verification (KYC)',
  profile_kyc_desc: 'Submit your government ID details for compliance verification.',
  profile_tx_title: 'Wallet Transaction History',
  profile_password_title: 'Change Password',
  logout_btn_label: 'Logout',
};

export const CMS_FIELD_GROUPS: Array<{
  group: string;
  fields: Array<{ key: keyof SiteCmsContent; label: string; multiline?: boolean }>;
}> = [
  {
    group: 'Brand & Header',
    fields: [
      { key: 'brand_tagline', label: 'Brand Subtitle / Tagline' },
      { key: 'vip_badge_text', label: 'VIP Status Label' },
      { key: 'wallet_label', label: 'Top Wallet Label' },
      { key: 'header_deposit_btn', label: 'Top Header Deposit Button' },
    ],
  },
  {
    group: 'Navigation Labels',
    fields: [
      { key: 'nav_markets', label: 'Tab 1 (Home / Chart)' },
      { key: 'nav_treasury', label: 'Tab 2 (Deposit / Withdraw)' },
      { key: 'nav_plans', label: 'Tab 3 (Investment Plans)' },
      { key: 'nav_profile', label: 'Tab 4 (Profile & KYC)' },
    ],
  },
  {
    group: 'Login & Registration Page',
    fields: [
      { key: 'auth_eyebrow', label: 'Left Panel Kicker' },
      { key: 'auth_headline', label: 'Left Panel Main Headline' },
      { key: 'auth_description', label: 'Left Panel Description', multiline: true },
      { key: 'auth_feature_1_label', label: 'Highlight 1 Title' },
      { key: 'auth_feature_1_val', label: 'Highlight 1 Value' },
      { key: 'auth_feature_2_label', label: 'Highlight 2 Title' },
      { key: 'auth_feature_2_val', label: 'Highlight 2 Value' },
      { key: 'auth_feature_3_label', label: 'Highlight 3 Title' },
      { key: 'auth_feature_3_val', label: 'Highlight 3 Value' },
      { key: 'login_tab_label', label: 'Login Tab Text' },
      { key: 'login_title', label: 'Login Form Heading' },
      { key: 'login_subtitle', label: 'Login Form Subtitle' },
      { key: 'login_btn_label', label: 'Login Button Text' },
      { key: 'register_tab_label', label: 'Register Tab Text' },
      { key: 'register_title', label: 'Register Form Heading' },
      { key: 'register_subtitle', label: 'Register Form Subtitle' },
      { key: 'register_btn_label', label: 'Register Button Text' },
      { key: 'terms_label', label: 'Terms Checkbox Text', multiline: true },
    ],
  },
  {
    group: 'Dashboard Summary & Quick Actions',
    fields: [
      { key: 'deposit_cta_title', label: 'Big Deposit Button Title' },
      { key: 'deposit_cta_subtitle', label: 'Big Deposit Button Subtitle' },
      { key: 'withdraw_cta_title', label: 'Big Withdraw Button Title' },
      { key: 'withdraw_cta_subtitle', label: 'Big Withdraw Button Subtitle' },
      { key: 'stat_wallet_label', label: 'Stat Card 1 Label' },
      { key: 'stat_invested_label', label: 'Stat Card 2 Label' },
      { key: 'stat_pending_label', label: 'Stat Card 3 Label' },
      { key: 'stat_kyc_label', label: 'Stat Card 4 Label' },
    ],
  },
  {
    group: 'Investment Plans Section',
    fields: [
      { key: 'plans_eyebrow', label: 'Plans Kicker Text' },
      { key: 'plans_title', label: 'Plans Section Heading' },
      { key: 'plans_subtitle', label: 'Plans Section Description', multiline: true },
      { key: 'plan_invest_label', label: 'Card "Invest" Label' },
      { key: 'plan_return_label', label: 'Card "Return" Label' },
      { key: 'plan_duration_label', label: 'Card "Time" Label' },
      { key: 'plan_cta_label', label: 'Card Invest Button Text' },
      { key: 'allocations_title', label: 'Active & Settled Table Heading' },
    ],
  },
  {
    group: 'Deposit & Withdrawal Section',
    fields: [
      { key: 'deposit_tab_title', label: 'Deposit Switch Card Title' },
      { key: 'deposit_tab_subtitle', label: 'Deposit Switch Card Subtitle' },
      { key: 'deposit_form_title', label: 'Deposit Form Heading' },
      { key: 'deposit_form_desc', label: 'Deposit Form Description', multiline: true },
      { key: 'deposit_btn_label', label: 'Deposit Submit Button' },
      { key: 'deposit_history_title', label: 'Deposit History Heading' },
      { key: 'withdraw_tab_title', label: 'Withdraw Switch Card Title' },
      { key: 'withdraw_form_title', label: 'Withdraw Form Heading' },
      { key: 'withdraw_form_desc', label: 'Withdraw Form Description', multiline: true },
      { key: 'withdraw_btn_label', label: 'Withdraw Submit Button' },
      { key: 'withdraw_history_title', label: 'Withdraw History Heading' },
    ],
  },
  {
    group: 'Profile & KYC Section',
    fields: [
      { key: 'profile_kyc_title', label: 'KYC Card Heading' },
      { key: 'profile_kyc_desc', label: 'KYC Card Description' },
      { key: 'profile_tx_title', label: 'Transaction History Heading' },
      { key: 'profile_password_title', label: 'Change Password Heading' },
      { key: 'logout_btn_label', label: 'Logout Button Text' },
    ],
  },
];
