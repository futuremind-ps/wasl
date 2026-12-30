import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { seedDemo } from '../src/seed.js';

let server: Server;
let base = '';
let token = '';

async function req(path: string, options: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await fetch(base + path, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body == null ? undefined : JSON.stringify(options.body),
  });
  const text = await res.text();
  let data: any = {};
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers, text };
}

before(async () => {
  const db = openDb(':memory:');
  seedDemo(db);
  server = createApp(db).listen(0);
  const addr = server.address() as { port: number };
  base = `http://127.0.0.1:${addr.port}`;
  const login = await req('/api/auth/login', { method: 'POST', body: { email: 'demo@wasl.app', password: 'demo1234' } });
  token = login.data.token;
});
after(() => server.close());

test('health', async () => {
  const r = await req('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.service, 'wasl');
});

test('auth: demo login, wrong password, protected route', async () => {
  assert.ok(token);
  const bad = await req('/api/auth/login', { method: 'POST', body: { email: 'demo@wasl.app', password: 'wrong' } });
  assert.equal(bad.status, 401);
  const noAuth = await req('/api/orders');
  assert.equal(noAuth.status, 401);
  const me = await req('/api/me', { token });
  assert.equal(me.data.company.slug, 'wasl-express');
});

test('seed data present: drivers, zones, orders across statuses', async () => {
  const drivers = await req('/api/drivers', { token });
  assert.equal(drivers.data.length, 4);
  const zones = await req('/api/zones', { token });
  assert.equal(zones.data.length, 3);
  const orders = await req('/api/orders', { token });
  assert.ok(orders.data.length >= 14);
  const statuses = new Set(orders.data.map((o: any) => o.status));
  for (const s of ['new', 'assigned', 'out_for_delivery', 'delivered', 'failed']) assert.ok(statuses.has(s), s);
});

test('zone create + public fee quote uses zone', async () => {
  const zone = await req('/api/zones', {
    method: 'POST', token,
    body: { name: 'القدس', city: 'القدس', feeMinor: 4000 },
  });
  assert.equal(zone.status, 201);
  const quote = await req('/api/public/quote/wasl-express', {
    method: 'POST',
    body: { address: 'القدس، البلدة القديمة، بجانب باب الخليل', itemsMinor: 10000 },
  });
  assert.equal(quote.data.feeMinor, 4000);
  assert.equal(quote.data.zoneName, 'القدس');
  assert.equal(quote.data.parsed.city, 'القدس');
});

test('public order: parsed address, fee, codes, tracking', async () => {
  const r = await req('/api/public/order/wasl-express', {
    method: 'POST',
    body: {
      customerName: 'زبون جديد', phone: '0599111000',
      addressRaw: 'رام الله، حي الطيرة، بجانب صيدلية النور، الطابق الثاني',
      itemsDesc: 'طلب تجريبي', itemsMinor: 12000,
    },
  });
  assert.equal(r.status, 201);
  assert.match(r.data.trackingCode, /^WASL-/);
  assert.match(r.data.deliveryCode, /^\d{4}$/);
  assert.equal(r.data.deliveryFeeMinor, 1500); // Ramallah zone
  assert.equal(r.data.totalMinor, 13500);
  assert.equal(r.data.parsed.landmark.includes('صيدلية'), true);

  const track = await req(`/api/public/track/${r.data.trackingCode}`);
  assert.equal(track.data.status, 'new');
  assert.equal(track.data.companyName, 'وصل إكسبريس');
  const missing = await req('/api/public/track/WASL-XXXXXX');
  assert.equal(missing.status, 404);
});

test('dispatch optimize assigns all new orders with positions and ETAs', async () => {
  const beforeBoard = await req('/api/dispatch', { token });
  assert.ok(beforeBoard.data.unassigned.length >= 3);
  const r = await req('/api/dispatch/optimize', { method: 'POST', token, body: {} });
  assert.equal(r.status, 200);
  assert.equal(r.data.unassigned.length, 0);
  const stops = r.data.routes.flatMap((route: any) => route.stops);
  assert.ok(stops.length >= 6);
  for (const s of stops) {
    assert.ok(s.route_position >= 1);
    assert.ok(s.eta_minutes != null);
    assert.ok(s.driver_id != null);
  }
});

test('driver flow: wrong code rejected, right code delivers with cash', async () => {
  const board = await req('/api/dispatch', { token });
  const stop = board.data.routes.flatMap((r: any) => r.stops)
    .find((s: any) => s.status === 'assigned');
  assert.ok(stop, 'an assigned stop exists');
  const detail = await req(`/api/orders/${stop.id}`, { token });
  const code = detail.data.delivery_code;

  let r = await req(`/api/orders/${stop.id}/transition`, { method: 'POST', token, body: { status: 'delivered', deliveryCode: code } });
  assert.equal(r.status, 400, 'cannot skip statuses');
  r = await req(`/api/orders/${stop.id}/transition`, { method: 'POST', token, body: { status: 'picked_up' } });
  assert.equal(r.data.status, 'picked_up');
  r = await req(`/api/orders/${stop.id}/transition`, { method: 'POST', token, body: { status: 'out_for_delivery' } });
  assert.equal(r.data.status, 'out_for_delivery');

  const wrong = code === '0000' ? '1111' : '0000';
  r = await req(`/api/orders/${stop.id}/transition`, {
    method: 'POST', token, body: { status: 'delivered', deliveryCode: wrong },
  });
  assert.equal(r.status, 400);
  r = await req(`/api/orders/${stop.id}/transition`, {
    method: 'POST', token,
    body: { status: 'delivered', deliveryCode: code, cashCollectedMinor: detail.data.total_minor - 500 },
  });
  assert.equal(r.data.status, 'delivered');
  assert.equal(r.data.cash_collected_minor, detail.data.total_minor - 500);
  assert.ok(r.data.delivered_at);
});

test('failed requires reason, then returned', async () => {
  const board = await req('/api/dispatch', { token });
  const stop = board.data.routes.flatMap((r: any) => r.stops)
    .find((s: any) => s.status === 'assigned' || s.status === 'picked_up');
  assert.ok(stop);
  if (stop.status === 'assigned') {
    await req(`/api/orders/${stop.id}/transition`, { method: 'POST', token, body: { status: 'picked_up' } });
  }
  let r = await req(`/api/orders/${stop.id}/transition`, { method: 'POST', token, body: { status: 'failed' } });
  assert.equal(r.status, 400);
  r = await req(`/api/orders/${stop.id}/transition`, {
    method: 'POST', token, body: { status: 'failed', failureReason: 'العنوان غير واضح' },
  });
  assert.equal(r.data.status, 'failed');
  r = await req(`/api/orders/${stop.id}/transition`, { method: 'POST', token, body: { status: 'returned' } });
  assert.equal(r.data.status, 'returned');
});

test('tracking shows driver, position and timeline after dispatch', async () => {
  const orders = await req('/api/orders?status=out_for_delivery', { token });
  assert.ok(orders.data.length >= 1);
  const track = await req(`/api/public/track/${orders.data[0].tracking_code}`);
  assert.equal(track.data.status, 'out_for_delivery');
  assert.ok(track.data.driverFirstName);
  assert.ok(track.data.position >= 1);
  assert.ok(track.data.timeline.length >= 3);
});

test('reconciliation: totals, settle, CSV with BOM', async () => {
  const r = await req('/api/reconciliation', { token });
  assert.equal(r.status, 200);
  assert.ok(r.data.rows.length >= 2);
  assert.ok(r.data.totals.expectedMinor > 0);
  // Seed includes one 500-minor short collection (ريم) plus test delivery short 500.
  assert.ok(r.data.totals.discrepancyMinor <= -500);
  const row = r.data.rows[0];
  const settle = await req('/api/reconciliation/settle', {
    method: 'POST', token, body: { driverId: row.driver.id, date: r.data.date },
  });
  assert.equal(settle.data.expected_minor, row.expectedMinor);
  const again = await req('/api/reconciliation', { token });
  assert.ok(again.data.rows.find((x: any) => x.driver.id === row.driver.id).settlement);

  const csvRes = await fetch(`${base}/api/reconciliation/export.csv?date=${r.data.date}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const bytes = new Uint8Array(await csvRes.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM');
  assert.match(new TextDecoder().decode(bytes), /driver,date,delivered/);
});

test('CSV import creates orders', async () => {
  const csv = 'customer_name,phone,address,items,amount\n' +
    'أبو سامر,0599222000,"رام الله، حي البالوع، بجانب البرج",أغراض,90\n' +
    'أم كريم,0566333000,"البيرة، حي الجنان، مقابل المسجد",ملابس,140';
  const r = await req('/api/orders/import', { method: 'POST', token, body: { csv } });
  assert.equal(r.data.created, 2);
  assert.deepEqual(r.data.errors, []);
  const orders = await req('/api/orders?q=أبو سامر', { token });
  assert.equal(orders.data.length, 1);
  assert.equal(orders.data[0].items_minor, 9000);
});

test('company isolation: second company sees nothing of the first', async () => {
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'شركة ثانية', email: 'other@wasl.app', password: 'secret123', companyName: 'توصيل سريع', city: 'نابلس' },
  });
  assert.equal(reg.status, 201);
  const other = reg.data.token;
  const orders = await req('/api/orders', { token: other });
  assert.equal(orders.data.length, 0);
  const drivers = await req('/api/drivers', { token: other });
  assert.equal(drivers.data.length, 0);
  const demoOrders = await req('/api/orders', { token });
  const stolen = await req(`/api/orders/${demoOrders.data[0].id}`, { token: other });
  assert.equal(stolen.status, 404);
  const dup = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'x', email: 'other@wasl.app', password: 'secret123', companyName: 'y' },
  });
  assert.equal(dup.status, 409);
});

test('dashboard and reports shape', async () => {
  const dash = await req('/api/dashboard', { token });
  assert.ok(dash.data.kpis.deliveredToday >= 5);
  assert.equal(dash.data.volume.length, 14);
  assert.ok(dash.data.topZones.length >= 1);
  const reports = await req('/api/reports', { token });
  assert.equal(reports.data.perDriver.length, 4);
  const notifs = await req('/api/notifications', { token });
  assert.ok(notifs.data.length >= 1);
  const auditLog = await req('/api/audit', { token });
  assert.ok(auditLog.data.length >= 1);
});

test('manual assign and unassign', async () => {
  const created = await req('/api/orders', {
    method: 'POST', token,
    body: { customerName: 'يدوي', phone: '0599000999', addressRaw: 'رام الله، عين مصباح، قرب الدوار', itemsMinor: 5000 },
  });
  assert.equal(created.status, 201);
  const drivers = await req('/api/drivers', { token });
  const assigned = await req(`/api/orders/${created.data.id}/assign`, {
    method: 'POST', token, body: { driverId: drivers.data[2].id },
  });
  assert.equal(assigned.data.status, 'assigned');
  const unassigned = await req(`/api/orders/${created.data.id}/assign`, {
    method: 'POST', token, body: { driverId: null },
  });
  assert.equal(unassigned.data.status, 'new');
});
