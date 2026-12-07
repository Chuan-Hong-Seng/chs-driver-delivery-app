# CHS Driver app (prototype)

Web app for Chuan Hong Seng drivers: today's / tomorrow's invoices from Inistate (Ship Via `D <name>`),
returns with reason + photo, credit notes, payments (Cash / PayNow / Transfer / Cheque / Owe),
customer signature, WhatsApp / email delivery notice and receipt, GPS on every action,
end-of-day cash count by denomination, admin dashboard, consolidated returns list for the warehouse.

## Try it
```
powershell -ExecutionPolicy Bypass -File serve.ps1
```
Open http://localhost:8080
- Drivers: pick a name (曉中 or 士跃), temporary password `1234` → asked to set a new one.
- Admin: `admin` / `admin1234`.
- Data is saved in this browser only. Open admin in the same browser to see driver activity.

## What is demo-only
| Prototype | Production |
|---|---|
| `js/data-sample.js` (real invoices from 5 Dec, dates moved to today/tomorrow; CN-DEMO-* invented) | Server reads Inistate Invoices + Credit Note Balances (Unapplied > 0) on Refresh |
| Data saved in the browser (localStorage) | Saved on phone first (offline), then synced to Supabase (Postgres + photo storage) |
| Email opens the phone's mail app | Server sends from admin@chuangrp.com via Google Workspace, with PDF |
| Document links point to this device | Public link with a secret token per document |
| Logo placeholder `logo.svg` | Company logo |

## Drivers
`js/drivers.js` holds the AutoCount Shipping Method list (code, Ship Via, phone). Login shows `D032 · 曉中`.
Any new `D <name>` Ship Via on an invoice still gets a login automatically.

## PayNow QR
`js/paynow.js` builds an SGQR/PayNow code offline: UEN 201712397N, fixed (non-editable) amount,
bill reference = invoice number, expiry 30 days. Checked by decoding the QR back (error correction verified).
Before go-live: scan with a bank app and make one small test payment to confirm the invoice number shows as the reference in the company's bank statement.

## Inistate fields used
Invoices: document no, Document Date, Ship Via, Customer Code/Name, Invoice Address 1-4 (Delivery Address is empty on most invoices),
Phone, Attention, Email Address, Terms, Total, Lines (Description, Further Description, UOM, Qty, Unit Price, Subtotal).
Only Doc Status A (approved) invoices. Credit notes have no invoice no. → matched by Customer Code via Credit Note Balances.
Nothing is ever written back to Inistate.
