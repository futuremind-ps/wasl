export type Row = Record<string, any>;

const TOKEN_KEY = 'wasl_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
};

export async function api<T = Row>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
    },
    body: options.body == null ? undefined : JSON.stringify(options.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as Row).error || `خطأ ${res.status}`);
  return data as T;
}

export const money = (minor: number, currency = 'ILS') =>
  `${(minor / 100).toLocaleString('ar-EG', { minimumFractionDigits: 2 })} ${currency === 'ILS' ? '₪' : currency}`;

export const STATUS_AR: Record<string, string> = {
  new: 'جديد', assigned: 'مُعيَّن', picked_up: 'تم الاستلام من المتجر',
  out_for_delivery: 'في الطريق', delivered: 'تم التسليم', failed: 'تعذّر التسليم',
  returned: 'مُرجَع', cancelled: 'ملغي',
  available: 'متاح', on_route: 'في جولة', offline: 'غير متصل',
};
