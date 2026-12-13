// Minimal Stripe-klient utan beroenden (Checkout Sessions + webhook-verifiering).
import crypto from 'node:crypto';

const base = () => process.env.STRIPE_API_BASE || 'https://api.stripe.com';
export const paymentsEnabled = () => !!process.env.STRIPE_SECRET_KEY && !!process.env.BASE_URL;

function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v && typeof v === 'object') form(v, key, out); else if (v !== undefined && v !== null) out.append(key, String(v));
  }
  return out;
}

async function call(method, path, body) {
  const r = await fetch(base() + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body ? form(body).toString() : undefined,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || `Stripe-fel ${r.status}`);
  return d;
}

export function createCheckoutSession({ bookingId, token, serviceName, priceSek, email }) {
  const url = process.env.BASE_URL.replace(/\/$/, '');
  return call('POST', '/v1/checkout/sessions', {
    mode: 'payment',
    line_items: { 0: { quantity: 1, price_data: { currency: 'sek', unit_amount: priceSek * 100, product_data: { name: serviceName } } } },
    success_url: `${url}/?booking=${bookingId}&token=${token}`,
    cancel_url: `${url}/?cancelled=1`,
    client_reference_id: String(bookingId),
    metadata: { booking_id: bookingId },
    customer_email: email || undefined,
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // Stripes minimum är 30 min
  });
}
export const retrieveSession = (id) => call('GET', `/v1/checkout/sessions/${encodeURIComponent(id)}`);

/** Verifierar Stripe-Signature. Returnerar event-objektet eller kastar. */
export function verifyWebhook(rawBody, header, secret, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)) {
  const parts = Object.fromEntries((header || '').split(',').map((p) => p.split('=')));
  const t = Number(parts.t);
  const sigs = (header || '').split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !sigs.length) throw new Error('Saknar signatur');
  if (Math.abs(nowSec - t) > toleranceSec) throw new Error('För gammal signatur');
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const ok = sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
  if (!ok) throw new Error('Ogiltig signatur');
  return JSON.parse(rawBody);
}
