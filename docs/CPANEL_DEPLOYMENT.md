# cPanel Deployment & Default Admin Setup Guide

## 1. Prerequisites
- cPanel hosting with **PHP 8.1+** (`pdo_mysql`, `curl`, `mbstring`, `openssl` enabled)
- **MySQL 8.0+** or **MariaDB 10.5+**
- **HTTPS / SSL** certificate enabled (AutoSSL in cPanel)

## 2. Build the React Frontend
Run locally before uploading:
```bash
npm install
npm run build
```
This outputs static production assets into `dist/`.

## 3. Create the MySQL Database in cPanel
1. Open **cPanel -> MySQL Databases**.
2. Create a database (e.g., `cpaneluser_aurelian`) and a database user with **All Privileges**.
3. Open **phpMyAdmin**, select the new database, click **Import**, and upload `php-backend/database.sql`.

## 4. Upload Files to `public_html`
1. Upload the contents of `dist/` directly into `public_html/`.
2. Upload the `php-backend/` folders into `public_html/api-server/` (or place `config/` and `includes/` one level above `public_html` for extra isolation and update `require_once` paths if desired).
3. Specifically, place `php-backend/api/*.php` inside `public_html/api/`, `php-backend/config/` inside `public_html/config/`, and `php-backend/includes/` inside `public_html/includes/`.
4. Copy `php-backend/.htaccess` into `public_html/config/.htaccess` and `public_html/includes/.htaccess` (or keep `php-backend/.htaccess` at `public_html/api/.htaccess`) to block direct access to `.env`, `.sql`, `config/`, and `includes/`.
5. Copy `php-backend/public_htaccess` to `public_html/.htaccess`.

## 5. Configure Environment Credentials
1. Copy `php-backend/.env.example` to `public_html/.env` (or outside `public_html` and adjust `config.php`).
2. Fill in `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, `APP_URL`, `CORS_ALLOWED_ORIGIN`, and a 64-character random `SESSION_SECRET`.
3. Ensure `.env` permissions are `0600`.

## 6. Create the Default Admin Account
Two secure methods are supported (no default password is ever hardcoded):
- **Browser One-Time Setup**: Visit `https://yourdomain.com/admin`. When the `admins` table is empty, the platform displays the **Initial Administrator Setup** screen. Choose your username, email, and strong password. Once submitted, the setup lock engages permanently.
- **cPanel Terminal / SSH**: Run:
  ```bash
  php setup_admin.php superadmin admin@yourdomain.com
  ```
  and enter your password interactively.

## 7. Production Checklist
- Verify `https://yourdomain.com/api/dashboard/public-settings` returns JSON settings.
- Sign into `/admin`, confirm **Chart Data Source**, **Payment Methods**, and **Website Settings**.
- Verify SSL redirect is active in cPanel so session cookies transmit with `Secure; HttpOnly`.
