# PokitBio Mobile Shop Management
Developed by PokitBio

For mobile shops that **repair phones** and **sell spare parts wholesale and retail**, along with new and used phones and accessories. Works on phones and laptops, can be installed from Chrome, and works offline (it syncs when the internet comes back).

GitHub repo: `talha-11-11/mobile-shop-app`

## What it does
- **Spare parts catalog:** categories (LCD/screen, battery, charging port, back glass, camera, speaker, IC, tools…), part code/SKU, the models each part fits, a **retail and a wholesale price**, and low-stock alerts. Search by part name, code or phone model.
- **Wholesale selling:** mark a customer as *Wholesale (dealer / technician / shop)* and their invoices automatically use wholesale prices. You can switch between retail and wholesale prices on any sale. Dealers can buy on credit, which goes to their ledger.
- **Price list PDF:** a wholesale or retail price list by category to send to dealers, or copied as text for WhatsApp.
- **Returns and faulty parts:**
  - Customer returns (load from the invoice): good items go back to stock, faulty ones go to *Faulty stock*. The value is refunded or credited to the ledger.
  - Return to supplier: send faulty (or good) parts back. The supplier's ledger is adjusted, or record a refund received.
  - Faulty stock: move good → faulty, mark faulty as checked OK, or scrap.
- **Repairs:** job slip, advance, assign a technician, parts used from stock, delivery bill, and a WhatsApp "phone is ready" message.
  - **Technicians** log in and see **My jobs**: *Start work*, *Mark complete* (with a note of what they did) or *Can't fix*.
  - **Comebacks:** if a delivered phone comes back, *Phone came back* reopens the job and sends it back to the technician who fixed it (free under warranty, or with an extra charge). Reports show jobs done, comebacks and comeback % per technician.
- **Phones:** new and used by IMEI, IMEI history, buying used phones with CNIC and seller declaration, exchange (trade-in) on a sale.
- **Ledger** for customers and suppliers, **Accounts** (cash, bank, JazzCash, Easypaisa, expenses, day book), **Reports** (wholesale vs retail sales, returns, faulty stock value, profit).
- **Invoices as PDF:** A4 or 80mm thermal, plus WhatsApp invoice text.

## Staff roles
| Role | Can do |
|---|---|
| Owner | Everything, staff logins, shop details, cancel invoices, see profit |
| Manager | Sell, buy, stock, returns, repairs, ledger, payments, expenses — no profit figures |
| Accounts | Ledger, payments, expenses, transfers, deliver repairs, reports with profit |
| Repairer | Repair jobs only, plus a view of stock |

Permissions are checked on the server.

**Ready-made staff logins:** Settings → *Add ready-made staff logins* creates `manager` (PIN 2222), `accounts` (3333), `repair1` (4444) and `repair2` (5555). Rename them and change the PINs as needed.

## Hosting — PokitBio laptop (Cloudflare Tunnel)
This app runs on the PokitBio laptop and is served through the Cloudflare Tunnel, not Render.
- **App folder:** `C:\PokitBio\apps\mobile-shop-app` (a clone of this repo)
- **Settings** go in `C:\PokitBio\kit\env\mobile-shop-app.json`:
  - `DATABASE_URL` = the Neon connection string
  - `SECRET` = any long random text
  - `PORT` = the port the tunnel route points to
  - `SHOP_NAME` = the client's shop name, e.g. `Al Madina Mobile & Parts` (printed on invoices; the owner can change it in Settings)
  - `OWNER_PIN` = optional first owner PIN (default `1234`)
- **Start command:** `node server.js` (or `npm start`)

**To update after a push to GitHub:**
```
cd C:\PokitBio\apps\mobile-shop-app
git pull
npm install
pm2 restart mobile-shop-app
```
The database tables are created and updated automatically; existing data is kept.

The first login on a new database is **owner / 1234**. Change it in Settings, then add staff.

To install the app: Android Chrome → **📲 Install app** · iPhone Safari → Share → Add to Home Screen · Laptop → install icon in the Chrome address bar.

## Notes
- The database starts **empty**. For a demo, the owner sees a *Load sample data* link on Home while the database is empty. Don't use it on a real shop's database.
- Records are never deleted; cancelling reverses an entry and keeps it in history.
- The laptop must stay on and connected for the app to be reachable; phones keep working offline and sync when it's back.
