// Taner Terminal · gizli ayar ve şifreleme
// Durak, hat, iş yeri, ilçe gibi kişisel ayarlar herkese açık kodda DEĞİL, GitHub'daki TT_GIZLI
// gizli ayarında (Settings → Secrets and variables → Actions) durur. Konum ele veren çıktı dosyaları
// (durak.json, eczane.json) bu ayardaki anahtarla AES-256-GCM ile şifrelenir; sadece anahtarı bilen
// telefon açabilir. Anahtar ve ayarlar asla loga yazılmaz.
import crypto from 'node:crypto';

const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ub64 = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export function gizli() {
  const s = process.env.TT_GIZLI;
  if (!s) return null;
  try { const j = JSON.parse(s); return j && j.k && ub64(j.k).length === 32 ? j : null; } catch { return null; }
}
export function sifrele(obj, k) {
  const key = ub64(k), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]);
  return JSON.stringify({ enc: 1, iv: b64u(iv), ct: b64u(ct) });
}
export function ac(veri, k) {
  const j = typeof veri === 'string' ? JSON.parse(veri) : veri;
  if (!j || !j.enc) return j;
  const key = ub64(k), iv = ub64(j.iv), b = ub64(j.ct), d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(b.subarray(b.length - 16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()]).toString('utf8'));
}
