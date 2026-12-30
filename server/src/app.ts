import express from 'express';
import type { Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { audit, notify, type Db } from './db.js';
import { hashPassword, requireAuth, signToken, verifyPassword, type AuthedRequest } from './auth.js';
import {
  assignOrders, deliveryCode, estimateCoords, haversineKm, normalizePhone, optimizeRoute, orderTotal,
  parseAddress, quoteFee, reconcile, slugify, trackingCode, type Stop, type ZoneLike,
} from './domain.js';

type Row = Record<string, unknown>;

const STATUSES = ['new', 'assigned', 'picked_up', 'out_for_delivery', 'delivered', 'failed', 'returned', 'cancelled'];
const TRANSITIONS: Record<string, string[]> = {
  new: ['assigned', 'cancelled'],
  assigned: ['picked_up', 'new', 'cancelled'],
  picked_up: ['out_for_delivery', 'failed'],
  out_for_delivery: ['delivered', 'failed'],
  failed: ['returned', 'assigned'],
  delivered: [],
  returned: [],
  cancelled: [],
};

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function str(v: unknown): string { return typeof v === 'string' ? v.trim() : ''; }
function today(): string { return new Date().toISOString().slice(0, 10); }

export function createApp(db: Db): express.Express {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  const auth = requireAuth(db);

  const companyOf = (id: number): Row =>
    db.prepare('SELECT * FROM companies WHERE id = ?').get(id) as Row;
  const zonesOf = (companyId: number): ZoneLike[] =>
    (db.prepare('SELECT * FROM zones WHERE company_id = ?').all(companyId) as Row[]).map((z) => ({
      name: String(z.name), city: (z.city as string) ?? null,
      centerLat: z.center_lat == null ? null : Number(z.center_lat),
      centerLng: z.center_lng == null ? null : Number(z.center_lng),
      radiusKm: z.radius_km == null ? null : Number(z.radius_km),
      feeMinor: z.fee_minor == null ? null : Number(z.fee_minor),
      active: Number(z.active),
    }));
  const feeFor = (company: Row, dest: { lat: number; lng: number }, city: string | null, itemsMinor: number) =>
    quoteFee({
      rules: {
        baseFeeMinor: Number(company.base_fee_minor),
        perKmMinor: Number(company.per_km_minor),
        freeOverMinor: Number(company.free_over_minor),
      },
      zones: zonesOf(Number(company.id)),
      depot: { lat: Number(company.base_lat), lng: Number(company.base_lng) },
      dest, city, itemsMinor,
    });

  function createOrder(company: Row, input: Row, source: string): Row {
    const address = str(input.addressRaw ?? input.address);
    const parsed = parseAddress(address);
    const phoneRaw = str(input.phone) || parsed.phone || '';
    const phone = normalizePhone(phoneRaw);
    const depot = { lat: Number(company.base_lat), lng: Number(company.base_lng) };
    const lat = input.lat != null ? num(input.lat) : estimateCoords(parsed, depot).lat;
    const lng = input.lng != null ? num(input.lng) : estimateCoords(parsed, depot).lng;
    const itemsMinor = Math.max(0, Math.round(num(input.itemsMinor)));
    const discountMinor = Math.max(0, Math.round(num(input.discountMinor)));
    const fee = input.deliveryFeeMinor != null
      ? Math.max(0, Math.round(num(input.deliveryFeeMinor)))
      : feeFor(company, { lat, lng }, parsed.city, itemsMinor).feeMinor;
    let code = trackingCode();
    while (db.prepare('SELECT 1 FROM orders WHERE tracking_code = ?').get(code)) code = trackingCode();
    const result = db.prepare(`INSERT INTO orders
      (company_id, tracking_code, delivery_code, customer_name, phone, address_raw, parsed_json, city, area, landmark,
       lat, lng, items_desc, items_minor, delivery_fee_minor, discount_minor, total_minor, weight_kg, status, source, window_start, window_end)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      Number(company.id), code, deliveryCode(), str(input.customerName) || 'زبون',
      phone.normalized ?? phoneRaw, address, JSON.stringify(parsed), parsed.city, parsed.area, parsed.landmark,
      lat, lng, str(input.itemsDesc), itemsMinor, fee, discountMinor,
      orderTotal(itemsMinor, fee, discountMinor), Math.max(0.1, num(input.weightKg, 1)),
      'new', source, str(input.windowStart) || null, str(input.windowEnd) || null,
    );
    return db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(result.lastInsertRowid)) as Row;
  }

  const orderOut = (o: Row): Row => ({ ...o, parsed: JSON.parse(String(o.parsed_json || '{}')) });

  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'wasl', version: '0.1.0' }));

  // ---------- Auth ----------
  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { name, email, password, companyName, city } = req.body ?? {};
    if (!str(name) || !str(email).includes('@') || str(password).length < 6 || !str(companyName)) {
      res.status(400).json({ error: 'أدخل الاسم والبريد وكلمة مرور ٦ أحرف على الأقل واسم الشركة' }); return;
    }
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(str(email).toLowerCase())) {
      res.status(409).json({ error: 'هذا البريد مسجل مسبقاً' }); return;
    }
    const user = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?,?,?)')
      .run(str(name), str(email).toLowerCase(), hashPassword(str(password)));
    let slug = slugify(str(req.body.slug) || str(companyName));
    if (slug === 'company') slug = `company-${Number(user.lastInsertRowid)}`;
    if (db.prepare('SELECT 1 FROM companies WHERE slug = ?').get(slug)) slug = `${slug}-${Number(user.lastInsertRowid)}`;
    const parsedCity = parseAddress(str(city) || 'رام الله');
    db.prepare('INSERT INTO companies (owner_id, name, slug, city, base_lat, base_lng) VALUES (?,?,?,?,?,?)')
      .run(Number(user.lastInsertRowid), str(companyName), slug, str(city) || 'رام الله',
        parsedCity.cityLat ?? 31.9038, parsedCity.cityLng ?? 35.2034);
    res.status(201).json({ token: signToken(Number(user.lastInsertRowid)), name: str(name) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(str(req.body?.email).toLowerCase()) as Row | undefined;
    if (!user || !verifyPassword(str(req.body?.password), String(user.password_hash))) {
      res.status(401).json({ error: 'البريد أو كلمة المرور غير صحيحة' }); return;
    }
    res.json({ token: signToken(Number(user.id)), name: String(user.name) });
  });

  app.post('/api/auth/logout', auth, (_req, res) => res.json({ ok: true }));

  app.get('/api/me', auth, (req: AuthedRequest, res: Response) => {
    res.json({ name: req.userName, company: companyOf(req.companyId!) });
  });

  // ---------- Company & zones ----------
  app.get('/api/company', auth, (req: AuthedRequest, res: Response) => res.json(companyOf(req.companyId!)));
  app.put('/api/company', auth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    db.prepare(`UPDATE companies SET name=?, city=?, base_lat=?, base_lng=?, base_fee_minor=?, per_km_minor=?,
      free_over_minor=?, commission_minor=?, currency=? WHERE id=?`).run(
      str(b.name), str(b.city), num(b.baseLat), num(b.baseLng),
      Math.round(num(b.baseFeeMinor)), Math.round(num(b.perKmMinor)),
      Math.round(num(b.freeOverMinor)), Math.round(num(b.commissionMinor)),
      str(b.currency) || 'ILS', req.companyId!);
    audit(db, req.companyId!, req.userName!, 'update', 'company', req.companyId!);
    res.json(companyOf(req.companyId!));
  });

  app.get('/api/zones', auth, (req: AuthedRequest, res: Response) => {
    res.json(db.prepare('SELECT * FROM zones WHERE company_id = ? ORDER BY id').all(req.companyId!));
  });
  app.post('/api/zones', auth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    if (!str(b.name)) { res.status(400).json({ error: 'اسم المنطقة مطلوب' }); return; }
    const r = db.prepare('INSERT INTO zones (company_id, name, city, center_lat, center_lng, radius_km, fee_minor, active) VALUES (?,?,?,?,?,?,?,?)')
      .run(req.companyId!, str(b.name), str(b.city) || null,
        b.centerLat == null ? null : num(b.centerLat), b.centerLng == null ? null : num(b.centerLng),
        b.radiusKm == null ? null : num(b.radiusKm), b.feeMinor == null ? null : Math.round(num(b.feeMinor)),
        b.active === false ? 0 : 1);
    res.status(201).json(db.prepare('SELECT * FROM zones WHERE id = ?').get(Number(r.lastInsertRowid)));
  });
  app.put('/api/zones/:id', auth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    const info = db.prepare('UPDATE zones SET name=?, city=?, center_lat=?, center_lng=?, radius_km=?, fee_minor=?, active=? WHERE id=? AND company_id=?')
      .run(str(b.name), str(b.city) || null, b.centerLat == null ? null : num(b.centerLat),
        b.centerLng == null ? null : num(b.centerLng), b.radiusKm == null ? null : num(b.radiusKm),
        b.feeMinor == null ? null : Math.round(num(b.feeMinor)), b.active === false ? 0 : 1,
        Number(req.params.id), req.companyId!);
    if (!info.changes) { res.status(404).json({ error: 'المنطقة غير موجودة' }); return; }
    res.json(db.prepare('SELECT * FROM zones WHERE id = ?').get(Number(req.params.id)));
  });
  app.delete('/api/zones/:id', auth, (req: AuthedRequest, res: Response) => {
    const info = db.prepare('DELETE FROM zones WHERE id = ? AND company_id = ?').run(Number(req.params.id), req.companyId!);
    if (!info.changes) { res.status(404).json({ error: 'المنطقة غير موجودة' }); return; }
    res.json({ ok: true });
  });

  // ---------- Drivers ----------
  app.get('/api/drivers', auth, (req: AuthedRequest, res: Response) => {
    res.json(db.prepare('SELECT * FROM drivers WHERE company_id = ? ORDER BY id').all(req.companyId!));
  });
  app.post('/api/drivers', auth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    if (!str(b.name)) { res.status(400).json({ error: 'اسم السائق مطلوب' }); return; }
    const phone = normalizePhone(str(b.phone));
    const r = db.prepare('INSERT INTO drivers (company_id, name, phone, vehicle, capacity_orders, capacity_kg, status) VALUES (?,?,?,?,?,?,?)')
      .run(req.companyId!, str(b.name), phone.normalized ?? str(b.phone), str(b.vehicle) || 'سيارة',
        Math.max(1, Math.round(num(b.capacityOrders, 20))), Math.max(1, num(b.capacityKg, 100)),
        ['available', 'on_route', 'offline'].includes(str(b.status)) ? str(b.status) : 'available');
    audit(db, req.companyId!, req.userName!, 'create', 'driver', Number(r.lastInsertRowid), str(b.name));
    res.status(201).json(db.prepare('SELECT * FROM drivers WHERE id = ?').get(Number(r.lastInsertRowid)));
  });
  app.put('/api/drivers/:id', auth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    const phone = normalizePhone(str(b.phone));
    const info = db.prepare('UPDATE drivers SET name=?, phone=?, vehicle=?, capacity_orders=?, capacity_kg=?, status=?, active=? WHERE id=? AND company_id=?')
      .run(str(b.name), phone.normalized ?? str(b.phone), str(b.vehicle) || 'سيارة',
        Math.max(1, Math.round(num(b.capacityOrders, 20))), Math.max(1, num(b.capacityKg, 100)),
        ['available', 'on_route', 'offline'].includes(str(b.status)) ? str(b.status) : 'available',
        b.active === false ? 0 : 1, Number(req.params.id), req.companyId!);
    if (!info.changes) { res.status(404).json({ error: 'السائق غير موجود' }); return; }
    res.json(db.prepare('SELECT * FROM drivers WHERE id = ?').get(Number(req.params.id)));
  });
  app.delete('/api/drivers/:id', auth, (req: AuthedRequest, res: Response) => {
    const info = db.prepare('UPDATE drivers SET active = 0, status = ? WHERE id = ? AND company_id = ?')
      .run('offline', Number(req.params.id), req.companyId!);
    if (!info.changes) { res.status(404).json({ error: 'السائق غير موجود' }); return; }
    res.json({ ok: true });
  });
  app.get('/api/drivers/:id/day', auth, (req: AuthedRequest, res: Response) => {
    const date = str(req.query.date) || today();
    const driver = db.prepare('SELECT * FROM drivers WHERE id = ? AND company_id = ?')
      .get(Number(req.params.id), req.companyId!) as Row | undefined;
    if (!driver) { res.status(404).json({ error: 'السائق غير موجود' }); return; }
    const stops = (db.prepare(`SELECT * FROM orders WHERE company_id = ? AND driver_id = ?
      AND status IN ('assigned','picked_up','out_for_delivery') ORDER BY route_position, id`).all(req.companyId!, Number(driver.id)) as Row[]).map(orderOut);
    const delivered = db.prepare(`SELECT * FROM orders WHERE company_id = ? AND driver_id = ? AND status = 'delivered'
      AND date(delivered_at) = ?`).all(req.companyId!, Number(driver.id), date) as Row[];
    const rec = reconcile(delivered.map((o) => ({
      totalMinor: Number(o.total_minor),
      cashCollectedMinor: o.cash_collected_minor == null ? null : Number(o.cash_collected_minor),
    })), Number(companyOf(req.companyId!).commission_minor));
    res.json({ driver, stops, delivered: delivered.map(orderOut), reconciliation: rec });
  });

  // ---------- Orders ----------
  app.get('/api/orders', auth, (req: AuthedRequest, res: Response) => {
    const status = str(req.query.status);
    const q = str(req.query.q);
    let rows = db.prepare('SELECT * FROM orders WHERE company_id = ? ORDER BY id DESC LIMIT 300').all(req.companyId!) as Row[];
    if (status && STATUSES.includes(status)) rows = rows.filter((o) => o.status === status);
    if (q) rows = rows.filter((o) => [o.customer_name, o.phone, o.address_raw, o.tracking_code]
      .some((v) => String(v ?? '').includes(q)));
    res.json(rows.map(orderOut));
  });
  app.post('/api/orders', auth, (req: AuthedRequest, res: Response) => {
    if (!str(req.body?.customerName) || !str(req.body?.addressRaw ?? req.body?.address)) {
      res.status(400).json({ error: 'اسم الزبون والعنوان مطلوبان' }); return;
    }
    const order = createOrder(companyOf(req.companyId!), req.body, 'manual');
    audit(db, req.companyId!, req.userName!, 'create', 'order', Number(order.id), String(order.tracking_code));
    res.status(201).json(orderOut(order));
  });
  app.get('/api/orders/:id', auth, (req: AuthedRequest, res: Response) => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND company_id = ?')
      .get(Number(req.params.id), req.companyId!) as Row | undefined;
    if (!order) { res.status(404).json({ error: 'الطلب غير موجود' }); return; }
    const driver = order.driver_id
      ? db.prepare('SELECT id, name, phone, vehicle FROM drivers WHERE id = ?').get(Number(order.driver_id)) : null;
    res.json({ ...orderOut(order), driver });
  });
  app.post('/api/orders/import', auth, (req: AuthedRequest, res: Response) => {
    const csv = str(req.body?.csv);
    if (!csv) { res.status(400).json({ error: 'محتوى CSV مطلوب' }); return; }
    const lines = csv.split(/\r?\n/).filter((l) => l.trim());
    const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const company = companyOf(req.companyId!);
    let created = 0;
    const errors: string[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = parseCsvLine(lines[i]);
      const get = (names: string[]) => {
        const idx = header.findIndex((h) => names.includes(h));
        return idx >= 0 ? (cells[idx] ?? '') : '';
      };
      const name = get(['customer_name', 'name', 'الاسم', 'الزبون']);
      const address = get(['address', 'العنوان']);
      if (!name || !address) { errors.push(`سطر ${i + 1}: الاسم أو العنوان ناقص`); continue; }
      const amount = get(['items_minor', 'amount_minor']);
      const amountMajor = get(['amount', 'total', 'المبلغ']);
      createOrder(company, {
        customerName: name, phone: get(['phone', 'الهاتف']), addressRaw: address,
        itemsDesc: get(['items', 'items_desc', 'الوصف']),
        itemsMinor: amount ? num(amount) : Math.round(num(amountMajor) * 100),
        weightKg: num(get(['weight_kg', 'weight']), 1),
        lat: get(['lat']) ? num(get(['lat'])) : undefined,
        lng: get(['lng']) ? num(get(['lng'])) : undefined,
      }, 'import');
      created++;
    }
    audit(db, req.companyId!, req.userName!, 'import', 'order', null, `${created} orders`);
    res.json({ created, errors });
  });

  app.post('/api/orders/:id/assign', auth, (req: AuthedRequest, res: Response) => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND company_id = ?')
      .get(Number(req.params.id), req.companyId!) as Row | undefined;
    if (!order) { res.status(404).json({ error: 'الطلب غير موجود' }); return; }
    const driverId = req.body?.driverId == null ? null : Number(req.body.driverId);
    if (driverId != null && !db.prepare('SELECT 1 FROM drivers WHERE id = ? AND company_id = ? AND active = 1').get(driverId, req.companyId!)) {
      res.status(400).json({ error: 'السائق غير موجود أو غير نشط' }); return;
    }
    db.prepare(`UPDATE orders SET driver_id = ?, status = ?, route_position = NULL, eta_minutes = NULL,
      assigned_at = CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END, updated_at = datetime('now') WHERE id = ?`)
      .run(driverId, driverId == null ? 'new' : 'assigned', driverId, Number(order.id));
    if (driverId != null) {
      notify(db, req.companyId!, Number(order.id), String(order.phone),
        `تم تعيين طلبك ${order.tracking_code} لسائق التوصيل. تتبع طلبك برمز التتبع.`);
    }
    audit(db, req.companyId!, req.userName!, 'assign', 'order', Number(order.id), driverId ? `driver ${driverId}` : 'unassigned');
    res.json(orderOut(db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(order.id)) as Row));
  });

  app.post('/api/orders/:id/transition', auth, (req: AuthedRequest, res: Response) => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND company_id = ?')
      .get(Number(req.params.id), req.companyId!) as Row | undefined;
    if (!order) { res.status(404).json({ error: 'الطلب غير موجود' }); return; }
    const next = str(req.body?.status);
    if (!TRANSITIONS[String(order.status)]?.includes(next)) {
      res.status(400).json({ error: `لا يمكن الانتقال من ${order.status} إلى ${next}` }); return;
    }
    if (next === 'delivered') {
      const code = str(req.body?.deliveryCode);
      if (code !== String(order.delivery_code)) {
        res.status(400).json({ error: 'رمز التسليم غير صحيح' }); return;
      }
    }
    if (next === 'failed' && !str(req.body?.failureReason)) {
      res.status(400).json({ error: 'سبب التعذر مطلوب' }); return;
    }
    const stampCol: Record<string, string> = {
      picked_up: 'picked_at', out_for_delivery: 'out_at', delivered: 'delivered_at',
    };
    db.prepare(`UPDATE orders SET status = ?, failure_reason = ?, cash_collected_minor = ?,
      ${stampCol[next] ? `${stampCol[next]} = datetime('now'),` : ''} updated_at = datetime('now') WHERE id = ?`).run(
      next,
      next === 'failed' ? str(req.body?.failureReason) : (order.failure_reason as string) ?? null,
      next === 'delivered'
        ? Math.round(num(req.body?.cashCollectedMinor, Number(order.total_minor)))
        : (order.cash_collected_minor as number) ?? null,
      Number(order.id),
    );
    const messages: Record<string, string> = {
      out_for_delivery: `طلبك ${order.tracking_code} خرج للتوصيل وهو في الطريق إليك.`,
      delivered: `تم تسليم طلبك ${order.tracking_code}. شكراً لثقتك بنا.`,
      failed: `تعذر تسليم طلبك ${order.tracking_code}: ${str(req.body?.failureReason)}`,
    };
    if (messages[next]) notify(db, req.companyId!, Number(order.id), String(order.phone), messages[next]);
    audit(db, req.companyId!, req.userName!, `transition:${next}`, 'order', Number(order.id));
    res.json(orderOut(db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(order.id)) as Row));
  });

  // ---------- Dispatch ----------
  const boardData = (companyId: number) => {
    const company = companyOf(companyId);
    const depot = { lat: Number(company.base_lat), lng: Number(company.base_lng) };
    const unassigned = (db.prepare(`SELECT * FROM orders WHERE company_id = ? AND status = 'new' ORDER BY id`)
      .all(companyId) as Row[]).map(orderOut);
    const drivers = db.prepare('SELECT * FROM drivers WHERE company_id = ? AND active = 1 ORDER BY id').all(companyId) as Row[];
    const routes = drivers.map((driver) => {
      const stops = (db.prepare(`SELECT * FROM orders WHERE company_id = ? AND driver_id = ?
        AND status IN ('assigned','picked_up','out_for_delivery') ORDER BY route_position, id`)
        .all(companyId, Number(driver.id)) as Row[]).map(orderOut);
      const route = optimizeRoute(stops.map(toStop), depot);
      return { driver, stops, totalKm: route.totalKm, totalMinutes: route.totalMinutes };
    });
    return { unassigned, routes };
  };

  app.get('/api/dispatch', auth, (req: AuthedRequest, res: Response) => res.json(boardData(req.companyId!)));

  app.post('/api/dispatch/optimize', auth, (req: AuthedRequest, res: Response) => {
    const company = companyOf(req.companyId!);
    const depot = { lat: Number(company.base_lat), lng: Number(company.base_lng) };
    const requested: number[] | undefined = Array.isArray(req.body?.driverIds)
      ? req.body.driverIds.map(Number) : undefined;
    const drivers = (db.prepare(`SELECT * FROM drivers WHERE company_id = ? AND active = 1
      AND status IN ('available','on_route') ORDER BY id`).all(req.companyId!) as Row[])
      .filter((d) => !requested || requested.includes(Number(d.id)));
    if (!drivers.length) { res.status(400).json({ error: 'لا يوجد سائقون متاحون' }); return; }
    const pending = db.prepare(`SELECT * FROM orders WHERE company_id = ? AND status = 'new' ORDER BY id`)
      .all(req.companyId!) as Row[];
    // Existing load counts against capacity.
    const capacities = drivers.map((d) => {
      const existing = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(weight_kg),0) AS kg FROM orders
        WHERE company_id = ? AND driver_id = ? AND status IN ('assigned','picked_up','out_for_delivery')`)
        .get(req.companyId!, Number(d.id)) as { n: number; kg: number };
      return {
        id: Number(d.id),
        capacityOrders: Math.max(0, Number(d.capacity_orders) - existing.n),
        capacityKg: Math.max(0, Number(d.capacity_kg) - existing.kg),
      };
    });
    const { assignments, unassigned } = assignOrders(pending.map(toStop), capacities, depot);
    for (const a of assignments) {
      for (const orderId of a.orderIds) {
        db.prepare(`UPDATE orders SET driver_id = ?, status = 'assigned', assigned_at = datetime('now'),
          updated_at = datetime('now') WHERE id = ? AND company_id = ?`).run(a.driverId, orderId, req.companyId!);
        const o = db.prepare('SELECT phone, tracking_code FROM orders WHERE id = ?').get(orderId) as Row;
        notify(db, req.companyId!, orderId, String(o.phone), `تم تعيين طلبك ${o.tracking_code} لسائق التوصيل.`);
      }
      db.prepare("UPDATE drivers SET status = 'on_route' WHERE id = ?").run(a.driverId);
    }
    // Re-optimize each driver's full remaining route for positions + ETAs.
    for (const driver of drivers) {
      const stops = db.prepare(`SELECT * FROM orders WHERE company_id = ? AND driver_id = ?
        AND status IN ('assigned','picked_up','out_for_delivery')`).all(req.companyId!, Number(driver.id)) as Row[];
      const route = optimizeRoute(stops.map(toStop), depot);
      for (const s of route.stops) {
        db.prepare('UPDATE orders SET route_position = ?, eta_minutes = ? WHERE id = ?')
          .run(s.position, s.etaMinutes, s.id);
      }
    }
    audit(db, req.companyId!, req.userName!, 'dispatch:optimize', 'order', null,
      `${pending.length - unassigned.length} assigned, ${unassigned.length} unassigned`);
    res.json({ ...boardData(req.companyId!), unassignedIds: unassigned });
  });

  app.post('/api/dispatch/reorder', auth, (req: AuthedRequest, res: Response) => {
    const driverId = Number(req.body?.driverId);
    const orderIds: number[] = Array.isArray(req.body?.orderIds) ? req.body.orderIds.map(Number) : [];
    const company = companyOf(req.companyId!);
    const depot = { lat: Number(company.base_lat), lng: Number(company.base_lng) };
    const stops = orderIds.map((id) => db.prepare(
      'SELECT * FROM orders WHERE id = ? AND company_id = ? AND driver_id = ?',
    ).get(id, req.companyId!, driverId) as Row | undefined).filter(Boolean) as Row[];
    if (stops.length !== orderIds.length) { res.status(400).json({ error: 'بعض الطلبات لا تخص هذا السائق' }); return; }
    // Manual order kept; ETAs recomputed along it.
    let prev = depot;
    let time = 0;
    stops.forEach((o, i) => {
      const dest = { lat: Number(o.lat), lng: Number(o.lng) };
      time += (haversineKm(prev, dest) / 30) * 60;
      db.prepare('UPDATE orders SET route_position = ?, eta_minutes = ? WHERE id = ?')
        .run(i + 1, Math.round(time), Number(o.id));
      time += 8; // service time per stop
      prev = dest;
    });
    res.json(boardData(req.companyId!));
  });

  // ---------- Reconciliation / reports ----------
  const reconciliationRows = (companyId: number, date: string) => {
    const company = companyOf(companyId);
    const drivers = db.prepare('SELECT * FROM drivers WHERE company_id = ? ORDER BY id').all(companyId) as Row[];
    return drivers.map((driver) => {
      const delivered = db.prepare(`SELECT * FROM orders WHERE company_id = ? AND driver_id = ?
        AND status = 'delivered' AND date(delivered_at) = ?`).all(companyId, Number(driver.id), date) as Row[];
      const rec = reconcile(delivered.map((o) => ({
        totalMinor: Number(o.total_minor),
        cashCollectedMinor: o.cash_collected_minor == null ? null : Number(o.cash_collected_minor),
      })), Number(company.commission_minor));
      const settlement = db.prepare('SELECT * FROM settlements WHERE company_id = ? AND driver_id = ? AND date = ?')
        .get(companyId, Number(driver.id), date) ?? null;
      return { driver, date, ...rec, settlement };
    }).filter((r) => r.deliveredCount > 0 || r.settlement);
  };

  app.get('/api/reconciliation', auth, (req: AuthedRequest, res: Response) => {
    const date = str(req.query.date) || today();
    const rows = reconciliationRows(req.companyId!, date);
    res.json({
      date, rows,
      totals: {
        expectedMinor: rows.reduce((s, r) => s + r.expectedMinor, 0),
        collectedMinor: rows.reduce((s, r) => s + r.collectedMinor, 0),
        discrepancyMinor: rows.reduce((s, r) => s + r.discrepancyMinor, 0),
        commissionMinor: rows.reduce((s, r) => s + r.commissionMinor, 0),
      },
    });
  });
  app.post('/api/reconciliation/settle', auth, (req: AuthedRequest, res: Response) => {
    const date = str(req.body?.date) || today();
    const driverId = Number(req.body?.driverId);
    const row = reconciliationRows(req.companyId!, date).find((r) => Number(r.driver.id) === driverId);
    if (!row) { res.status(400).json({ error: 'لا توجد تسليمات لهذا السائق في هذا اليوم' }); return; }
    const collected = req.body?.collectedMinor == null ? row.collectedMinor : Math.round(num(req.body.collectedMinor));
    db.prepare(`INSERT INTO settlements (company_id, driver_id, date, expected_minor, collected_minor, discrepancy_minor, commission_minor)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT(company_id, driver_id, date) DO UPDATE SET
      expected_minor = excluded.expected_minor, collected_minor = excluded.collected_minor,
      discrepancy_minor = excluded.discrepancy_minor, commission_minor = excluded.commission_minor`)
      .run(req.companyId!, driverId, date, row.expectedMinor, collected,
        collected - row.expectedMinor, row.commissionMinor);
    audit(db, req.companyId!, req.userName!, 'settle', 'driver', driverId, date);
    res.json(db.prepare('SELECT * FROM settlements WHERE company_id = ? AND driver_id = ? AND date = ?')
      .get(req.companyId!, driverId, date));
  });
  app.get('/api/reconciliation/export.csv', auth, (req: AuthedRequest, res: Response) => {
    const date = str(req.query.date) || today();
    const rows = reconciliationRows(req.companyId!, date);
    const lines = ['driver,date,delivered,expected_minor,collected_minor,discrepancy_minor,commission_minor,settled'];
    for (const r of rows) {
      lines.push([csvCell(String(r.driver.name)), date, r.deliveredCount, r.expectedMinor,
        r.collectedMinor, r.discrepancyMinor, r.commissionMinor, r.settlement ? 'yes' : 'no'].join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="wasl-reconciliation-${date}.csv"`);
    res.send('﻿' + lines.join('\n'));
  });

  app.get('/api/dashboard', auth, (req: AuthedRequest, res: Response) => {
    const cid = req.companyId!;
    const date = today();
    const count = (sql: string, ...args: unknown[]) =>
      Number((db.prepare(sql).get(...(args as never[])) as { n: number }).n);
    const deliveredToday = db.prepare(`SELECT * FROM orders WHERE company_id = ? AND status = 'delivered'
      AND date(delivered_at) = ?`).all(cid, date) as Row[];
    const rec = reconcile(deliveredToday.map((o) => ({
      totalMinor: Number(o.total_minor),
      cashCollectedMinor: o.cash_collected_minor == null ? null : Number(o.cash_collected_minor),
    })), Number(companyOf(cid).commission_minor));
    const failedToday = count(`SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND status IN ('failed','returned')
      AND date(updated_at) = ?`, cid, date);
    const durations = deliveredToday
      .filter((o) => o.out_at && o.delivered_at)
      .map((o) => (Date.parse(String(o.delivered_at)) - Date.parse(String(o.out_at))) / 60000)
      .filter((m) => m >= 0);
    const volume: { date: string; orders: number; delivered: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
      volume.push({
        date: d,
        orders: count('SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND date(created_at) = ?', cid, d),
        delivered: count(`SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND status = 'delivered'
          AND date(delivered_at) = ?`, cid, d),
      });
    }
    res.json({
      date,
      kpis: {
        ordersToday: count('SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND date(created_at) = ?', cid, date),
        unassigned: count("SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND status = 'new'", cid),
        inTransit: count(`SELECT COUNT(*) AS n FROM orders WHERE company_id = ?
          AND status IN ('assigned','picked_up','out_for_delivery')`, cid),
        deliveredToday: deliveredToday.length,
        failedToday,
        failureRate: deliveredToday.length + failedToday
          ? Math.round((failedToday / (deliveredToday.length + failedToday)) * 100) : 0,
        codCollectedMinor: rec.collectedMinor,
        avgDeliveryMinutes: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
      },
      volume,
      topZones: db.prepare(`SELECT COALESCE(city, 'غير محدد') AS city, COUNT(*) AS n FROM orders
        WHERE company_id = ? GROUP BY city ORDER BY n DESC LIMIT 6`).all(cid),
      recent: (db.prepare('SELECT * FROM orders WHERE company_id = ? ORDER BY id DESC LIMIT 8').all(cid) as Row[]).map(orderOut),
    });
  });

  app.get('/api/reports', auth, (req: AuthedRequest, res: Response) => {
    const cid = req.companyId!;
    const drivers = db.prepare('SELECT * FROM drivers WHERE company_id = ? ORDER BY id').all(cid) as Row[];
    const perDriver = drivers.map((driver) => {
      const delivered = db.prepare(`SELECT * FROM orders WHERE company_id = ? AND driver_id = ? AND status = 'delivered'`)
        .all(cid, Number(driver.id)) as Row[];
      const failed = Number((db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND driver_id = ?
        AND status IN ('failed','returned')`).get(cid, Number(driver.id)) as { n: number }).n);
      const rec = reconcile(delivered.map((o) => ({
        totalMinor: Number(o.total_minor),
        cashCollectedMinor: o.cash_collected_minor == null ? null : Number(o.cash_collected_minor),
      })), Number(companyOf(cid).commission_minor));
      return { driver, failed, ...rec };
    });
    res.json({
      perDriver,
      byStatus: db.prepare('SELECT status, COUNT(*) AS n FROM orders WHERE company_id = ? GROUP BY status').all(cid),
      settlements: db.prepare('SELECT * FROM settlements WHERE company_id = ? ORDER BY date DESC LIMIT 30').all(cid),
    });
  });

  app.get('/api/notifications', auth, (req: AuthedRequest, res: Response) => {
    res.json(db.prepare('SELECT * FROM notifications WHERE company_id = ? ORDER BY id DESC LIMIT 100').all(req.companyId!));
  });
  app.get('/api/audit', auth, (req: AuthedRequest, res: Response) => {
    res.json(db.prepare('SELECT * FROM audit_log WHERE company_id = ? ORDER BY id DESC LIMIT 100').all(req.companyId!));
  });
  app.post('/api/parse-address', auth, (req: AuthedRequest, res: Response) => {
    res.json(parseAddress(str(req.body?.address)));
  });

  // ---------- Public ----------
  const publicCompany = (slug: string): Row | undefined =>
    db.prepare('SELECT * FROM companies WHERE slug = ?').get(slug) as Row | undefined;

  app.get('/api/public/company/:slug', (req: Request, res: Response) => {
    const company = publicCompany(req.params.slug);
    if (!company) { res.status(404).json({ error: 'الشركة غير موجودة' }); return; }
    res.json({
      name: company.name, slug: company.slug, city: company.city, currency: company.currency,
      baseFeeMinor: company.base_fee_minor, perKmMinor: company.per_km_minor, freeOverMinor: company.free_over_minor,
    });
  });
  app.post('/api/public/parse-address', (req: Request, res: Response) => {
    res.json(parseAddress(str(req.body?.address)));
  });
  app.post('/api/public/quote/:slug', (req: Request, res: Response) => {
    const company = publicCompany(req.params.slug);
    if (!company) { res.status(404).json({ error: 'الشركة غير موجودة' }); return; }
    const parsed = parseAddress(str(req.body?.address));
    const depot = { lat: Number(company.base_lat), lng: Number(company.base_lng) };
    const dest = req.body?.lat != null && req.body?.lng != null
      ? { lat: num(req.body.lat), lng: num(req.body.lng) } : estimateCoords(parsed, depot);
    const quote = feeFor(company, dest, parsed.city, Math.round(num(req.body?.itemsMinor)));
    res.json({ parsed, ...quote });
  });
  app.post('/api/public/order/:slug', (req: Request, res: Response) => {
    const company = publicCompany(req.params.slug);
    if (!company) { res.status(404).json({ error: 'الشركة غير موجودة' }); return; }
    if (!str(req.body?.customerName) || !str(req.body?.addressRaw ?? req.body?.address) || !str(req.body?.phone)) {
      res.status(400).json({ error: 'الاسم والهاتف والعنوان مطلوبة' }); return;
    }
    const order = createOrder(company, req.body, 'public');
    notify(db, Number(company.id), Number(order.id), String(order.phone),
      `استلمنا طلبك ${order.tracking_code}. رمز التسليم: ${order.delivery_code} — أعطه للسائق عند الاستلام.`);
    res.status(201).json({
      trackingCode: order.tracking_code, deliveryCode: order.delivery_code,
      totalMinor: order.total_minor, deliveryFeeMinor: order.delivery_fee_minor,
      status: order.status, parsed: JSON.parse(String(order.parsed_json)),
    });
  });
  app.get('/api/public/track/:code', (req: Request, res: Response) => {
    const order = db.prepare('SELECT * FROM orders WHERE tracking_code = ?')
      .get(req.params.code.toUpperCase()) as Row | undefined;
    if (!order) { res.status(404).json({ error: 'رمز التتبع غير موجود' }); return; }
    const company = companyOf(Number(order.company_id));
    const driver = order.driver_id
      ? db.prepare('SELECT name FROM drivers WHERE id = ?').get(Number(order.driver_id)) as Row : null;
    let position: number | null = null;
    if (order.driver_id && ['assigned', 'picked_up', 'out_for_delivery'].includes(String(order.status))) {
      const ahead = db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE company_id = ? AND driver_id = ?
        AND status IN ('assigned','picked_up','out_for_delivery')
        AND COALESCE(route_position, 999) < COALESCE(?, 999)`)
        .get(Number(order.company_id), Number(order.driver_id), order.route_position as number | null) as { n: number };
      position = ahead.n + 1;
    }
    res.json({
      trackingCode: order.tracking_code, status: order.status,
      companyName: company.name, city: order.city, area: order.area,
      driverFirstName: driver ? String(driver.name).split(' ')[0] : null,
      etaMinutes: order.eta_minutes, position,
      totalMinor: order.total_minor, currency: company.currency,
      timeline: [
        { status: 'new', at: order.created_at },
        { status: 'assigned', at: order.assigned_at },
        { status: 'picked_up', at: order.picked_at },
        { status: 'out_for_delivery', at: order.out_at },
        { status: 'delivered', at: order.delivered_at },
      ].filter((t) => t.at),
      failureReason: order.failure_reason,
    });
  });

  // ---------- Static client ----------
  const clientDir = join(process.cwd(), 'dist-client');
  if (existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) { next(); return; }
      res.sendFile(join(clientDir, 'index.html'));
    });
  }
  return app;
}

function toStop(o: Row): Stop {
  const windowEnd = o.window_end ? minutesFromNow(String(o.window_end)) : null;
  const windowStart = o.window_start ? minutesFromNow(String(o.window_start)) : null;
  return {
    id: Number(o.id), lat: Number(o.lat), lng: Number(o.lng),
    weightKg: Number(o.weight_kg ?? 1), windowStartMin: windowStart, windowEndMin: windowEnd,
  };
}

function minutesFromNow(iso: string): number | null {
  const t = Date.parse(iso.replace(' ', 'T'));
  return Number.isFinite(t) ? Math.round((t - Date.now()) / 60000) : null;
}

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}
