import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { api, getToken, money, setToken, STATUS_AR, type Row } from './api';

function useToast() {
  const [toast, setToast] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 3400);
  }, []);
  return { toast, show };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
function Badge({ status }: { status: string }) {
  return <span className={`badge st-${status}`}>{STATUS_AR[status] || status}</span>;
}
function Empty({ text }: { text: string }) {
  return <div className="empty">🛵<p>{text}</p></div>;
}
function Qr({ text }: { text: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(text, { width: 160, margin: 1 }).then(setSrc).catch(() => undefined); }, [text]);
  return src ? <img className="qr" src={src} alt="QR" /> : null;
}

export default function App() {
  const path = window.location.pathname;
  const { toast, show } = useToast();
  const [authed, setAuthed] = useState(!!getToken());

  let page: React.ReactNode;
  if (path.startsWith('/order/')) page = <PublicOrder slug={decodeURIComponent(path.slice(7))} toast={show} />;
  else if (path.startsWith('/track/')) page = <Track code={decodeURIComponent(path.slice(7))} />;
  else if (path === '/login' || path === '/register') {
    page = <Auth register={path === '/register'} onDone={() => { setAuthed(true); window.location.href = '/app'; }} toast={show} />;
  } else if (path.startsWith('/app')) {
    page = authed
      ? <Shell toast={show} onLogout={() => { setToken(null); setAuthed(false); window.location.href = '/'; }} />
      : <Auth register={false} onDone={() => { setAuthed(true); window.location.href = '/app'; }} toast={show} />;
  } else page = <Landing />;

  return <>{page}{toast && <div className="toast">{toast}</div>}</>;
}

function Landing() {
  return (
    <div className="landing">
      <header className="topbar">
        <div className="logo">وصل<span>·</span>Wasl</div>
        <nav>
          <a href="/order/wasl-express">اطلب توصيل</a>
          <a href="/login">دخول</a>
          <a className="btn small" href="/register">ابدأ مجاناً</a>
        </nav>
      </header>
      <section className="hero">
        <div>
          <p className="kicker">نظام توزيع وتوصيل عربي أولاً</p>
          <h1>من الطلب…<br />لباب البيت.</h1>
          <p className="lead">
            وصل يفهم العناوين مثلما يكتبها الناس: «بجانب الصيدلية، مقابل الجامع، الطابق الثالث».
            توزيع ذكي على السائقين، مسارات محسّنة، تتبع مباشر للزبون، وتسوية نقدية
            للدفع عند الاستلام آخر اليوم — بدون فوضى واتساب وبدون ورق.
          </p>
          <div className="hero-actions">
            <a className="btn big" href="/register">أنشئ شركتك</a>
            <a className="btn ghost big" href="/login">جرّب الحساب التجريبي</a>
          </div>
          <p className="demo-hint">تجريبي: demo@wasl.app / demo1234 — شركة «وصل إكسبريس» في رام الله</p>
        </div>
        <div className="route-card" aria-hidden>
          <div className="route-line" />
          {[
            ['المستودع — رام الله', 'نقطة الانطلاق', '🏭'],
            ['حي الطيرة — بجانب صيدلية النور', 'أبو أحمد · 200.00 ₪ عند الاستلام', '📍'],
            ['الماصيون — خلف فندق الميلينيوم', 'يوسف · تم التسليم ✓', '✅'],
            ['بيرزيت — بجانب الجامعة', 'طارق · بعد 55 دقيقة', '🎓'],
          ].map(([t, s, icon], i) => (
            <div className="route-stop" key={t} style={{ animationDelay: `${i * 0.15}s` }}>
              <span className="stop-dot">{icon}</span>
              <div><strong>{t}</strong><small>{s}</small></div>
            </div>
          ))}
          <div className="route-total">المسار المحسّن: 14.2 كم · 4 محطات · وفّر 3.8 كم</div>
        </div>
      </section>
      <section className="features">
        {[
          ['🧭', 'عناوين بالمعالم', 'محلّل عناوين عربي يستخرج المدينة والحي والمعلم والطابق ورقم الهاتف من نص حر.'],
          ['🗺️', 'تحسين مسارات', 'أقرب جار + 2-opt مع نوافذ زمنية وسعة سائقين، ووقت وصول متوقع لكل محطة.'],
          ['💵', 'تسوية COD', 'المتوقع مقابل المُحصَّل لكل سائق كل يوم، مع العمولة والفروقات وتصدير CSV.'],
          ['🔐', 'رمز تسليم', 'الزبون يستلم رمزاً من ٤ أرقام، والسائق لا يؤكد التسليم بدونه.'],
          ['📱', 'تتبع للزبون', 'رابط تتبع عام برقم الطلب: الحالة، السائق، الدور، والوقت المتوقع.'],
          ['🌐', 'رابط طلب عام', 'زبائنك يطلبون من رابط شركتك، والعنوان يُحلَّل ورسوم التوصيل تُحسب فوراً.'],
        ].map(([icon, title, text]) => (
          <article key={title}><span>{icon}</span><h3>{title}</h3><p>{text}</p></article>
        ))}
      </section>
      <footer>وصل · Wasl — مشروع مفتوح المصدر من FutureMind Technologies 🇵🇸</footer>
    </div>
  );
}

function Auth({ register, onDone, toast }: { register: boolean; onDone: () => void; toast: (m: string) => void }) {
  const [form, setForm] = useState({ name: '', email: register ? '' : 'demo@wasl.app', password: register ? '' : 'demo1234', companyName: '', city: 'رام الله' });
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api(register ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body: form });
      setToken(r.token); onDone();
    } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="auth-wrap">
      <form className="card auth" onSubmit={submit}>
        <div className="logo big-logo">وصل<span>·</span>Wasl</div>
        <h2>{register ? 'أنشئ شركة التوصيل' : 'أهلاً بعودتك'}</h2>
        {register && <>
          <Field label="اسمك"><input value={form.name} onChange={set('name')} required /></Field>
          <Field label="اسم الشركة"><input value={form.companyName} onChange={set('companyName')} required placeholder="مثال: وصل إكسبريس" /></Field>
          <Field label="المدينة الأساسية"><input value={form.city} onChange={set('city')} /></Field>
        </>}
        <Field label="البريد الإلكتروني"><input type="email" dir="ltr" value={form.email} onChange={set('email')} required /></Field>
        <Field label="كلمة المرور"><input type="password" dir="ltr" value={form.password} onChange={set('password')} required /></Field>
        <button className="btn big full" disabled={busy}>{busy ? 'جارٍ…' : register ? 'إنشاء الحساب' : 'تسجيل الدخول'}</button>
        <p className="switch">
          {register ? <>عندك حساب؟ <a href="/login">سجّل الدخول</a></> : <>جديد على وصل؟ <a href="/register">أنشئ شركة</a></>}
        </p>
      </form>
    </div>
  );
}

const SECTIONS = [
  ['dashboard', '📊 لوحة التحكم'], ['dispatch', '🗺️ التوزيع'], ['orders', '📦 الطلبات'],
  ['driver', '🛵 عرض السائق'], ['drivers', '🧑‍✈️ السائقون'], ['zones', '📍 المناطق والرسوم'],
  ['reconciliation', '💵 التسوية النقدية'], ['reports', '📈 التقارير'], ['settings', '⚙️ الإعدادات'],
] as const;
type Section = typeof SECTIONS[number][0];

function Shell({ toast, onLogout }: { toast: (m: string) => void; onLogout: () => void }) {
  const [section, setSection] = useState<Section>('dashboard');
  const [company, setCompany] = useState<Row | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { api('/api/company').then(setCompany).catch(() => onLogout()); }, []);
  return (
    <div className="shell">
      <aside className={menuOpen ? 'open' : ''}>
        <div className="logo">وصل<span>·</span>Wasl</div>
        <p className="company-name">{company?.name || '…'}</p>
        <nav>
          {SECTIONS.map(([key, label]) => (
            <button key={key} className={section === key ? 'active' : ''}
              onClick={() => { setSection(key); setMenuOpen(false); }}>{label}</button>
          ))}
        </nav>
        <button className="logout" onClick={onLogout}>تسجيل الخروج</button>
      </aside>
      <main>
        <header className="main-head">
          <button className="burger" onClick={() => setMenuOpen(!menuOpen)}>☰</button>
          <h2>{SECTIONS.find(([k]) => k === section)?.[1]}</h2>
          {company && <a className="public-link" href={`/order/${company.slug}`} target="_blank" rel="noreferrer">رابط الطلب العام ↗</a>}
        </header>
        {section === 'dashboard' && <Dashboard toast={toast} go={setSection} />}
        {section === 'dispatch' && <Dispatch toast={toast} />}
        {section === 'orders' && <Orders toast={toast} />}
        {section === 'driver' && <DriverView toast={toast} />}
        {section === 'drivers' && <Drivers toast={toast} />}
        {section === 'zones' && <Zones toast={toast} />}
        {section === 'reconciliation' && <Reconciliation toast={toast} />}
        {section === 'reports' && <Reports />}
        {section === 'settings' && company && <Settings company={company} setCompany={setCompany} toast={toast} />}
      </main>
    </div>
  );
}

function useLoad<T>(path: string, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    api<T>(path).then(setData).catch((e: Error) => setError(e.message));
  }, [path, ...deps]);
  useEffect(reload, [reload]);
  return { data, error, reload, setData };
}

function Dashboard({ toast, go }: { toast: (m: string) => void; go: (s: Section) => void }) {
  const { data, error } = useLoad<Row>('/api/dashboard');
  if (error) return <Empty text={error} />;
  if (!data) return <Empty text="جارٍ التحميل…" />;
  const k = data.kpis;
  const max = Math.max(1, ...data.volume.map((v: Row) => v.orders));
  return (
    <div>
      <div className="kpis">
        {[
          ['طلبات اليوم', k.ordersToday], ['بانتظار التوزيع', k.unassigned],
          ['في الطريق', k.inTransit], ['تم تسليمها اليوم', k.deliveredToday],
          ['نسبة التعذر', `${k.failureRate}%`],
          ['نقد مُحصَّل اليوم', money(k.codCollectedMinor)],
          ['متوسط زمن التسليم', k.avgDeliveryMinutes == null ? '—' : `${k.avgDeliveryMinutes} دقيقة`],
        ].map(([label, value]) => (
          <div className="kpi" key={String(label)}><strong>{value}</strong><span>{label}</span></div>
        ))}
      </div>
      {k.unassigned > 0 && (
        <div className="alert">عندك {k.unassigned} طلب بانتظار التوزيع.
          <button className="btn small" onClick={() => go('dispatch')}>وزّع الآن</button></div>
      )}
      <div className="grid2">
        <section className="card">
          <h3>حجم الطلبات — ١٤ يوماً</h3>
          <div className="bars">
            {data.volume.map((v: Row) => (
              <div className="bar-wrap" key={v.date} title={`${v.date}: ${v.orders} طلب، ${v.delivered} تسليم`}>
                <div className="bar" style={{ height: `${(v.orders / max) * 100}%` }} />
                <small>{v.date.slice(8)}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <h3>أعلى المدن</h3>
          {data.topZones.length ? data.topZones.map((z: Row) => (
            <div className="row-line" key={z.city}><span>{z.city}</span><strong>{z.n} طلب</strong></div>
          )) : <Empty text="لا طلبات بعد" />}
        </section>
      </div>
      <section className="card">
        <h3>أحدث الطلبات</h3>
        <OrderTable orders={data.recent} toast={toast} />
      </section>
    </div>
  );
}

function OrderTable({ orders, toast, onChanged }: { orders: Row[]; toast: (m: string) => void; onChanged?: () => void }) {
  const [detail, setDetail] = useState<Row | null>(null);
  if (!orders.length) return <Empty text="لا توجد طلبات هنا بعد" />;
  return (
    <>
      <div className="table-wrap"><table>
        <thead><tr><th>الرمز</th><th>الزبون</th><th>العنوان</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td dir="ltr" className="mono">{o.tracking_code}</td>
              <td>{o.customer_name}<small className="sub" dir="ltr">{o.phone}</small></td>
              <td className="addr">{o.city || ''}{o.area ? ` · ${o.area}` : ''}{o.landmark ? <small className="sub">{o.landmark}</small> : null}</td>
              <td>{money(o.total_minor)}</td>
              <td><Badge status={o.status} /></td>
              <td><button className="btn tiny ghost" onClick={async () => {
                try { setDetail(await api(`/api/orders/${o.id}`)); } catch (e) { toast((e as Error).message); }
              }}>التفاصيل</button></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {detail && <OrderDetail order={detail} close={() => setDetail(null)} toast={toast} onChanged={onChanged} />}
    </>
  );
}

function OrderDetail({ order, close, toast, onChanged }: {
  order: Row; close: () => void; toast: (m: string) => void; onChanged?: () => void;
}) {
  const p = order.parsed || {};
  const transition = async (status: string) => {
    const body: Row = { status };
    if (status === 'failed') {
      const reason = window.prompt('سبب تعذر التسليم؟');
      if (!reason) return;
      body.failureReason = reason;
    }
    if (status === 'delivered') {
      const code = window.prompt('رمز التسليم من الزبون (٤ أرقام):');
      if (!code) return;
      body.deliveryCode = code;
      const cash = window.prompt('النقد المُحصَّل بالشيكل:', String(order.total_minor / 100));
      if (cash) body.cashCollectedMinor = Math.round(Number(cash) * 100);
    }
    try {
      await api(`/api/orders/${order.id}/transition`, { method: 'POST', body });
      toast('تم تحديث حالة الطلب'); close(); onChanged?.();
    } catch (e) { toast((e as Error).message); }
  };
  const next: Record<string, [string, string][]> = {
    assigned: [['picked_up', 'استلمت من المتجر'], ['cancelled', 'إلغاء']],
    picked_up: [['out_for_delivery', 'خرجت للتوصيل'], ['failed', 'تعذّر']],
    out_for_delivery: [['delivered', 'تم التسليم ✓'], ['failed', 'تعذّر التسليم']],
    failed: [['returned', 'أُرجع للمتجر']],
    new: [['cancelled', 'إلغاء']],
  };
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="x" onClick={close}>✕</button>
        <h3>{order.customer_name} <Badge status={order.status} /></h3>
        <p className="mono" dir="ltr">{order.tracking_code}</p>
        <div className="detail-grid">
          <div><span>الهاتف</span><a href={`tel:${order.phone}`} dir="ltr">{order.phone}</a></div>
          <div><span>العنوان الكامل</span>{order.address_raw}</div>
          <div><span>المدينة / الحي</span>{p.city || '—'} / {p.area || '—'}</div>
          <div><span>المعلم</span>{p.landmark || '—'}</div>
          <div><span>الشارع / البناية / الطابق</span>{[p.street, p.building, p.floor && `طابق ${p.floor}`].filter(Boolean).join(' · ') || '—'}</div>
          <div><span>ثقة تحليل العنوان</span>{Math.round((p.confidence || 0) * 100)}%</div>
          <div><span>المحتويات</span>{order.items_desc || '—'}</div>
          <div><span>قيمة البضاعة</span>{money(order.items_minor)}</div>
          <div><span>رسوم التوصيل</span>{money(order.delivery_fee_minor)}</div>
          <div><span>الإجمالي عند الاستلام</span><strong>{money(order.total_minor)}</strong></div>
          <div><span>السائق</span>{order.driver?.name || 'غير مُعيَّن'}</div>
          <div><span>رمز التسليم</span><span className="mono">{order.delivery_code}</span></div>
          {order.failure_reason && <div><span>سبب التعذر</span>{order.failure_reason}</div>}
        </div>
        <div className="detail-actions">
          <a className="btn ghost" target="_blank" rel="noreferrer"
            href={`https://www.google.com/maps/dir/?api=1&destination=${order.lat},${order.lng}`}>🧭 الملاحة</a>
          <a className="btn ghost" href={`/track/${order.tracking_code}`} target="_blank" rel="noreferrer">رابط التتبع</a>
          {(next[order.status] || []).map(([status, label]) => (
            <button key={status} className="btn" onClick={() => transition(status)}>{label}</button>
          ))}
        </div>
        <Qr text={`${window.location.origin}/track/${order.tracking_code}`} />
      </div>
    </div>
  );
}

function Dispatch({ toast }: { toast: (m: string) => void }) {
  const { data, error, reload, setData } = useLoad<Row>('/api/dispatch');
  const [drivers, setDrivers] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Row[]>('/api/drivers').then(setDrivers).catch(() => undefined); }, []);
  if (error) return <Empty text={error} />;
  if (!data) return <Empty text="جارٍ التحميل…" />;

  const optimize = async () => {
    setBusy(true);
    try {
      const r = await api('/api/dispatch/optimize', { method: 'POST', body: {} });
      setData(r);
      toast(r.unassignedIds?.length
        ? `تم التوزيع، وبقي ${r.unassignedIds.length} طلب بدون سعة متاحة`
        : 'تم توزيع كل الطلبات وتحسين المسارات 🗺️');
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const assign = async (orderId: number, driverId: string) => {
    try {
      await api(`/api/orders/${orderId}/assign`, { method: 'POST', body: { driverId: driverId ? Number(driverId) : null } });
      toast('تم التعيين'); reload();
    } catch (e) { toast((e as Error).message); }
  };
  const move = async (route: Row, index: number, dir: number) => {
    const ids = route.stops.map((s: Row) => s.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    try {
      setData(await api('/api/dispatch/reorder', { method: 'POST', body: { driverId: route.driver.id, orderIds: ids } }));
    } catch (e) { toast((e as Error).message); }
  };

  return (
    <div>
      <div className="toolbar">
        <p>{data.unassigned.length} طلب بانتظار التوزيع</p>
        <button className="btn big" disabled={busy || !data.unassigned.length} onClick={optimize}>
          {busy ? 'جارٍ التحسين…' : '⚡ توزيع تلقائي وتحسين المسارات'}
        </button>
      </div>
      {data.unassigned.length > 0 && (
        <section className="card">
          <h3>طلبات غير موزعة</h3>
          {data.unassigned.map((o: Row) => (
            <div className="stop-row" key={o.id}>
              <div>
                <strong>{o.customer_name}</strong> · {money(o.total_minor)}
                <small className="sub">{o.address_raw}</small>
              </div>
              <select defaultValue="" onChange={(e) => assign(o.id, e.target.value)}>
                <option value="">عيّن سائقاً…</option>
                {drivers.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
          ))}
        </section>
      )}
      <div className="routes">
        {data.routes.map((route: Row) => (
          <section className="card route" key={route.driver.id}>
            <header>
              <h3>🛵 {route.driver.name}</h3>
              <Badge status={route.driver.status} />
            </header>
            <p className="route-meta">{route.stops.length} محطة · {route.totalKm} كم · ~{route.totalMinutes} دقيقة</p>
            {route.stops.length === 0 && <Empty text="لا محطات بعد" />}
            {route.stops.map((o: Row, i: number) => (
              <div className="stop-row" key={o.id}>
                <span className="pos">{o.route_position ?? i + 1}</span>
                <div className="grow">
                  <strong>{o.customer_name}</strong> <Badge status={o.status} />
                  <small className="sub">{o.city || ''}{o.area ? ` · ${o.area}` : ''}{o.landmark ? ` · ${o.landmark}` : ''}</small>
                  <small className="sub">وصول متوقع بعد {o.eta_minutes ?? '—'} دقيقة · {money(o.total_minor)}</small>
                </div>
                <div className="move-btns">
                  <button onClick={() => move(route, i, -1)} aria-label="أعلى">▲</button>
                  <button onClick={() => move(route, i, 1)} aria-label="أسفل">▼</button>
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function Orders({ toast }: { toast: (m: string) => void }) {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const { data, reload } = useLoad<Row[]>(`/api/orders?status=${status}&q=${encodeURIComponent(q)}`);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ customerName: '', phone: '', addressRaw: '', itemsDesc: '', amount: '', weightKg: '1' });
  const [parsed, setParsed] = useState<Row | null>(null);
  const [csv, setCsv] = useState('');

  const preview = async (address: string) => {
    if (address.length < 4) { setParsed(null); return; }
    try { setParsed(await api('/api/parse-address', { method: 'POST', body: { address } })); } catch { /* ignore */ }
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/orders', {
        method: 'POST',
        body: { ...form, itemsMinor: Math.round(Number(form.amount || 0) * 100), weightKg: Number(form.weightKg) },
      });
      toast('تم إنشاء الطلب 📦'); setShowForm(false); reload();
    } catch (err) { toast((err as Error).message); }
  };
  const importCsv = async () => {
    try {
      const r = await api('/api/orders/import', { method: 'POST', body: { csv } });
      toast(`تم استيراد ${r.created} طلب${r.errors?.length ? `، وأخطاء: ${r.errors.join('؛ ')}` : ''}`);
      setCsv(''); reload();
    } catch (err) { toast((err as Error).message); }
  };

  return (
    <div>
      <div className="toolbar">
        <div className="filters">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">كل الحالات</option>
            {Object.keys(STATUS_AR).slice(0, 8).map((s) => <option key={s} value={s}>{STATUS_AR[s]}</option>)}
          </select>
          <input placeholder="ابحث بالاسم أو الهاتف أو الرمز…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn" onClick={() => setShowForm(!showForm)}>+ طلب جديد</button>
      </div>
      {showForm && (
        <form className="card form-grid" onSubmit={create}>
          <Field label="اسم الزبون"><input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></Field>
          <Field label="الهاتف"><input dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0599…" /></Field>
          <Field label="العنوان كما يكتبه الزبون">
            <input required value={form.addressRaw} placeholder="رام الله، حي الطيرة، بجانب صيدلية النور، الطابق الثالث"
              onChange={(e) => { setForm({ ...form, addressRaw: e.target.value }); preview(e.target.value); }} />
          </Field>
          <Field label="وصف المحتويات"><input value={form.itemsDesc} onChange={(e) => setForm({ ...form, itemsDesc: e.target.value })} /></Field>
          <Field label="قيمة البضاعة (₪)"><input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="الوزن (كغ)"><input type="number" min="0.1" step="0.1" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} /></Field>
          {parsed && (
            <div className="parsed-preview">
              🧭 المدينة: <strong>{parsed.city || '؟'}</strong> · الحي: <strong>{parsed.area || '؟'}</strong>
              {parsed.landmark && <> · المعلم: <strong>{parsed.landmark}</strong></>}
              {parsed.floor && <> · الطابق: <strong>{parsed.floor}</strong></>}
              {' '}· ثقة التحليل {Math.round(parsed.confidence * 100)}%
            </div>
          )}
          <button className="btn big">إنشاء الطلب</button>
        </form>
      )}
      <section className="card">
        <h3>استيراد جماعي CSV</h3>
        <p className="hint">الأعمدة: customer_name, phone, address, items, amount, weight_kg</p>
        <textarea rows={3} dir="ltr" value={csv} onChange={(e) => setCsv(e.target.value)}
          placeholder={'customer_name,phone,address,items,amount\nأبو أحمد,0599123456,"رام الله، حي الطيرة، بجانب الصيدلية",أغراض,185'} />
        <button className="btn ghost" disabled={!csv.trim()} onClick={importCsv}>استيراد</button>
      </section>
      <section className="card">
        {data ? <OrderTable orders={data} toast={toast} onChanged={reload} /> : <Empty text="جارٍ التحميل…" />}
      </section>
    </div>
  );
}

function DriverView({ toast }: { toast: (m: string) => void }) {
  const [drivers, setDrivers] = useState<Row[]>([]);
  const [driverId, setDriverId] = useState<number | null>(null);
  const { data, reload } = useLoad<Row>(driverId ? `/api/drivers/${driverId}/day` : '/api/drivers');
  useEffect(() => {
    api<Row[]>('/api/drivers').then((d) => {
      setDrivers(d);
      const first = d.find((x) => x.active);
      if (first) setDriverId(first.id);
    }).catch(() => undefined);
  }, []);

  const act = async (order: Row, status: string) => {
    const body: Row = { status };
    if (status === 'delivered') {
      const code = window.prompt(`رمز التسليم من ${order.customer_name}:`);
      if (!code) return;
      body.deliveryCode = code;
      const cash = window.prompt('النقد المُحصَّل (₪):', String(order.total_minor / 100));
      if (cash) body.cashCollectedMinor = Math.round(Number(cash) * 100);
    }
    if (status === 'failed') {
      const reason = window.prompt('سبب التعذر؟');
      if (!reason) return;
      body.failureReason = reason;
    }
    try {
      await api(`/api/orders/${order.id}/transition`, { method: 'POST', body });
      toast(status === 'delivered' ? 'أحسنت! تم التسليم ✅' : 'تم التحديث');
      reload();
    } catch (e) { toast((e as Error).message); }
  };

  const stops: Row[] = driverId && data?.stops ? data.stops : [];
  return (
    <div>
      <div className="toolbar">
        <select value={driverId ?? ''} onChange={(e) => setDriverId(Number(e.target.value))}>
          {drivers.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {data?.reconciliation && (
          <p>اليوم: {data.reconciliation.deliveredCount} تسليم · مُحصَّل {money(data.reconciliation.collectedMinor)}</p>
        )}
      </div>
      {stops.length === 0 && <Empty text="لا محطات متبقية لهذا السائق 🎉" />}
      {stops.map((o, i) => (
        <article className="card stop-card" key={o.id}>
          <header>
            <span className="pos big-pos">{o.route_position ?? i + 1}</span>
            <div className="grow">
              <strong>{o.customer_name}</strong> <Badge status={o.status} />
              <small className="sub">{o.address_raw}</small>
              <small className="sub">وصول متوقع بعد {o.eta_minutes ?? '—'} دقيقة · تحصيل {money(o.total_minor)}</small>
            </div>
          </header>
          <div className="detail-actions">
            <a className="btn ghost" href={`tel:${o.phone}`}>📞 اتصال</a>
            <a className="btn ghost" target="_blank" rel="noreferrer"
              href={`https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}`}>🧭 ملاحة</a>
            {o.status === 'assigned' && <button className="btn" onClick={() => act(o, 'picked_up')}>استلمت الطلب</button>}
            {o.status === 'picked_up' && <button className="btn" onClick={() => act(o, 'out_for_delivery')}>انطلقت للتوصيل</button>}
            {o.status === 'out_for_delivery' && <>
              <button className="btn success" onClick={() => act(o, 'delivered')}>تم التسليم ✓</button>
              <button className="btn danger" onClick={() => act(o, 'failed')}>تعذّر</button>
            </>}
          </div>
        </article>
      ))}
    </div>
  );
}

function Drivers({ toast }: { toast: (m: string) => void }) {
  const { data, reload } = useLoad<Row[]>('/api/drivers');
  const [form, setForm] = useState({ name: '', phone: '', vehicle: 'سيارة', capacityOrders: '18', capacityKg: '80' });
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/drivers', {
        method: 'POST',
        body: { ...form, capacityOrders: Number(form.capacityOrders), capacityKg: Number(form.capacityKg) },
      });
      toast('تمت إضافة السائق'); setForm({ ...form, name: '', phone: '' }); reload();
    } catch (err) { toast((err as Error).message); }
  };
  const setStatus = async (d: Row, status: string) => {
    try {
      await api(`/api/drivers/${d.id}`, {
        method: 'PUT',
        body: { name: d.name, phone: d.phone, vehicle: d.vehicle, capacityOrders: d.capacity_orders, capacityKg: d.capacity_kg, status, active: !!d.active },
      });
      reload();
    } catch (err) { toast((err as Error).message); }
  };
  return (
    <div>
      <form className="card form-grid" onSubmit={create}>
        <Field label="الاسم"><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="الهاتف"><input dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="المركبة">
          <select value={form.vehicle} onChange={(e) => setForm({ ...form, vehicle: e.target.value })}>
            <option>سيارة</option><option>دراجة نارية</option><option>فان</option><option>دراجة هوائية</option>
          </select>
        </Field>
        <Field label="سعة الطلبات"><input type="number" min="1" value={form.capacityOrders} onChange={(e) => setForm({ ...form, capacityOrders: e.target.value })} /></Field>
        <Field label="سعة الوزن (كغ)"><input type="number" min="1" value={form.capacityKg} onChange={(e) => setForm({ ...form, capacityKg: e.target.value })} /></Field>
        <button className="btn">+ إضافة سائق</button>
      </form>
      <section className="card">
        {!data?.length && <Empty text="لا سائقين بعد" />}
        {data?.map((d) => (
          <div className="stop-row" key={d.id}>
            <div className="grow">
              <strong>{d.name}</strong> {!d.active && <span className="badge st-cancelled">موقوف</span>}
              <small className="sub">{d.vehicle} · سعة {d.capacity_orders} طلب / {d.capacity_kg} كغ · <span dir="ltr">{d.phone}</span></small>
            </div>
            <select value={d.status} onChange={(e) => setStatus(d, e.target.value)}>
              <option value="available">متاح</option>
              <option value="on_route">في جولة</option>
              <option value="offline">غير متصل</option>
            </select>
          </div>
        ))}
      </section>
    </div>
  );
}

function Zones({ toast }: { toast: (m: string) => void }) {
  const { data, reload } = useLoad<Row[]>('/api/zones');
  const [form, setForm] = useState({ name: '', city: '', fee: '' });
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/zones', {
        method: 'POST',
        body: { name: form.name, city: form.city || null, feeMinor: form.fee ? Math.round(Number(form.fee) * 100) : null },
      });
      toast('تمت إضافة المنطقة'); setForm({ name: '', city: '', fee: '' }); reload();
    } catch (err) { toast((err as Error).message); }
  };
  const remove = async (id: number) => {
    try { await api(`/api/zones/${id}`, { method: 'DELETE' }); reload(); }
    catch (err) { toast((err as Error).message); }
  };
  return (
    <div>
      <p className="hint">رسوم ثابتة لمنطقة أو مدينة تتجاوز حساب المسافة. بدون منطقة مطابقة تُحسب الرسوم: أساسي + سعر الكيلومتر × المسافة.</p>
      <form className="card form-grid" onSubmit={create}>
        <Field label="اسم المنطقة"><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="رام الله والبيرة" /></Field>
        <Field label="المدينة المطابقة"><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="رام الله" /></Field>
        <Field label="الرسوم الثابتة (₪)"><input type="number" min="0" step="0.5" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} /></Field>
        <button className="btn">+ إضافة منطقة</button>
      </form>
      <section className="card">
        {!data?.length && <Empty text="لا مناطق بعد — تُستخدم رسوم المسافة" />}
        {data?.map((z) => (
          <div className="stop-row" key={z.id}>
            <div className="grow">
              <strong>{z.name}</strong>
              <small className="sub">{z.city ? `مدينة: ${z.city}` : 'نطاق جغرافي'}{z.radius_km ? ` · نصف قطر ${z.radius_km} كم` : ''}</small>
            </div>
            <strong>{z.fee_minor == null ? 'حسب المسافة' : money(z.fee_minor)}</strong>
            <button className="btn tiny danger" onClick={() => remove(z.id)}>حذف</button>
          </div>
        ))}
      </section>
    </div>
  );
}

function Reconciliation({ toast }: { toast: (m: string) => void }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const { data, reload } = useLoad<Row>(`/api/reconciliation?date=${date}`);
  const settle = async (driverId: number) => {
    try {
      await api('/api/reconciliation/settle', { method: 'POST', body: { driverId, date } });
      toast('تمت التسوية ✓'); reload();
    } catch (e) { toast((e as Error).message); }
  };
  const exportCsv = async () => {
    const res = await fetch(`/api/reconciliation/export.csv?date=${date}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `wasl-reconciliation-${date}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div>
      <div className="toolbar">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="btn ghost" onClick={exportCsv}>⬇ تصدير CSV</button>
      </div>
      {!data && <Empty text="جارٍ التحميل…" />}
      {data && data.rows.length === 0 && <Empty text="لا تسليمات في هذا اليوم" />}
      {data?.rows.map((r: Row) => (
        <section className="card" key={r.driver.id}>
          <header className="row-head">
            <h3>🛵 {r.driver.name}</h3>
            {r.settlement
              ? <span className="badge st-delivered">تمت التسوية ✓</span>
              : <button className="btn" onClick={() => settle(r.driver.id)}>تسوية اليوم</button>}
          </header>
          <div className="kpis small-kpis">
            <div className="kpi"><strong>{r.deliveredCount}</strong><span>تسليمات</span></div>
            <div className="kpi"><strong>{money(r.expectedMinor)}</strong><span>المتوقع</span></div>
            <div className="kpi"><strong>{money(r.collectedMinor)}</strong><span>المُحصَّل فعلياً</span></div>
            <div className={`kpi ${r.discrepancyMinor !== 0 ? 'warn' : ''}`}>
              <strong>{r.discrepancyMinor > 0 ? '+' : ''}{money(r.discrepancyMinor)}</strong><span>الفرق</span>
            </div>
            <div className="kpi"><strong>{money(r.commissionMinor)}</strong><span>عمولة السائق</span></div>
            <div className="kpi"><strong>{money(r.netToCompanyMinor)}</strong><span>صافي للشركة</span></div>
          </div>
        </section>
      ))}
      {data && data.rows.length > 0 && (
        <section className="card totals">
          <strong>إجمالي اليوم:</strong> متوقع {money(data.totals.expectedMinor)} ·
          مُحصَّل {money(data.totals.collectedMinor)} ·
          فرق {money(data.totals.discrepancyMinor)} · عمولات {money(data.totals.commissionMinor)}
        </section>
      )}
    </div>
  );
}

function Reports() {
  const { data } = useLoad<Row>('/api/reports');
  const { data: notifs } = useLoad<Row[]>('/api/notifications');
  const { data: auditLog } = useLoad<Row[]>('/api/audit');
  if (!data) return <Empty text="جارٍ التحميل…" />;
  return (
    <div>
      <section className="card">
        <h3>أداء السائقين (كل الوقت)</h3>
        <div className="table-wrap"><table>
          <thead><tr><th>السائق</th><th>تسليمات</th><th>تعذّر</th><th>مُحصَّل</th><th>عمولات</th></tr></thead>
          <tbody>
            {data.perDriver.map((r: Row) => (
              <tr key={r.driver.id}>
                <td>{r.driver.name}</td><td>{r.deliveredCount}</td><td>{r.failed}</td>
                <td>{money(r.collectedMinor)}</td><td>{money(r.commissionMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>
      <div className="grid2">
        <section className="card">
          <h3>الطلبات حسب الحالة</h3>
          {data.byStatus.map((s: Row) => (
            <div className="row-line" key={s.status}><Badge status={s.status} /><strong>{s.n}</strong></div>
          ))}
        </section>
        <section className="card">
          <h3>آخر التسويات</h3>
          {data.settlements.length ? data.settlements.map((s: Row) => (
            <div className="row-line" key={s.id}>
              <span>{s.date} · سائق #{s.driver_id}</span><strong>{money(s.collected_minor)}</strong>
            </div>
          )) : <Empty text="لا تسويات بعد" />}
        </section>
      </div>
      <div className="grid2">
        <section className="card">
          <h3>سجل الإشعارات</h3>
          {notifs?.slice(0, 12).map((n) => (
            <div className="row-line" key={n.id}><span>{n.message}</span><small>{n.channel}</small></div>
          ))}
          {!notifs?.length && <Empty text="لا إشعارات بعد" />}
        </section>
        <section className="card">
          <h3>سجل التدقيق</h3>
          {auditLog?.slice(0, 12).map((a) => (
            <div className="row-line" key={a.id}><span>{a.actor} · {a.action} {a.detail}</span><small>{a.created_at}</small></div>
          ))}
          {!auditLog?.length && <Empty text="لا نشاط بعد" />}
        </section>
      </div>
    </div>
  );
}

function Settings({ company, setCompany, toast }: { company: Row; setCompany: (c: Row) => void; toast: (m: string) => void }) {
  const [form, setForm] = useState({
    name: company.name, city: company.city, baseLat: company.base_lat, baseLng: company.base_lng,
    baseFee: company.base_fee_minor / 100, perKm: company.per_km_minor / 100,
    freeOver: company.free_over_minor / 100, commission: company.commission_minor / 100,
    currency: company.currency,
  });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await api('/api/company', {
        method: 'PUT',
        body: {
          name: form.name, city: form.city, baseLat: Number(form.baseLat), baseLng: Number(form.baseLng),
          baseFeeMinor: Math.round(Number(form.baseFee) * 100), perKmMinor: Math.round(Number(form.perKm) * 100),
          freeOverMinor: Math.round(Number(form.freeOver) * 100), commissionMinor: Math.round(Number(form.commission) * 100),
          currency: form.currency,
        },
      });
      setCompany(updated); toast('تم حفظ الإعدادات ✓');
    } catch (err) { toast((err as Error).message); }
  };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });
  return (
    <form className="card form-grid" onSubmit={save}>
      <Field label="اسم الشركة"><input value={form.name} onChange={set('name')} required /></Field>
      <Field label="المدينة"><input value={form.city} onChange={set('city')} /></Field>
      <Field label="خط عرض المستودع"><input type="number" step="0.0001" dir="ltr" value={form.baseLat} onChange={set('baseLat')} /></Field>
      <Field label="خط طول المستودع"><input type="number" step="0.0001" dir="ltr" value={form.baseLng} onChange={set('baseLng')} /></Field>
      <Field label="رسوم أساسية (₪)"><input type="number" min="0" step="0.5" value={form.baseFee} onChange={set('baseFee')} /></Field>
      <Field label="سعر الكيلومتر (₪)"><input type="number" min="0" step="0.1" value={form.perKm} onChange={set('perKm')} /></Field>
      <Field label="توصيل مجاني فوق (₪، ٠ = معطّل)"><input type="number" min="0" step="1" value={form.freeOver} onChange={set('freeOver')} /></Field>
      <Field label="عمولة السائق لكل تسليم (₪)"><input type="number" min="0" step="0.5" value={form.commission} onChange={set('commission')} /></Field>
      <Field label="العملة">
        <select value={form.currency} onChange={set('currency')}>
          <option value="ILS">شيكل ₪</option><option value="JOD">دينار أردني</option>
          <option value="EGP">جنيه مصري</option><option value="SAR">ريال سعودي</option><option value="USD">دولار $</option>
        </select>
      </Field>
      <p className="hint">رابط الطلب العام: <span dir="ltr">{window.location.origin}/order/{company.slug}</span></p>
      <button className="btn big">حفظ</button>
    </form>
  );
}

function PublicOrder({ slug, toast }: { slug: string; toast: (m: string) => void }) {
  const [company, setCompany] = useState<Row | null>(null);
  const [form, setForm] = useState({ customerName: '', phone: '', addressRaw: '', itemsDesc: '', amount: '' });
  const [quote, setQuote] = useState<Row | null>(null);
  const [done, setDone] = useState<Row | null>(null);
  useEffect(() => {
    api(`/api/public/company/${slug}`).then(setCompany)
      .catch((e: Error) => toast(e.message));
  }, [slug]);

  const refreshQuote = async (address: string, amount: string) => {
    if (address.length < 4) { setQuote(null); return; }
    try {
      setQuote(await api(`/api/public/quote/${slug}`, {
        method: 'POST', body: { address, itemsMinor: Math.round(Number(amount || 0) * 100) },
      }));
    } catch { /* ignore */ }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setDone(await api(`/api/public/order/${slug}`, {
        method: 'POST',
        body: { ...form, itemsMinor: Math.round(Number(form.amount || 0) * 100) },
      }));
    } catch (err) { toast((err as Error).message); }
  };

  if (done) {
    return (
      <div className="public-wrap">
        <div className="card public-card success-card">
          <h2>استلمنا طلبك 🎉</h2>
          <p>رمز التتبع: <strong className="mono" dir="ltr">{done.trackingCode}</strong></p>
          <p>رمز التسليم: <strong className="mono big-code">{done.deliveryCode}</strong></p>
          <p className="hint">أعطِ رمز التسليم للسائق عند استلام طلبك. الإجمالي عند الاستلام: <strong>{money(done.totalMinor)}</strong></p>
          <Qr text={`${window.location.origin}/track/${done.trackingCode}`} />
          <a className="btn big" href={`/track/${done.trackingCode}`}>تتبع طلبك</a>
        </div>
      </div>
    );
  }
  return (
    <div className="public-wrap">
      <form className="card public-card" onSubmit={submit}>
        <div className="logo">وصل<span>·</span>Wasl</div>
        <h2>طلب توصيل — {company?.name || '…'}</h2>
        <Field label="اسمك"><input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></Field>
        <Field label="رقم هاتفك"><input required dir="ltr" value={form.phone} placeholder="0599…" onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="عنوانك بالتفصيل (المعالم تساعد السائق)">
          <input required value={form.addressRaw} placeholder="رام الله، حي الطيرة، بجانب صيدلية النور، الطابق الثالث"
            onChange={(e) => { setForm({ ...form, addressRaw: e.target.value }); refreshQuote(e.target.value, form.amount); }} />
        </Field>
        <Field label="وصف الطلب"><input value={form.itemsDesc} onChange={(e) => setForm({ ...form, itemsDesc: e.target.value })} /></Field>
        <Field label="قيمة البضاعة (₪) — تُدفع عند الاستلام">
          <input type="number" min="0" step="0.01" value={form.amount}
            onChange={(e) => { setForm({ ...form, amount: e.target.value }); refreshQuote(form.addressRaw, e.target.value); }} />
        </Field>
        {quote && (
          <div className="parsed-preview">
            🧭 {quote.parsed.city || 'مدينة غير مؤكدة'}{quote.parsed.area ? ` · ${quote.parsed.area}` : ''}
            {quote.parsed.landmark ? ` · ${quote.parsed.landmark}` : ''}
            <br />رسوم التوصيل: <strong>{quote.free ? 'مجانية 🎉' : money(quote.feeMinor)}</strong>
            {quote.zoneName ? ` (منطقة ${quote.zoneName})` : ` (${quote.distanceKm} كم)`}
          </div>
        )}
        <button className="btn big full">تأكيد الطلب</button>
      </form>
    </div>
  );
}

function Track({ code }: { code: string }) {
  const [data, setData] = useState<Row | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () => api(`/api/public/track/${code}`).then(setData).catch((e: Error) => setError(e.message));
    load();
    const t = window.setInterval(load, 15000);
    return () => window.clearInterval(t);
  }, [code]);
  if (error) return <div className="public-wrap"><div className="card public-card"><Empty text={error} /></div></div>;
  if (!data) return <div className="public-wrap"><div className="card public-card"><Empty text="جارٍ التحميل…" /></div></div>;
  const steps = ['new', 'assigned', 'picked_up', 'out_for_delivery', 'delivered'];
  const current = steps.indexOf(data.status);
  return (
    <div className="public-wrap">
      <div className="card public-card">
        <div className="logo">وصل<span>·</span>Wasl</div>
        <h2>تتبع طلبك</h2>
        <p className="mono" dir="ltr">{data.trackingCode}</p>
        <p>{data.companyName} · {data.city || ''}{data.area ? ` · ${data.area}` : ''}</p>
        {['failed', 'returned', 'cancelled'].includes(data.status)
          ? <div className="alert"><Badge status={data.status} /> {data.failureReason || ''}</div>
          : (
            <div className="timeline">
              {steps.map((s, i) => (
                <div key={s} className={`tl-step ${i <= current ? 'done' : ''}`}>
                  <span className="tl-dot">{i < current ? '✓' : i === current ? '🛵' : '·'}</span>
                  <span>{STATUS_AR[s]}</span>
                </div>
              ))}
            </div>
          )}
        {data.driverFirstName && <p>السائق: <strong>{data.driverFirstName}</strong></p>}
        {data.position != null && data.status !== 'delivered' && (
          <p>دورك في المسار: <strong>{data.position}</strong>
            {data.etaMinutes != null && <> · الوصول المتوقع بعد <strong>{data.etaMinutes} دقيقة</strong> تقريباً</>}</p>
        )}
        <p>المبلغ عند الاستلام: <strong>{money(data.totalMinor, data.currency)}</strong></p>
        <p className="hint">تتحدث هذه الصفحة تلقائياً كل ١٥ ثانية.</p>
      </div>
    </div>
  );
}
