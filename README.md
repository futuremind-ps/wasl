<div align="center">

# 🛵 وصل · Wasl

### The Arabic-first delivery dispatch system for small couriers and shops.
### From order to doorstep, with cash-on-delivery reconciled.

[![CI](https://github.com/futuremind-ps/wasl/actions/workflows/ci.yml/badge.svg)](https://github.com/futuremind-ps/wasl/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-ff7a1a.svg)](LICENSE)
[![No API keys](https://img.shields.io/badge/API_keys-none_needed-0b1e3a.svg)](#quick-start)
[![Tests](https://img.shields.io/badge/tests-35_passing-159a62.svg)](#development)

**[العربية](README.ar.md)** · Built by [FutureMind Technologies](https://futuremind.ps) 🇵🇸

</div>

---

In the Arab world, most e-commerce is **cash-on-delivery**, addresses are
**landmark-based** — *"next to the pharmacy, opposite the mosque, third floor"* —
and small courier companies dispatch through WhatsApp chaos and paper notebooks.

**Wasl** replaces that with one Arabic-first system:

> «رام الله، حي الطيرة، شارع الإرسال، بجانب صيدلية النور، بناية السلام الطابق الثالث»
> → city, area, street, landmark, building and floor extracted automatically,
> fee quoted, order dispatched to the best driver on an optimized route,
> customer tracking live, and the cash reconciled at end of day.

## ✨ Features

- 🧭 **Arabic address parser** — city (Palestine, Jordan, Egypt, Saudi), area,
  street, building, floor, landmark phrases (بجانب/مقابل/خلف/أمام…), phone
  normalization (059/056, +970/+972, Arabic-Indic digits), confidence score
- 🗺️ **Route optimizer** — nearest-neighbor construction + 2-opt improvement,
  time-window lateness penalties, per-driver capacity (orders + kg),
  load-balanced multi-driver assignment, ETA per stop
- 💵 **COD reconciliation** — expected vs collected cash per driver per day,
  discrepancies, per-delivery commission, settlement records, CSV export
- 📦 **Order lifecycle** — new → assigned → picked up → out for delivery →
  delivered / failed / returned, with timestamps and failure reasons
- 🔐 **Proof of delivery** — 4-digit customer confirmation code the driver
  must enter, plus cash-collected entry
- 🌐 **Public order link** `/order/:slug` — customers order themselves; the
  address is parsed live and the delivery fee quoted instantly
- 📱 **Customer tracking** `/track/:code` — status timeline, driver first name,
  position in route, ETA, auto-refresh, QR code
- 🛵 **Driver mobile view** — ordered stops, tap-to-call, Google Maps
  navigation links, one-tap status updates
- 📍 **Zones & fee rules** — flat zone fees by city or radius, base + per-km
  pricing, free-delivery threshold, public fee-quote endpoint
- 📊 **Dashboard & reports** — today KPIs, failure rate, COD collected,
  14-day volume, per-driver performance, top cities
- 📥 **CSV bulk import** of orders
- 🔔 **Notifications log** with a channel abstraction (WhatsApp/SMS pluggable)
- 🔒 Auth with per-company data isolation, audit log, PWA, RTL Arabic UI

## 🚀 Quick start

```bash
npm install
npm run dev        # API on :4000, web on http://localhost:5173
```

Demo account (seeded courier company **وصل إكسبريس** in Ramallah, 4 drivers,
15 orders across all statuses):

| Email | Password |
|---|---|
| `demo@wasl.app` | `demo1234` |

Try the public flows without logging in:

- Order page: http://localhost:5173/order/wasl-express
- Tracking: create an order, then open its `/track/WASL-XXXXXX` link

Production:

```bash
npm run build
JWT_SECRET="a-long-random-secret" npm start   # serves API + client on :4000
# or
docker compose up --build
```

Environment: `PORT`, `DATABASE_PATH`, `JWT_SECRET`, `SEED_DEMO=0` to skip demo data.

## 🧠 How the optimizer works

1. **Assignment** — pending orders (earliest deadline first) are greedily given
   to the driver whose route objective grows least, plus a small balance term
   so work spreads; order-count and weight capacities are hard constraints.
2. **Routing** — each driver's stops are ordered by nearest-neighbor, then
   improved with 2-opt on the full objective: total distance **plus** a
   lateness penalty (2 km-equivalent per late minute) against time windows.
3. **ETAs** — haversine distance at 30 km/h + 8 minutes service per stop,
   waiting if a window opens later. Everything is deterministic and
   unit-tested (`server/src/domain.ts`, zero dependencies).

Money is integer minor units everywhere — no float cash, ever.

## 🏗️ Architecture

```
client/   React 19 + Vite, TypeScript strict, Arabic-first RTL, PWA
server/   Express 4 + TypeScript strict
  domain.ts   pure engine: address parser, routing, fees, COD math, codes
  app.ts      REST API (auth, orders, dispatch, reconciliation, public)
  db.ts       SQLite via node:sqlite, WAL, versioned migrations
  seed.ts     demo company وصل إكسبريس
```

Database: SQLite (built into Node ≥ 22.5 — no native modules to compile).
Auth: scrypt password hashing + HS256 signed tokens. Every query is scoped
by `company_id`.

## 🔌 API overview

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register` · `login` · `logout`, `GET /api/me` |
| Company | `GET/PUT /api/company`, zones CRUD `/api/zones` |
| Drivers | CRUD `/api/drivers`, `GET /api/drivers/:id/day` |
| Orders | `GET/POST /api/orders`, `GET /api/orders/:id`, `POST /api/orders/import`, `POST /api/orders/:id/assign`, `POST /api/orders/:id/transition` |
| Dispatch | `GET /api/dispatch`, `POST /api/dispatch/optimize`, `POST /api/dispatch/reorder` |
| Money | `GET /api/reconciliation`, `POST /api/reconciliation/settle`, `GET /api/reconciliation/export.csv` |
| Insights | `GET /api/dashboard`, `GET /api/reports`, `GET /api/notifications`, `GET /api/audit` |
| Public | `GET /api/public/company/:slug`, `POST /api/public/quote/:slug`, `POST /api/public/order/:slug`, `GET /api/public/track/:code`, `POST /api/public/parse-address` |

## 🛠️ Development

```bash
npm test           # 35 tests: engine unit + API integration (node:test)
npm run typecheck  # strict, server + client
npm run build      # production build
npm run seed       # seed demo data into DATABASE_PATH
```

## 🗺️ Roadmap

- WhatsApp/SMS notification providers (channel abstraction is ready)
- Driver accounts with roles; live GPS positions on the dispatch board
- Map-based zone polygons and address pin-drop
- Multi-branch companies and staff roles
- Customer address book and repeat-order shortcuts

## ⚠️ Honest limitations (v0.1)

- One company per account; the driver view is a picker inside the company
  account, not separate driver logins yet.
- Coordinates come from the order form/import or are estimated around the
  parsed city center; there is no geocoding service or map picker yet.
- Notifications are logged, not sent — WhatsApp/SMS are documented as
  pluggable, not wired.
- Delivery codes are 4 digits stored in plain text (proof-of-delivery
  convenience, not a security boundary).
- Auth token in `localStorage`; serve over HTTPS in production.

## 📄 License

MIT © [FutureMind Technologies](https://futuremind.ps) — open source from Palestine.
