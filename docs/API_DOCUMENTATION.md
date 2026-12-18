# Aurelian Markets — REST API Documentation

All endpoints accept and return `application/json`. Authenticated state-changing requests (`POST`, `PUT`, `DELETE`) verify both the session (`HttpOnly` cookie or `Authorization: Bearer <token>`) and `X-CSRF-Token` + request `Origin`.

## Authentication (`/api/auth/*`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register a user (`full_name`, `mobile_number`, `email`, `password`, `confirm_password`, `terms_accepted`). |
| `POST` | `/api/auth/login` | Sign in (`mobile_number`, `password`, `remember_me`). Sets `HttpOnly` cookie and returns session + CSRF token. |
| `POST` | `/api/auth/forgot-password` | Request password reset notification for a mobile number. |
| `GET` | `/api/auth/me` | Return authenticated user profile and fresh CSRF token. |
| `POST` | `/api/auth/change-password` | Update password (`current_password`, `new_password`, `confirm_password`). |
| `POST` | `/api/auth/logout` | Revoke session token and clear cookie. |

## User Dashboard & Market Data
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/dashboard/public-settings` | Fetch public `site_name`, `logo_url`, `chart_data_source`, support details, and active banners. |
| `GET` | `/api/dashboard/overview` | Fetch user balance, active invested total, pending deposits/withdrawals, transactions, and investments. |
| `GET` | `/api/market?symbol=BTCUSDT&interval=15m` | Fetch OHLCV candlesticks from the configured market data source (or Demo Mode fallback with `is_simulated: true`). |

## Treasury (Deposits & Withdrawals)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/deposits` | List active deposit payment methods and user deposit history. |
| `POST` | `/api/deposits` | Generate a unique `DEP-*` payment reference (`pending` status; credited only upon Admin approval). |
| `GET` | `/api/withdrawals` | List active withdrawal methods and user withdrawal history. |
| `POST` | `/api/withdrawals` | Submit a payout request with bank/wallet details; atomically reserves balance on server. |

## Investment Plans & KYC
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/investments` | List active investment plans and user portfolio allocations. |
| `POST` | `/api/investments` | Allocate balance to an active plan (`plan_id`, `amount`) with server-side min/max and balance checks. |
| `GET` | `/api/kyc` | Fetch user KYC verification status and submissions. |
| `POST` | `/api/kyc` | Submit identity verification document details (`document_type`, `document_number`, `full_legal_name`, `country`). |

## Administration (`/api/admin/*`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/admin/bootstrap-status` | Returns `{ "needs_setup": true }` if no admin exists yet. |
| `POST` | `/api/admin/bootstrap` | One-time endpoint to create the initial `super_admin` account (locks automatically after first admin). |
| `POST` | `/api/admin/login` | Admin login (`username`, `password`). |
| `POST` | `/api/admin/logout` | Revoke admin session. |
| `GET` | `/api/admin/me` | Verify active admin session and role. |
| `GET` | `/api/admin/overview` | Aggregate platform stats, users, plans, deposits, withdrawals, payment methods, transactions, KYC, logs, and settings. |
| `POST` | `/api/admin/save-plan` | Create or update an investment plan. |
| `POST` | `/api/admin/delete-plan` | Delete an investment plan. |
| `POST` | `/api/admin/user-status` | Block, suspend, or reactivate a user with an audit log entry. |
| `POST` | `/api/admin/review-deposit` | Approve (atomically credits balance) or reject a deposit request. |
| `POST` | `/api/admin/review-withdrawal` | Approve or reject (atomically refunds balance) a withdrawal request. |
| `POST` | `/api/admin/review-kyc` | Verify or reject a user KYC submission. |
| `POST` | `/api/admin/save-payment-method` | Create or edit deposit/withdrawal payment methods. |
| `POST` | `/api/admin/save-settings` | Update website name, logo, chart source, banners, and support info. |
