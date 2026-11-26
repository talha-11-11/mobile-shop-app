# Ateeq G Mobiles — Shop Management App
Developed by PokitBio

Suggested GitHub repo name: `mobile-shop-app` (the repo name is not shown anywhere in the app).

Mobile shop app: new & used phone stock by IMEI, accessories & repair parts, buying from suppliers and second-hand phones from customers (with CNIC + seller declaration), sales invoices with old-phone exchange, repair jobs, customer/supplier ledgers, cash/bank/JazzCash/Easypaisa accounts, expenses, reports, and A4/PDF or thermal printing. Works offline and syncs automatically.

## Staff roles
| Role | Can do |
|---|---|
| Owner | Everything, staff logins, shop details, cancel invoices, see profit |
| Manager | Sell, buy (new + used), stock, repairs, ledgers, payments, expenses — no profit figures |
| Accounts | Ledgers, payments, expenses, transfers, deliver repairs, reports with profit, view invoices |
| Repairer | Repair jobs only (create, status, parts used, notes) + view stock |

Permissions are checked on the server, not just hidden in the app.

## Deploy (same as Pak Pure Pani / TradeBook)
1. **Neon** → New Project `mobile-shop-app` → Connect → turn on pooling → copy the connection string.
2. **GitHub** → new repo named `mobile-shop-app` → *Add file → Upload files* → drag in **everything inside** this folder (`package.json`, `server.js`, `README.md`, `public/`) → Commit.
3. **Render** → New → **Web Service** → pick the repo.
   - Runtime: Node · Build: `npm install` · Start: `npm start`
   - Environment variables:
     - `DATABASE_URL` = Neon connection string (paste as-is)
     - `SECRET` = any long random text
     - `OWNER_PIN` = first owner PIN (optional, default `1234`)
     - `SUPPORT_PIN` = optional — creates a `pokitbio` owner login for support
4. Deploy. Log should end with `Ateeq G Mobiles running … using postgres`. Tables are created automatically.
5. Log in as **owner / 1234** (or your OWNER_PIN) → Settings → change PIN, check shop name/address/phone, add staff.
6. **Install on phones & laptops** (works on any screen size):
   - Android: open the link in Chrome → tap the yellow **📲 Install app** button (or Chrome menu ⋮ → *Install app*).
   - iPhone: open in Safari → Share → *Add to Home Screen*.
   - Laptop: Chrome → install icon at the right of the address bar (or the Install button in the app).
   Installed, it opens full-screen from its own icon and works offline.

## Notes
- The database starts **empty**. For a demo, the owner sees a *Load sample data* link on Home (only while the database is empty). Don't use it on the live shop database.
- Records are never deleted; cancelling an invoice/purchase/expense reverses it and keeps it in history.
- Render free plan sleeps after ~15 min idle (first open takes ~30–60 s). Offline work on phones is not affected.
- Printing: tap Print → choose **Save as PDF** for a PDF, or your printer. Thermal 80mm also supported.
