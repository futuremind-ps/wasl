import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assignOrders, deliveryCode, estimateCoords, haversineKm, normalizePhone,
  optimizeRoute, orderTotal, parseAddress, quoteFee, reconcile, slugify, trackingCode,
} from '../src/domain.js';

const DEPOT = { lat: 31.9038, lng: 35.2034 };

// ----- Address parser -----
test('parser: full landmark address', () => {
  const p = parseAddress('رام الله، حي الطيرة، شارع الإرسال، بجانب صيدلية النور، بناية السلام الطابق الثالث');
  assert.equal(p.city, 'رام الله');
  assert.equal(p.area, 'الطيرة');
  assert.match(p.street!, /الإرسال/);
  assert.match(p.landmark!, /صيدلية النور/);
  assert.match(p.building!, /السلام/);
  assert.equal(p.floor, '3');
  assert.ok(p.confidence >= 0.9);
});

test('parser: مقابل + phone extraction', () => {
  const p = parseAddress('البيرة، حي الجنان، مقابل مسجد الجنان، هاتف 0599123456');
  assert.equal(p.city, 'البيرة');
  assert.match(p.landmark!, /مسجد الجنان/);
  assert.equal(p.phone, '+970599123456');
});

test('parser: Arabic-Indic digits in phone and floor', () => {
  const p = parseAddress('نابلس، شارع رفيديا، الطابق ٥، ٠٥٩٩٨٨٨٧٧٧');
  assert.equal(p.city, 'نابلس');
  assert.equal(p.floor, '5');
  assert.equal(p.phone, '+970599888777');
});

test('parser: خلف / أمام landmarks and notes', () => {
  const p = parseAddress('الخليل، حي الجامعة، خلف جامعة الخليل (اتصل قبل الوصول)');
  assert.equal(p.city, 'الخليل');
  assert.match(p.landmark!, /جامعة الخليل/);
  assert.equal(p.notes, 'اتصل قبل الوصول');
  const p2 = parseAddress('عمّان، جبل الحسين، أمام مستشفى الأردن، ملاحظة: الباب الأخضر');
  assert.equal(p2.city, 'عمّان');
  assert.match(p2.landmark!, /مستشفى/);
  assert.equal(p2.notes, 'الباب الأخضر');
});

test('parser: longest city match and missing city low confidence', () => {
  assert.equal(parseAddress('بيت لحم، شارع المهد').city, 'بيت لحم');
  const p = parseAddress('بجانب الدكان');
  assert.equal(p.city, null);
  assert.ok(p.confidence < 0.5);
});

test('parser: Egyptian and Saudi cities', () => {
  assert.equal(parseAddress('القاهرة، مدينة نصر، شارع عباس العقاد').city, 'القاهرة');
  assert.equal(parseAddress('الرياض، حي الملز، قرب الاستاد').city, 'الرياض');
});

test('phone normalization variants', () => {
  assert.equal(normalizePhone('0599123456').normalized, '+970599123456');
  assert.equal(normalizePhone('0566123456').country, 'PS');
  assert.equal(normalizePhone('+972599123456').normalized, '+972599123456');
  assert.equal(normalizePhone('00970599123456').normalized, '+970599123456');
  assert.equal(normalizePhone('0791234567').normalized, '+962791234567');
  assert.equal(normalizePhone('01012345678').normalized, '+201012345678');
  assert.equal(normalizePhone('123').valid, false);
});

test('estimateCoords stays near city center and is deterministic', () => {
  const p = parseAddress('رام الله، حي الطيرة، بجانب الصيدلية');
  const a = estimateCoords(p, DEPOT);
  const b = estimateCoords(p, DEPOT);
  assert.deepEqual(a, b);
  assert.ok(haversineKm(a, DEPOT) < 3);
});

// ----- Geo / routing -----
test('haversine: Ramallah to Jerusalem ~15km', () => {
  const d = haversineKm(DEPOT, { lat: 31.7683, lng: 35.2137 });
  assert.ok(d > 13 && d < 17, `got ${d}`);
  assert.equal(haversineKm(DEPOT, DEPOT), 0);
});

test('route: nearest stops ordered, ETAs monotonic', () => {
  const route = optimizeRoute([
    { id: 1, lat: 31.95, lng: 35.20 },
    { id: 2, lat: 31.91, lng: 35.20 },
    { id: 3, lat: 31.93, lng: 35.20 },
  ], DEPOT);
  assert.deepEqual(route.stops.map((s) => s.id), [2, 3, 1]);
  const etas = route.stops.map((s) => s.etaMinutes);
  assert.ok(etas[0] <= etas[1] && etas[1] <= etas[2]);
  assert.ok(route.totalKm > 0 && route.totalMinutes > etas[2]);
});

test('route: 2-opt improves a crossed route', () => {
  // Four corners of a square; input order crosses the square diagonally.
  const stops = [
    { id: 1, lat: 31.92, lng: 35.19 },
    { id: 2, lat: 31.89, lng: 35.22 },
    { id: 3, lat: 31.92, lng: 35.22 },
    { id: 4, lat: 31.89, lng: 35.19 },
  ];
  const route = optimizeRoute(stops, DEPOT);
  // Perimeter tour should be well under the crossed tour (~9km+).
  assert.ok(route.totalKm < 11.5, `totalKm ${route.totalKm} (crossed tour is ~14.2)`);
  assert.equal(route.stops.length, 4);
});

test('route: time window lateness is penalized and avoided when possible', () => {
  const route = optimizeRoute([
    { id: 1, lat: 31.91, lng: 35.20, windowEndMin: 600 },
    { id: 2, lat: 31.93, lng: 35.20, windowEndMin: 12 },
  ], DEPOT);
  assert.equal(route.stops[0].id, 2, 'urgent stop first');
  assert.equal(route.stops[0].lateMinutes, 0);
});

test('route: empty and single stop', () => {
  assert.equal(optimizeRoute([], DEPOT).totalKm, 0);
  const one = optimizeRoute([{ id: 9, lat: 31.91, lng: 35.21 }], DEPOT);
  assert.equal(one.stops[0].position, 1);
  assert.ok(one.stops[0].etaMinutes > 0);
});

test('assign: capacity by orders respected, overflow unassigned', () => {
  const orders = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, lat: 31.90 + i * 0.01, lng: 35.20 }));
  const { assignments, unassigned } = assignOrders(orders, [
    { id: 1, capacityOrders: 2, capacityKg: 100 },
    { id: 2, capacityOrders: 2, capacityKg: 100 },
  ], DEPOT);
  const assigned = assignments.reduce((s, a) => s + a.orderIds.length, 0);
  assert.equal(assigned, 4);
  assert.equal(unassigned.length, 2);
  for (const a of assignments) assert.ok(a.orderIds.length <= 2);
});

test('assign: capacity by weight respected', () => {
  const { assignments, unassigned } = assignOrders([
    { id: 1, lat: 31.91, lng: 35.20, weightKg: 40 },
    { id: 2, lat: 31.92, lng: 35.20, weightKg: 40 },
    { id: 3, lat: 31.93, lng: 35.20, weightKg: 40 },
  ], [{ id: 1, capacityOrders: 10, capacityKg: 90 }], DEPOT);
  assert.equal(assignments[0].orderIds.length, 2);
  assert.deepEqual(unassigned.length, 1);
});

test('assign: load spreads across drivers', () => {
  const orders = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, lat: 31.90 + (i % 4) * 0.01, lng: 35.19 + Math.floor(i / 4) * 0.02 }));
  const { assignments, unassigned } = assignOrders(orders, [
    { id: 1, capacityOrders: 10, capacityKg: 100 },
    { id: 2, capacityOrders: 10, capacityKg: 100 },
  ], DEPOT);
  assert.equal(unassigned.length, 0);
  assert.equal(assignments.length, 2);
  for (const a of assignments) assert.ok(a.orderIds.length >= 2, 'balanced');
});

// ----- Money -----
const RULES = { baseFeeMinor: 1500, perKmMinor: 150, freeOverMinor: 30000 };

test('fee: distance-based when no zone', () => {
  const q = quoteFee({ rules: RULES, zones: [], depot: DEPOT, dest: { lat: 31.9758, lng: 35.1986 }, city: 'بيرزيت', itemsMinor: 10000 });
  assert.ok(q.distanceKm > 7 && q.distanceKm < 9);
  assert.equal(q.feeMinor, Math.round(1500 + 150 * q.distanceKm));
  assert.equal(q.free, false);
});

test('fee: zone override by city and by radius', () => {
  const zones = [
    { name: 'رام الله', city: 'رام الله', centerLat: null, centerLng: null, radiusKm: null, feeMinor: 1200, active: 1 },
    { name: 'قريب', city: null, centerLat: DEPOT.lat, centerLng: DEPOT.lng, radiusKm: 3, feeMinor: 900, active: 1 },
  ];
  const byCity = quoteFee({ rules: RULES, zones, depot: DEPOT, dest: { lat: 32.2, lng: 35.2 }, city: 'رام الله', itemsMinor: 1000 });
  assert.equal(byCity.feeMinor, 1200);
  assert.equal(byCity.zoneName, 'رام الله');
  const byRadius = quoteFee({ rules: RULES, zones: [zones[1]], depot: DEPOT, dest: { lat: 31.91, lng: 35.21 }, city: 'نابلس', itemsMinor: 1000 });
  assert.equal(byRadius.feeMinor, 900);
});

test('fee: free over threshold, inactive zone ignored', () => {
  const free = quoteFee({ rules: RULES, zones: [], depot: DEPOT, dest: { lat: 32.2, lng: 35.2 }, city: null, itemsMinor: 30000 });
  assert.equal(free.feeMinor, 0);
  assert.equal(free.free, true);
  const inactive = quoteFee({
    rules: RULES, depot: DEPOT, dest: DEPOT, city: 'رام الله', itemsMinor: 1000,
    zones: [{ name: 'x', city: 'رام الله', centerLat: null, centerLng: null, radiusKm: null, feeMinor: 100, active: 0 }],
  });
  assert.equal(inactive.feeMinor, 1500);
});

test('order total and COD reconciliation math', () => {
  assert.equal(orderTotal(10000, 1500, 500), 11000);
  assert.equal(orderTotal(100, 0, 500), 0);
  const rec = reconcile([
    { totalMinor: 20000, cashCollectedMinor: 20000 },
    { totalMinor: 15000, cashCollectedMinor: 14500 },
    { totalMinor: 10000, cashCollectedMinor: null },
  ], 500);
  assert.equal(rec.deliveredCount, 3);
  assert.equal(rec.expectedMinor, 45000);
  assert.equal(rec.collectedMinor, 44500);
  assert.equal(rec.discrepancyMinor, -500);
  assert.equal(rec.commissionMinor, 1500);
  assert.equal(rec.netToCompanyMinor, 43000);
});

test('codes format and slugify', () => {
  assert.match(trackingCode(() => 0), /^WASL-A{6}$/);
  assert.match(trackingCode(), /^WASL-[A-Z2-9]{6}$/);
  assert.equal(deliveryCode(() => 0), '0000');
  assert.match(deliveryCode(), /^\d{4}$/);
  assert.equal(slugify('Wasl Express!'), 'wasl-express');
});
