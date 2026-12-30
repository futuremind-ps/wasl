import type { Db } from './db.js';
import { hashPassword } from './auth.js';
import { deliveryCode, orderTotal, parseAddress, trackingCode } from './domain.js';

function todayAt(hoursAgo: number): string {
  const d = new Date(Date.now() - hoursAgo * 3600_000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

export function seedDemo(db: Db): boolean {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
  if (existing.n > 0) return false;

  const user = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?,?,?)')
    .run('مدير وصل', 'demo@wasl.app', hashPassword('demo1234'));
  const company = db.prepare(`INSERT INTO companies
    (owner_id, name, slug, city, base_lat, base_lng, base_fee_minor, per_km_minor, free_over_minor, commission_minor, currency)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(Number(user.lastInsertRowid), 'وصل إكسبريس', 'wasl-express', 'رام الله', 31.9038, 35.2034, 1500, 150, 30000, 500, 'ILS');
  const companyId = Number(company.lastInsertRowid);

  const zoneStmt = db.prepare('INSERT INTO zones (company_id, name, city, center_lat, center_lng, radius_km, fee_minor) VALUES (?,?,?,?,?,?,?)');
  zoneStmt.run(companyId, 'رام الله والبيرة', 'رام الله', 31.9038, 35.2034, 6, 1500);
  zoneStmt.run(companyId, 'بيرزيت والشمال', 'بيرزيت', 31.9758, 35.1986, 5, 2500);
  zoneStmt.run(companyId, 'بيت لحم', 'بيت لحم', 31.7054, 35.2024, 6, 3000);

  const driverStmt = db.prepare('INSERT INTO drivers (company_id, name, phone, vehicle, capacity_orders, capacity_kg, status) VALUES (?,?,?,?,?,?,?)');
  const drivers = [
    driverStmt.run(companyId, 'أحمد الخطيب', '+970599111222', 'سيارة', 18, 80, 'on_route'),
    driverStmt.run(companyId, 'محمد ناصر', '+970566333444', 'دراجة نارية', 12, 30, 'on_route'),
    driverStmt.run(companyId, 'خالد عمرو', '+970599555666', 'سيارة', 18, 80, 'available'),
    driverStmt.run(companyId, 'سامي حداد', '+970566777888', 'فان', 25, 200, 'available'),
  ].map((r) => Number(r.lastInsertRowid));

  interface SeedOrder {
    name: string; phone: string; address: string; lat: number; lng: number;
    items: string; itemsMinor: number; fee: number; status: string;
    driver?: number; position?: number; eta?: number; cash?: number; hoursAgo: number; fail?: string;
  }
  const orders: SeedOrder[] = [
    { name: 'أبو أحمد', phone: '0599123456', address: 'رام الله، حي الطيرة، شارع الإرسال، بجانب صيدلية النور، بناية السلام الطابق الثالث', lat: 31.908, lng: 35.192, items: 'أغراض سوبر ماركت', itemsMinor: 18500, fee: 1500, status: 'delivered', driver: 0, cash: 20000, hoursAgo: 5 },
    { name: 'أم ليلى', phone: '0566123987', address: 'البيرة، حي الجنان، مقابل مسجد الجنان، عمارة الأمل', lat: 31.918, lng: 35.21, items: 'ملابس أطفال', itemsMinor: 24000, fee: 1500, status: 'delivered', driver: 0, cash: 25500, hoursAgo: 4.5 },
    { name: 'يوسف حنا', phone: '0599555777', address: 'رام الله، الماصيون، شارع الكلية الأهلية، خلف فندق الميلينيوم', lat: 31.895, lng: 35.185, items: 'إلكترونيات', itemsMinor: 42000, fee: 0, status: 'delivered', driver: 1, cash: 42000, hoursAgo: 4 },
    { name: 'ريم الشريف', phone: '0599888000', address: 'رام الله، عين مصباح، بجانب جامعة بيرزيت؟ لا، قرب دوار المنارة', lat: 31.906, lng: 35.205, items: 'كتب', itemsMinor: 9500, fee: 1500, status: 'delivered', driver: 1, cash: 10500, hoursAgo: 3.5 },
    { name: 'عمر فاروق', phone: '0566777888', address: 'البيرة، حي الشرفة، شارع القدس، أمام مدرسة البيرة الثانوية', lat: 31.912, lng: 35.222, items: 'أدوات مطبخ', itemsMinor: 16000, fee: 1500, status: 'delivered', driver: 0, cash: 17500, hoursAgo: 3 },
    { name: 'هند عوض', phone: '0599111222', address: 'رام الله، حي البالوع، شارع مكة، بجانب برج فلسطين، الطابق الخامس', lat: 31.922, lng: 35.195, items: 'عطور', itemsMinor: 31000, fee: 0, status: 'out_for_delivery', driver: 0, position: 1, eta: 12, hoursAgo: 1.2 },
    { name: 'كريم سعد', phone: '0566333444', address: 'رام الله، حي الطيرة، مقابل مخبز الطيرة، بناية الياسمين', lat: 31.91, lng: 35.188, items: 'حذاء رياضي', itemsMinor: 22000, fee: 1500, status: 'out_for_delivery', driver: 0, position: 2, eta: 28, hoursAgo: 1.1 },
    { name: 'نور الدين', phone: '0599444555', address: 'البيرة، حي أم الشرايط، قرب مركز الشرطة', lat: 31.925, lng: 35.205, items: 'قطع غيار', itemsMinor: 13500, fee: 1500, status: 'out_for_delivery', driver: 1, position: 1, eta: 9, hoursAgo: 0.9 },
    { name: 'سارة منصور', phone: '0599666777', address: 'رام الله، حي الإرسال، شارع الإرسال، بجانب محطة الباصات', lat: 31.9, lng: 35.198, items: 'هدية', itemsMinor: 12000, fee: 1500, status: 'picked_up', driver: 1, position: 2, eta: 35, hoursAgo: 0.7 },
    { name: 'طارق زياد', phone: '0566888999', address: 'بيرزيت، البلدة القديمة، بجانب الجامعة، شارع الجامعة', lat: 31.976, lng: 35.199, items: 'لابتوب', itemsMinor: 185000, fee: 2500, status: 'assigned', driver: 2, position: 1, eta: 55, hoursAgo: 0.6 },
    { name: 'دانا خليل', phone: '0599000111', address: 'رام الله، حي الطيرة، خلف سوبر ماركت برافو', lat: 31.907, lng: 35.19, items: 'مكياج', itemsMinor: 8800, fee: 1500, status: 'assigned', driver: 2, position: 2, eta: 70, hoursAgo: 0.5 },
    { name: 'فادي نجار', phone: '0599222333', address: 'البيرة، حي الجنان، شارع النزهة، مقابل حديقة الجنان', lat: 31.915, lng: 35.213, items: 'ألعاب', itemsMinor: 14500, fee: 1500, status: 'new', hoursAgo: 0.4 },
    { name: 'لمى حسن', phone: '0566444555', address: 'رام الله، الماصيون، بجانب السفارة، عمارة الريحان الطابق الثاني', lat: 31.893, lng: 35.182, items: 'أثاث صغير', itemsMinor: 56000, fee: 0, status: 'new', hoursAgo: 0.3 },
    { name: 'زياد عودة', phone: '0599777888', address: 'رام الله، عين مصباح، شارع عين مصباح، قرب كنيسة اللاتين', lat: 31.904, lng: 35.207, items: 'قهوة وشاي', itemsMinor: 7200, fee: 1500, status: 'new', hoursAgo: 0.2 },
    { name: 'منى الشوا', phone: '0599333222', address: 'البيرة، حي الشرفة، بجانب مستشفى الهلال', lat: 31.91, lng: 35.218, items: 'أدوية', itemsMinor: 6400, fee: 1500, status: 'failed', driver: 1, fail: 'الزبون لا يرد على الهاتف', hoursAgo: 2 },
  ];

  const stmt = db.prepare(`INSERT INTO orders
    (company_id, driver_id, tracking_code, delivery_code, customer_name, phone, address_raw, parsed_json,
     city, area, landmark, lat, lng, items_desc, items_minor, delivery_fee_minor, total_minor, weight_kg,
     status, source, route_position, eta_minutes, failure_reason, cash_collected_minor,
     created_at, assigned_at, picked_at, out_at, delivered_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const used = new Set<string>();
  for (const o of orders) {
    let code = trackingCode();
    while (used.has(code)) code = trackingCode();
    used.add(code);
    const parsed = parseAddress(o.address);
    const created = todayAt(o.hoursAgo);
    const delivered = o.status === 'delivered' ? todayAt(Math.max(0.1, o.hoursAgo - 0.6)) : null;
    stmt.run(
      companyId, o.driver != null ? drivers[o.driver] : null, code, deliveryCode(),
      o.name, parsed.phone ?? o.phone, o.address, JSON.stringify(parsed),
      parsed.city, parsed.area, parsed.landmark, o.lat, o.lng, o.items,
      o.itemsMinor, o.fee, orderTotal(o.itemsMinor, o.fee, 0), 2,
      o.status, 'seed', o.position ?? null, o.eta ?? null, o.fail ?? null, o.cash ?? null,
      created,
      o.driver != null ? created : null,
      ['picked_up', 'out_for_delivery', 'delivered'].includes(o.status) ? created : null,
      ['out_for_delivery', 'delivered'].includes(o.status) ? created : null,
      delivered, created,
    );
  }
  return true;
}
