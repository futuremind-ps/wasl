// Wasl domain engine: Arabic address parsing, route optimization, COD math.
// Pure and dependency-free so every rule is unit-testable.

export interface CityInfo { name: string; aliases: string[]; lat: number; lng: number; country: string }

export const CITIES: CityInfo[] = [
  { name: 'رام الله', aliases: ['رام الله', 'رامالله', 'ramallah'], lat: 31.9038, lng: 35.2034, country: 'PS' },
  { name: 'البيرة', aliases: ['البيرة', 'البيره', 'al-bireh', 'albireh'], lat: 31.9167, lng: 35.2167, country: 'PS' },
  { name: 'بيرزيت', aliases: ['بيرزيت', 'birzeit'], lat: 31.9758, lng: 35.1986, country: 'PS' },
  { name: 'القدس', aliases: ['القدس', 'jerusalem'], lat: 31.7683, lng: 35.2137, country: 'PS' },
  { name: 'نابلس', aliases: ['نابلس', 'nablus'], lat: 32.2211, lng: 35.2544, country: 'PS' },
  { name: 'الخليل', aliases: ['الخليل', 'hebron'], lat: 31.5326, lng: 35.0958, country: 'PS' },
  { name: 'بيت لحم', aliases: ['بيت لحم', 'بيتلحم', 'bethlehem'], lat: 31.7054, lng: 35.2024, country: 'PS' },
  { name: 'جنين', aliases: ['جنين', 'jenin'], lat: 32.4614, lng: 35.3006, country: 'PS' },
  { name: 'طولكرم', aliases: ['طولكرم', 'tulkarm'], lat: 32.3104, lng: 35.0286, country: 'PS' },
  { name: 'قلقيلية', aliases: ['قلقيلية', 'قلقيليه', 'qalqilya'], lat: 32.1896, lng: 34.9706, country: 'PS' },
  { name: 'أريحا', aliases: ['أريحا', 'اريحا', 'jericho'], lat: 31.8611, lng: 35.4619, country: 'PS' },
  { name: 'غزة', aliases: ['غزة', 'غزه', 'gaza'], lat: 31.5017, lng: 34.4668, country: 'PS' },
  { name: 'عمّان', aliases: ['عمّان', 'عمان', 'amman'], lat: 31.9454, lng: 35.9284, country: 'JO' },
  { name: 'إربد', aliases: ['إربد', 'اربد', 'irbid'], lat: 32.5556, lng: 35.85, country: 'JO' },
  { name: 'الزرقاء', aliases: ['الزرقاء', 'الزرقا', 'zarqa'], lat: 32.0728, lng: 36.088, country: 'JO' },
  { name: 'العقبة', aliases: ['العقبة', 'العقبه', 'aqaba'], lat: 29.5267, lng: 35.0078, country: 'JO' },
  { name: 'القاهرة', aliases: ['القاهرة', 'القاهره', 'cairo'], lat: 30.0444, lng: 31.2357, country: 'EG' },
  { name: 'الجيزة', aliases: ['الجيزة', 'الجيزه', 'giza'], lat: 30.0131, lng: 31.2089, country: 'EG' },
  { name: 'الإسكندرية', aliases: ['الإسكندرية', 'الاسكندرية', 'الاسكندريه', 'alexandria'], lat: 31.2001, lng: 29.9187, country: 'EG' },
  { name: 'الرياض', aliases: ['الرياض', 'riyadh'], lat: 24.7136, lng: 46.6753, country: 'SA' },
  { name: 'جدة', aliases: ['جدة', 'جده', 'jeddah'], lat: 21.4858, lng: 39.1925, country: 'SA' },
  { name: 'الدمام', aliases: ['الدمام', 'dammam'], lat: 26.4207, lng: 50.0888, country: 'SA' },
  { name: 'مكة', aliases: ['مكة', 'مكه', 'mecca', 'makkah'], lat: 21.3891, lng: 39.8579, country: 'SA' },
];

export function normalizeDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

export function normalizeArabic(s: string): string {
  return normalizeDigits(s)
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/ـ/g, '')
    .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .toLowerCase().trim();
}

export interface PhoneResult { normalized: string | null; valid: boolean; country: string | null }

export function normalizePhone(raw: string): PhoneResult {
  let d = normalizeDigits(raw).replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  const digits = d.replace(/\D/g, '');
  const intl = (cc: string, rest: string, country: string): PhoneResult => ({
    normalized: `+${cc}${rest}`, valid: rest.length >= 8 && rest.length <= 10, country,
  });
  if (d.startsWith('+')) {
    if (digits.startsWith('970')) return intl('970', digits.slice(3), 'PS');
    if (digits.startsWith('972')) return intl('972', digits.slice(3), 'PS');
    if (digits.startsWith('962')) return intl('962', digits.slice(3), 'JO');
    if (digits.startsWith('20')) return intl('20', digits.slice(2), 'EG');
    if (digits.startsWith('966')) return intl('966', digits.slice(3), 'SA');
    return { normalized: '+' + digits, valid: digits.length >= 9, country: null };
  }
  // Local formats. Palestinian mobiles 059/056 are the home market default.
  if (/^05[69]\d{7}$/.test(digits)) return intl('970', digits.slice(1), 'PS');
  if (/^07[789]\d{7}$/.test(digits)) return intl('962', digits.slice(1), 'JO');
  if (/^01[0125]\d{8}$/.test(digits)) return intl('20', digits.slice(1), 'EG');
  if (/^05\d{8}$/.test(digits)) return intl('966', digits.slice(1), 'SA');
  if (/^0\d{8,9}$/.test(digits)) return intl('970', digits.slice(1), 'PS');
  return { normalized: null, valid: false, country: null };
}

export interface ParsedAddress {
  raw: string;
  city: string | null;
  cityLat: number | null;
  cityLng: number | null;
  area: string | null;
  street: string | null;
  building: string | null;
  floor: string | null;
  landmark: string | null;
  phone: string | null;
  notes: string | null;
  confidence: number;
}

const LANDMARK_RE = /(بجانب|بالقرب من|قرب|مقابل|خلف|أمام|امام|جنب|عند|قبال)\s+([^،,؛;]+)/;
const FLOOR_WORDS: Record<string, string> = {
  'الأرضي': '0', 'الارضي': '0', 'الأول': '1', 'الاول': '1', 'الثاني': '2', 'الثالث': '3',
  'الرابع': '4', 'الخامس': '5', 'السادس': '6', 'السابع': '7', 'الثامن': '8', 'التاسع': '9', 'العاشر': '10',
};

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/^[-–—\s]+|[-–—\s]+$/g, '').trim();
}

export function parseAddress(rawInput: string): ParsedAddress {
  const raw = rawInput.trim();
  const text = normalizeDigits(raw);
  const norm = normalizeArabic(text);
  let rest = text;

  // Phone anywhere in the text.
  let phone: string | null = null;
  const phoneMatch = text.match(/(?:\+|00)?\d[\d\s-]{7,}\d/);
  if (phoneMatch) {
    const p = normalizePhone(phoneMatch[0]);
    if (p.valid) { phone = p.normalized; rest = rest.replace(phoneMatch[0], ' '); }
  }

  // Notes after ملاحظة: or in parentheses.
  let notes: string | null = null;
  const noteMatch = rest.match(/ملاحظة\s*[:：]\s*(.+)$/) || rest.match(/\(([^)]+)\)/);
  if (noteMatch) { notes = clean(noteMatch[1]); rest = rest.replace(noteMatch[0], ' '); }

  // Landmark phrase — the heart of Arab addressing.
  let landmark: string | null = null;
  const lm = rest.match(LANDMARK_RE);
  if (lm) {
    landmark = clean(`${lm[1]} ${lm[2].split(/\s+(?:طابق|الطابق|بناية|عمارة|برج)\b/)[0]}`);
    rest = rest.replace(lm[0], ' ');
  }

  // Building / floor.
  let building: string | null = null;
  const bMatch = rest.match(/(?:بناية|عمارة|برج)\s+([^\s،,]+)/);
  if (bMatch) { building = clean(bMatch[0]); rest = rest.replace(bMatch[0], ' '); }
  let floor: string | null = null;
  const fMatch = rest.match(/(?:الطابق|طابق)\s+([^\s،,]+)/);
  if (fMatch) {
    floor = FLOOR_WORDS[fMatch[1]] ?? (/^\d+$/.test(fMatch[1]) ? fMatch[1] : fMatch[1]);
    rest = rest.replace(fMatch[0], ' ');
  }

  // Street.
  let street: string | null = null;
  const sMatch = rest.match(/(?:شارع|طريق|جادة)\s+([^،,؛;]+)/);
  if (sMatch) {
    street = clean(sMatch[0].split(/\s+(?:بناية|عمارة|برج|طابق|الطابق)\b/)[0]);
    rest = rest.replace(sMatch[0], ' ');
  }

  // City: longest alias match wins (بيت لحم before لحم-style partials).
  // Earliest mention wins (القدس، بجانب باب الخليل is Jerusalem, not Hebron);
  // longest alias breaks ties at the same position.
  let city: CityInfo | null = null;
  let bestIdx = Infinity;
  let bestLen = 0;
  for (const c of CITIES) {
    for (const alias of c.aliases) {
      const a = normalizeArabic(alias);
      const idx = norm.indexOf(a);
      if (idx >= 0 && (idx < bestIdx || (idx === bestIdx && a.length > bestLen))) {
        city = c; bestIdx = idx; bestLen = a.length;
      }
    }
  }
  if (city) {
    for (const alias of city.aliases) {
      const idx = normalizeArabic(rest).indexOf(normalizeArabic(alias));
      if (idx >= 0) { rest = rest.slice(0, idx) + ' ' + rest.slice(idx + alias.length); break; }
    }
  }

  // Area: first remaining meaningful segment.
  const segments = rest.split(/[،,؛;\-–—/]/).map(clean)
    .filter((s) => s.length >= 2 && !/^(حي|منطقة|ضاحية)$/.test(s));
  let area: string | null = null;
  for (const seg of segments) {
    const stripped = seg.replace(/^(حي|منطقة|ضاحية)\s+/, '');
    if (stripped.length >= 2) { area = clean(stripped); break; }
  }

  let confidence = 0;
  if (city) confidence += 0.35;
  if (area) confidence += 0.2;
  if (street) confidence += 0.15;
  if (landmark) confidence += 0.2;
  if (building || floor) confidence += 0.05;
  if (phone) confidence += 0.05;

  return {
    raw, city: city?.name ?? null, cityLat: city?.lat ?? null, cityLng: city?.lng ?? null,
    area, street, building, floor, landmark, phone, notes,
    confidence: Math.round(Math.min(1, confidence) * 100) / 100,
  };
}

/** Deterministic jitter around a city center when no coordinates are given. */
export function estimateCoords(parsed: ParsedAddress, fallback: { lat: number; lng: number }): { lat: number; lng: number } {
  const base = parsed.cityLat != null && parsed.cityLng != null
    ? { lat: parsed.cityLat, lng: parsed.cityLng } : fallback;
  let h = 0;
  const seed = parsed.raw || 'wasl';
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const dLat = ((h % 1000) / 1000 - 0.5) * 0.03;
  const dLng = (((h >> 10) % 1000) / 1000 - 0.5) * 0.03;
  return { lat: Math.round((base.lat + dLat) * 1e6) / 1e6, lng: Math.round((base.lng + dLng) * 1e6) / 1e6 };
}

// ---------- Geo + routing ----------

export interface Point { lat: number; lng: number }

export function haversineKm(a: Point, b: Point): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export interface Stop extends Point {
  id: number;
  weightKg?: number;
  windowStartMin?: number | null; // minutes from route start
  windowEndMin?: number | null;
}

export interface RouteStop extends Stop {
  position: number;
  distanceFromPrevKm: number;
  etaMinutes: number; // minutes from route start
  lateMinutes: number;
}

export interface RouteResult {
  stops: RouteStop[];
  totalKm: number;
  totalMinutes: number;
  objective: number;
}

export interface RouteOptions {
  speedKmh?: number;
  serviceMinutes?: number;
  latePenaltyPerMin?: number; // km-equivalent penalty per late minute
}

function evaluate(order: Stop[], depot: Point, opts: Required<RouteOptions>): RouteResult {
  let prev: Point = depot;
  let time = 0;
  let totalKm = 0;
  let objective = 0;
  const stops: RouteStop[] = order.map((s, i) => {
    const d = haversineKm(prev, s);
    totalKm += d;
    objective += d;
    time += (d / opts.speedKmh) * 60;
    if (s.windowStartMin != null && time < s.windowStartMin) time = s.windowStartMin;
    const late = s.windowEndMin != null ? Math.max(0, time - s.windowEndMin) : 0;
    objective += late * opts.latePenaltyPerMin;
    const eta = time;
    time += opts.serviceMinutes;
    prev = s;
    return { ...s, position: i + 1, distanceFromPrevKm: round2(d), etaMinutes: Math.round(eta), lateMinutes: Math.round(late) };
  });
  return { stops, totalKm: round2(totalKm), totalMinutes: Math.round(time), objective: round2(objective) };
}

function nearestNeighbor(stops: Stop[], depot: Point): Stop[] {
  const remaining = [...stops];
  const order: Stop[] = [];
  let prev: Point = depot;
  while (remaining.length) {
    let best = 0;
    let bestD = Infinity;
    remaining.forEach((s, i) => {
      const d = haversineKm(prev, s);
      if (d < bestD) { bestD = d; best = i; }
    });
    const [next] = remaining.splice(best, 1);
    order.push(next);
    prev = next;
  }
  return order;
}

export function optimizeRoute(stops: Stop[], depot: Point, options: RouteOptions = {}): RouteResult {
  const opts: Required<RouteOptions> = {
    speedKmh: options.speedKmh ?? 30,
    serviceMinutes: options.serviceMinutes ?? 8,
    latePenaltyPerMin: options.latePenaltyPerMin ?? 2,
  };
  if (!stops.length) return { stops: [], totalKm: 0, totalMinutes: 0, objective: 0 };
  let order = nearestNeighbor(stops, depot);
  let best = evaluate(order, depot, opts);
  // 2-opt improvement on the full objective (distance + lateness).
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const candidate = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        const result = evaluate(candidate, depot, opts);
        if (result.objective < best.objective - 1e-9) {
          order = candidate;
          best = result;
          improved = true;
        }
      }
    }
  }
  return best;
}

export interface DriverCapacity { id: number; capacityOrders: number; capacityKg: number }

export interface Assignment {
  driverId: number;
  route: RouteResult;
  orderIds: number[];
}

export function assignOrders(
  orders: Stop[], drivers: DriverCapacity[], depot: Point, options: RouteOptions = {},
): { assignments: Assignment[]; unassigned: number[] } {
  const loads = new Map<number, Stop[]>(drivers.map((d) => [d.id, []]));
  const unassigned: number[] = [];
  // Earliest deadline first so time windows get first pick of capacity.
  const sorted = [...orders].sort((a, b) =>
    (a.windowEndMin ?? Infinity) - (b.windowEndMin ?? Infinity) || a.id - b.id);
  for (const order of sorted) {
    let bestDriver: number | null = null;
    let bestCost = Infinity;
    for (const driver of drivers) {
      const load = loads.get(driver.id)!;
      if (load.length >= driver.capacityOrders) continue;
      const kg = load.reduce((s, o) => s + (o.weightKg ?? 0), 0) + (order.weightKg ?? 0);
      if (kg > driver.capacityKg) continue;
      const before = optimizeRoute(load, depot, options).objective;
      const after = optimizeRoute([...load, order], depot, options).objective;
      // Marginal cost + small balance term so work spreads across drivers.
      const cost = after - before + load.length * 0.35;
      if (cost < bestCost) { bestCost = cost; bestDriver = driver.id; }
    }
    if (bestDriver == null) unassigned.push(order.id);
    else loads.get(bestDriver)!.push(order);
  }
  const assignments = drivers
    .filter((d) => loads.get(d.id)!.length > 0)
    .map((d) => {
      const route = optimizeRoute(loads.get(d.id)!, depot, options);
      return { driverId: d.id, route, orderIds: route.stops.map((s) => s.id) };
    });
  return { assignments, unassigned };
}

// ---------- Money (integer minor units) ----------

export interface FeeRules { baseFeeMinor: number; perKmMinor: number; freeOverMinor: number }
export interface ZoneLike {
  name: string; city: string | null; centerLat: number | null; centerLng: number | null;
  radiusKm: number | null; feeMinor: number | null; active: number;
}

export function quoteFee(input: {
  rules: FeeRules; zones: ZoneLike[]; depot: Point; dest: Point;
  city: string | null; itemsMinor: number;
}): { feeMinor: number; distanceKm: number; zoneName: string | null; free: boolean } {
  const distanceKm = round2(haversineKm(input.depot, input.dest));
  if (input.rules.freeOverMinor > 0 && input.itemsMinor >= input.rules.freeOverMinor) {
    return { feeMinor: 0, distanceKm, zoneName: null, free: true };
  }
  for (const z of input.zones) {
    if (!z.active) continue;
    const cityMatch = z.city != null && input.city != null &&
      normalizeArabic(z.city) === normalizeArabic(input.city);
    const radiusMatch = z.centerLat != null && z.centerLng != null && z.radiusKm != null &&
      haversineKm({ lat: z.centerLat, lng: z.centerLng }, input.dest) <= z.radiusKm;
    if ((cityMatch || radiusMatch) && z.feeMinor != null) {
      return { feeMinor: z.feeMinor, distanceKm, zoneName: z.name, free: false };
    }
  }
  const feeMinor = Math.round(input.rules.baseFeeMinor + input.rules.perKmMinor * distanceKm);
  return { feeMinor, distanceKm, zoneName: null, free: false };
}

export function orderTotal(itemsMinor: number, feeMinor: number, discountMinor: number): number {
  return Math.max(0, Math.round(itemsMinor) + Math.round(feeMinor) - Math.round(discountMinor));
}

export interface Reconciliation {
  deliveredCount: number;
  expectedMinor: number;
  collectedMinor: number;
  discrepancyMinor: number;
  commissionMinor: number;
  netToCompanyMinor: number;
}

export function reconcile(
  delivered: { totalMinor: number; cashCollectedMinor: number | null }[],
  commissionPerDeliveryMinor: number,
): Reconciliation {
  const expectedMinor = delivered.reduce((s, o) => s + o.totalMinor, 0);
  const collectedMinor = delivered.reduce((s, o) => s + (o.cashCollectedMinor ?? o.totalMinor), 0);
  const commissionMinor = delivered.length * commissionPerDeliveryMinor;
  return {
    deliveredCount: delivered.length,
    expectedMinor,
    collectedMinor,
    discrepancyMinor: collectedMinor - expectedMinor,
    commissionMinor,
    netToCompanyMinor: collectedMinor - commissionMinor,
  };
}

// ---------- Codes ----------

const TRACKING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function trackingCode(rand: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += TRACKING_ALPHABET[Math.floor(rand() * TRACKING_ALPHABET.length)];
  return `WASL-${code}`;
}

export function deliveryCode(rand: () => number = Math.random): string {
  return String(Math.floor(rand() * 10000)).padStart(4, '0');
}

export function slugify(input: string): string {
  const s = normalizeArabic(input).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'company';
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
