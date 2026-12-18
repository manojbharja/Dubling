-- Aurelian Markets - Complete MySQL / MariaDB Schema (cPanel Compatible)
-- Engine: InnoDB | Charset: utf8mb4

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";

CREATE TABLE IF NOT EXISTS `admins` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(64) NOT NULL,
  `email` VARCHAR(160) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('super_admin', 'finance_admin', 'compliance_admin', 'support_admin') NOT NULL DEFAULT 'super_admin',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admins_username` (`username`),
  UNIQUE KEY `uq_admins_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(120) NOT NULL,
  `mobile_number` VARCHAR(32) NOT NULL,
  `email` VARCHAR(160) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `balance` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  `status` ENUM('active', 'blocked', 'suspended') NOT NULL DEFAULT 'active',
  `block_reason` VARCHAR(255) NULL DEFAULT NULL,
  `kyc_status` ENUM('unverified', 'pending', 'verified', 'rejected') NOT NULL DEFAULT 'unverified',
  `withdrawal_fee_status` ENUM('none', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'none',
  `saved_payout_method_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `saved_bank_name` VARCHAR(120) NOT NULL DEFAULT '',
  `saved_account_holder` VARCHAR(120) NOT NULL DEFAULT '',
  `saved_account_number` VARCHAR(190) NOT NULL DEFAULT '',
  `saved_routing_ifsc` VARCHAR(80) NOT NULL DEFAULT '',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_mobile` (`mobile_number`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_status` (`status`),
  KEY `idx_users_kyc_status` (`kyc_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_sessions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `admin_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `session_token_hash` CHAR(64) NOT NULL,
  `csrf_token` CHAR(64) NOT NULL,
  `ip_address` VARCHAR(45) NOT NULL,
  `user_agent` VARCHAR(255) NOT NULL DEFAULT '',
  `remember_me` TINYINT(1) NOT NULL DEFAULT 0,
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_session_token_hash` (`session_token_hash`),
  KEY `idx_user_sessions_user` (`user_id`),
  KEY `idx_user_sessions_admin` (`admin_id`),
  KEY `idx_user_sessions_expires` (`expires_at`),
  CONSTRAINT `fk_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sessions_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `investment_plans` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `target_audience` VARCHAR(120) NOT NULL DEFAULT '',
  `min_amount` DECIMAL(18, 2) NOT NULL,
  `max_amount` DECIMAL(18, 2) NOT NULL,
  `return_amount` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  `duration_days` INT UNSIGNED NOT NULL DEFAULT 1,
  `duration_minutes` INT UNSIGNED NOT NULL DEFAULT 30,
  `settlement_rate_pct` DECIMAL(6, 2) NOT NULL DEFAULT 4.50,
  `risk_level` ENUM('low', 'moderate', 'elevated', 'high') NOT NULL DEFAULT 'moderate',
  `risk_disclosure` TEXT NOT NULL,
  `return_methodology` TEXT NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_plans_active_sort` (`is_active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `investments` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `plan_id` BIGINT UNSIGNED NOT NULL,
  `amount` DECIMAL(18, 2) NOT NULL,
  `status` ENUM('active', 'matured', 'cancelled') NOT NULL DEFAULT 'active',
  `methodology_snapshot` TEXT NOT NULL,
  `settlement_rate_pct` DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
  `return_amount` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  `started_at` DATETIME NOT NULL,
  `matures_at` DATETIME NOT NULL,
  `settled_amount` DECIMAL(18, 2) NULL DEFAULT NULL,
  `settled_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_investments_user` (`user_id`),
  KEY `idx_investments_plan` (`plan_id`),
  KEY `idx_investments_status` (`status`),
  CONSTRAINT `fk_investments_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_investments_plan` FOREIGN KEY (`plan_id`) REFERENCES `investment_plans` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payment_methods` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `method_type` ENUM('bank_transfer', 'wire', 'upi', 'usdt_trc20', 'erc20', 'gateway_pending') NOT NULL DEFAULT 'bank_transfer',
  `account_holder` VARCHAR(120) NOT NULL,
  `account_identifier` VARCHAR(190) NOT NULL,
  `qr_image_url` MEDIUMTEXT NULL,
  `instructions` TEXT NOT NULL,
  `min_amount` DECIMAL(18, 2) NOT NULL DEFAULT 50.00,
  `max_amount` DECIMAL(18, 2) NOT NULL DEFAULT 250000.00,
  `supports_deposit` TINYINT(1) NOT NULL DEFAULT 1,
  `supports_withdrawal` TINYINT(1) NOT NULL DEFAULT 1,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_payment_methods_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `deposits` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `payment_method_id` BIGINT UNSIGNED NOT NULL,
  `amount` DECIMAL(18, 2) NOT NULL,
  `payment_reference` VARCHAR(64) NOT NULL,
  `payer_note` VARCHAR(255) NOT NULL DEFAULT '',
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `admin_note` VARCHAR(255) NULL DEFAULT NULL,
  `reviewed_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `reviewed_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_deposits_reference` (`payment_reference`),
  KEY `idx_deposits_user_status` (`user_id`, `status`),
  KEY `idx_deposits_status` (`status`),
  CONSTRAINT `fk_deposits_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_deposits_method` FOREIGN KEY (`payment_method_id`) REFERENCES `payment_methods` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_deposits_admin` FOREIGN KEY (`reviewed_by`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `withdrawals` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `payment_method_id` BIGINT UNSIGNED NOT NULL,
  `amount` DECIMAL(18, 2) NOT NULL,
  `bank_name` VARCHAR(120) NOT NULL,
  `account_holder_name` VARCHAR(120) NOT NULL,
  `account_number_or_address` VARCHAR(190) NOT NULL,
  `routing_or_ifsc` VARCHAR(80) NOT NULL DEFAULT '',
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `admin_note` VARCHAR(255) NULL DEFAULT NULL,
  `reviewed_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `reviewed_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_withdrawals_user_status` (`user_id`, `status`),
  KEY `idx_withdrawals_status` (`status`),
  CONSTRAINT `fk_withdrawals_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_withdrawals_method` FOREIGN KEY (`payment_method_id`) REFERENCES `payment_methods` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_withdrawals_admin` FOREIGN KEY (`reviewed_by`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `transactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `type` ENUM('deposit', 'withdrawal', 'investment_allocation', 'investment_settlement', 'adjustment') NOT NULL,
  `reference_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `reference_code` VARCHAR(64) NOT NULL,
  `amount` DECIMAL(18, 2) NOT NULL,
  `balance_before` DECIMAL(18, 2) NOT NULL,
  `balance_after` DECIMAL(18, 2) NOT NULL,
  `status` ENUM('pending', 'completed', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
  `description` VARCHAR(255) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_transactions_user_created` (`user_id`, `created_at`),
  KEY `idx_transactions_type_status` (`type`, `status`),
  KEY `idx_transactions_ref` (`reference_code`),
  CONSTRAINT `fk_transactions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `kyc_documents` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `document_type` ENUM('passport', 'national_id', 'drivers_license') NOT NULL,
  `document_number` VARCHAR(80) NOT NULL,
  `full_legal_name` VARCHAR(120) NOT NULL,
  `country` VARCHAR(80) NOT NULL,
  `submission_note` VARCHAR(255) NOT NULL DEFAULT '',
  `status` ENUM('pending', 'verified', 'rejected') NOT NULL DEFAULT 'pending',
  `reviewer_note` VARCHAR(255) NULL DEFAULT NULL,
  `reviewed_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `reviewed_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_kyc_user` (`user_id`),
  KEY `idx_kyc_status` (`status`),
  CONSTRAINT `fk_kyc_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_kyc_admin` FOREIGN KEY (`reviewed_by`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `website_settings` (
  `setting_key` VARCHAR(80) NOT NULL,
  `setting_value` MEDIUMTEXT NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `market_data` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `symbol` VARCHAR(24) NOT NULL,
  `interval_tf` VARCHAR(12) NOT NULL,
  `candle_time` BIGINT UNSIGNED NOT NULL,
  `open_price` DECIMAL(18, 6) NOT NULL,
  `high_price` DECIMAL(18, 6) NOT NULL,
  `low_price` DECIMAL(18, 6) NOT NULL,
  `close_price` DECIMAL(18, 6) NOT NULL,
  `volume` DECIMAL(24, 6) NOT NULL DEFAULT 0.000000,
  `source` VARCHAR(48) NOT NULL,
  `is_simulated` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_market_candle` (`symbol`, `interval_tf`, `candle_time`),
  KEY `idx_market_lookup` (`symbol`, `interval_tf`, `candle_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `action` VARCHAR(80) NOT NULL,
  `target_type` VARCHAR(48) NOT NULL,
  `target_id` VARCHAR(64) NOT NULL DEFAULT '',
  `details` TEXT NOT NULL,
  `ip_address` VARCHAR(45) NOT NULL DEFAULT '',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admin_logs_admin` (`admin_id`),
  KEY `idx_admin_logs_created` (`created_at`),
  CONSTRAINT `fk_admin_logs_admin` FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fee_requests` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `fee_type` ENUM('ekyc_charge', 'withdrawal_charge') NOT NULL,
  `amount` DECIMAL(18, 2) NOT NULL,
  `payment_method_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `payment_reference` VARCHAR(64) NOT NULL,
  `payer_note` VARCHAR(255) NOT NULL DEFAULT '',
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `admin_note` VARCHAR(255) NULL DEFAULT NULL,
  `reviewed_by` BIGINT UNSIGNED NULL DEFAULT NULL,
  `reviewed_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fee_requests_ref` (`payment_reference`),
  KEY `idx_fee_requests_user_status` (`user_id`, `status`),
  CONSTRAINT `fk_fee_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_fee_method` FOREIGN KEY (`payment_method_id`) REFERENCES `payment_methods` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_fee_admin` FOREIGN KEY (`reviewed_by`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default configurable investment plans (editable from Admin Panel)
INSERT INTO `investment_plans` (`name`, `target_audience`, `min_amount`, `max_amount`, `return_amount`, `duration_days`, `duration_minutes`, `settlement_rate_pct`, `risk_level`, `risk_disclosure`, `return_methodology`, `is_active`, `sort_order`) VALUES
('VIP Express Liquid Desk', '30-Min Rapid Settlement', 500.00, 25000.00, 512.50, 1, 30, 2.50, 'low', 'Short-duration intraday liquidity allocation. Settlement depends on market execution conditions and platform reserve policy.', 'Executes 30-minute intraday INR liquidity provisioning; principal plus configured settlement rate credits automatically to wallet upon maturity.', 1, 1),
('Prime Treasury 30M Mandate', 'Balanced 30-Min Cycle', 2500.00, 100000.00, 2600.00, 1, 30, 4.00, 'moderate', 'Subject to short-window spread compression and market volatility. Historical settlement performance does not assure future cycles.', 'Captures short-horizon INR/USDT spread arbitrage over a 30-minute window with automated wallet settlement at cycle close.', 1, 2),
('Executive Momentum Desk', 'Active 30-Min Execution', 10000.00, 250000.00, 10550.00, 1, 30, 5.50, 'moderate', 'Intraday momentum exposure may incur adverse price swings during sudden liquidity events.', 'Applies automated 30-minute breakout and order-book imbalance execution; realized proceeds settle directly into your INR wallet.', 1, 3),
('VIP Digital Arbitrage Sleeve', 'High-Velocity Liquidity', 25000.00, 500000.00, 26750.00, 1, 30, 7.00, 'elevated', 'Carries exchange venue risk, slippage risk, and rapid basis widening during high volatility.', 'Runs delta-hedged cross-venue liquidity arbitrage across 30-minute intervals with instant wallet credit on maturity.', 1, 4),
('Private Wealth Index Desk', 'Extended 60-Min Mandate', 50000.00, 1500000.00, 54750.00, 1, 60, 9.50, 'elevated', 'Larger ticket allocation with extended 60-minute exposure; capital loss is possible during macroeconomic shocks.', 'Allocates across multi-venue index futures and liquidity pools over 60 minutes, settling principal and realized return to wallet.', 1, 5),
('Black-Tier Sovereign Alpha', 'Institutional VIP Desk', 100000.00, 5000000.00, 111000.00, 1, 30, 11.00, 'high', 'High-risk quantitative mandate designed for experienced capital. Drawdowns can occur during sharp market dislocations.', 'High-frequency statistical execution sleeve running 30-minute settlement epochs with automated wallet crediting upon completion.', 1, 6);

-- Seed default approved INR payment methods (editable from Admin Panel)
INSERT INTO `payment_methods` (`name`, `method_type`, `account_holder`, `account_identifier`, `instructions`, `min_amount`, `max_amount`, `supports_deposit`, `supports_withdrawal`, `is_active`) VALUES
('UPI Instant Pay (GPay / PhonePe / Paytm)', 'upi', 'Aurelian Markets Treasury Pvt Ltd', 'aurelian.treasury@icici', 'Pay via any UPI app using the generated Payment Reference in the remarks/note field. Enter your 12-digit UTR number below for instant verification.', 500.00, 100000.00, 1, 1, 1),
('IMPS / NEFT Bank Transfer (INR)', 'bank_transfer', 'Aurelian Markets Custody Pvt Ltd', 'Acct: 918020048192044 · IFSC: UTIB0000412 (Axis Bank)', 'Transfer INR via IMPS or NEFT from your KYC-matched Indian bank account and include your Payment Reference + UTR.', 1000.00, 1000000.00, 1, 1, 1),
('RTGS Corporate Settlement (INR)', 'wire', 'Aurelian Private Wealth Clearing', 'Acct: 000405118923 · IFSC: ICIC0000004 (ICICI Bank)', 'Dedicated high-value RTGS clearing rail for VIP deposits and payouts. Treasury confirmation completes promptly.', 25000.00, 5000000.00, 1, 1, 1);

-- Seed default website settings
INSERT INTO `website_settings` (`setting_key`, `setting_value`) VALUES
('site_name', 'Aurelian Markets VIP'),
('logo_url', '/src/assets/images/brand_emblem_1797569927050.jpg'),
('chart_data_source', 'binance_public'),
('default_symbol', 'BTCUSDT'),
('default_theme', 'vip_dark'),
('ekyc_charge_amount', '499'),
('withdrawal_charge_amount', '250'),
('support_email', 'concierge@aurelianmarkets.example'),
('support_phone', '+91 22 6128 0194'),
('support_telegram', 'aurelian_support'),
('support_whatsapp', '+912261280194'),
('support_hours', '24×7 VIP Treasury Desk (IST)'),
('banners_json', '[{"id":"b1","title":"INR Treasury & 30-Minute Mandate Settlement","message":"All deposits via UPI/IMPS/RTGS are verified by treasury. Matured 30-minute investment allocations settle automatically into your INR wallet.","tone":"emerald","active":true}]');

COMMIT;
