// Taner Terminal · İETT canlı otobüs verisi (GitHub Actions'ta çalışır)
// Kullanım: node uyari/otobus.mjs <klasör>
//  - <klasör>/otobus.json  : canlı araç konumları (her çalıştırmada)
//  - <klasör>/otosabit.json: hat adı, duraklar ve planlı sefer saatleri (günde bir)
// Hat listesi index.html içindeki OTOHAT dizisinden okunur.
// İETT filo servisi saatte en çok 100 istek kabul ediyor; bu yüzden hat eşlemesi 10 dakikada bir,
// tüm filo konumu ise her çalıştırmada tek istekle alınır.
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2] || '/tmp/veri';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const mm = html.match(/const OTOHAT=(\[[^\]]*\])/);
const HATLAR = mm ? JSON.parse(mm[1]) : [];
const NS = 'http://tempuri.org/';
const hata = [];
const oku = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return d; } };
const yaz = (f, o) => fs.writeFileSync(path.join(DIR, f), JSON.stringify(o));
const xesc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xun = s => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x?([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, m.includes('x') ? 16 : 10))).replace(/&amp;/g, '&');

async function soap(svc, method, params = {}) {
  const body = `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${method} xmlns="${NS}">${Object.entries(params).map(([k, v]) => `<${k}>${xesc(v)}</${k}>`).join('')}</${method}></soap:Body></soap:Envelope>`;
  let r;
  try { r = await fetch('https://api.ibb.gov.tr/iett/' + svc, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${NS}${method}"` }, body, signal: AbortSignal.timeout(12000) }); }
  catch (e) { const c = e.cause || {}; throw new Error(`${e.message} [${c.code || c.name || ''} ${c.message || ''}]`.trim()); }
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} HTTP ${r.status}: ${t.slice(0, 160)}`);
  return t;
}
async function soapJson(svc, method, params) {
  const t = await soap(svc, method, params);
  const m = t.match(new RegExp(`<${method}Result>([\\s\\S]*?)</${method}Result>`));
  if (!m) throw new Error(`${method}: sonuç yok: ${t.slice(0, 160)}`);
  return JSON.parse(xun(m[1]));
}
async function soapRows(svc, method, params) {
  const t = xun(await soap(svc, method, params));
  const rows = [];
  for (const m of t.matchAll(/<(Table\d*)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const o = {};
    for (const f of m[2].matchAll(/<([A-Za-z_0-9]+)>([^<]*)<\/\1>/g)) o[f[1]] = f[2].trim();
    rows.push(o);
  }
  return rows;
}
const sayi = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : NaN; };
const latlng = (a, b) => { a = sayi(a); b = sayi(b); return a > 35 ? [a, b] : [b, a]; }; // İstanbul: enlem ~41, boylam ~29
const yonOf = (g, y) => { const p = String(g || '').split('_')[1]; return p === 'G' || p === 'D' ? p : (/^D/i.test(y || '') ? 'D' : 'G'); };
const istGun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
function zaman(s) { // "2026-12-01 16:20:11", "01.12.2026 16:20:11" ya da "16:20:11" → ms (İstanbul saati)
  s = String(s || '');
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/);
  if (m) return Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}+03:00`);
  m = s.match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2}):?(\d{2})?/);
  if (m) return Date.parse(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] || '00'}+03:00`);
  m = s.match(/(\d{2}):(\d{2}):?(\d{2})?/);
  if (m) { let t = Date.parse(`${istGun()}T${m[1]}:${m[2]}:${m[3] || '00'}+03:00`); if (t > Date.now() + 6e5) t -= 864e5; return t; }
  return 0;
}

// ---- günde bir: hat adı, duraklar, planlı seferler
async function sabit() {
  const eski = oku('otosabit.json', null);
  const tam = eski && HATLAR.every(h => eski.hat && eski.hat[h] && (eski.hat[h].d.G.length || eski.hat[h].d.D.length));
  if (eski && eski.gun === istGun() && (tam || Date.now() - eski.t < 30 * 60e3)) return; // eksikse yarım saatte bir yeniden dener
  const hat = {}, bas = Date.now();
  for (const h of HATLAR) {
    if (Date.now() - bas > 90e3) { hata.push('sabit: süre doldu, kalan hatlar sonra'); break; }
    const o = { ad: '', d: { G: [], D: [] }, s: {} };
    try { const r = await soapJson('UlasimAnaVeri/HatDurakGuzergah.asmx', 'GetHat_json', { HatKodu: h }); const x = (Array.isArray(r) ? r : [r]).find(z => z && z.SHATKODU === h) || r[0]; if (x) o.ad = x.SHATADI || ''; } catch (e) { hata.push('hat ' + h + ': ' + e.message); }
    try {
      const rows = await soapRows('ibb/ibb.asmx', 'DurakDetay_GYY', { hat_kodu: h });
      for (const r of rows.filter(r => !r.HATKODU || r.HATKODU === h).sort((a, b) => sayi(a.SIRANO) - sayi(b.SIRANO))) {
        const y = /^D/i.test(r.YON) ? 'D' : 'G', [la, lo] = latlng(r.YKOORDINATI, r.XKOORDINATI);
        if (isFinite(la) && isFinite(lo)) o.d[y].push([r.DURAKKODU, r.DURAKADI, +la.toFixed(6), +lo.toFixed(6)]);
      }
      if (!o.d.G.length && !o.d.D.length) hata.push('durak ' + h + ': boş (' + rows.length + ' satır)');
    } catch (e) { hata.push('durak ' + h + ': ' + e.message); }
    try {
      const r = await soapJson('UlasimAnaVeri/PlanlananSeferSaati.asmx', 'GetPlanlananSeferSaati_json', { HatKodu: h });
      for (const x of r || []) {
        const g = x.SGUNTIPI || 'I', y = x.SYON === 'D' ? 'D' : 'G', m = String(x.DT || '').match(/(\d{1,2}):(\d{2})/);
        if (!m) continue;
        ((o.s[g] = o.s[g] || { G: [], D: [] })[y]).push(m[1].padStart(2, '0') + ':' + m[2]);
      }
      for (const g in o.s) for (const y of ['G', 'D']) o.s[g][y] = [...new Set(o.s[g][y])].sort();
    } catch (e) { hata.push('sefer ' + h + ': ' + e.message); }
    hat[h] = o;
    if (h === HATLAR[0] && !o.ad && !o.d.G.length && !o.s.I && hata.every(x => /fetch failed|timeout/i.test(x))) { hata.push('sabit: İBB sunucusuna ulaşılamadı'); break; }
  }
  yaz('otosabit.json', { t: Date.now(), gun: istGun(), hat, hata: hata.splice(0) });
}

// ---- her çalıştırma: canlı konumlar
async function canli() {
  const st = oku('.otomap.json', { t: 0, m: {} });
  let araclar = [];
  // hat bazında konum (eşleme için) 10 dakikada bir; arada tek istekle tüm filo
  if (Date.now() - st.t > 10 * 60e3 || !Object.keys(st.m).length) {
    st.m = {}; const bas = Date.now();
    for (const h of HATLAR) {
      if (Date.now() - bas > 60e3) { hata.push('konum: süre doldu'); break; }
      try {
        const r = await soapJson('FiloDurum/SeferGerceklesme.asmx', 'GetHatOtoKonum_json', { HatNo: h });
        for (const x of r || []) {
          const k = String(x.kapino || x.KapiNo || ''); if (!k) continue;
          const [la, lo] = latlng(x.enlem, x.boylam), y = yonOf(x.guzergahkodu, x.yon);
          st.m[k] = { h, y, g: x.guzergahkodu || '' };
          araclar.push([h, k, y, +la.toFixed(6), +lo.toFixed(6), zaman(x.son_konum_zamani), null, x.yakinDurakKodu || '']);
        }
      } catch (e) { hata.push('konum ' + h + ': ' + e.message); if (!araclar.length && /fetch failed|timeout/i.test(e.message)) { hata.push('konum: İBB sunucusuna ulaşılamadı, kalan hatlar atlandı'); break; } }
    }
    st.t = Date.now(); yaz('.otomap.json', st);
    return { a: araclar, k: 'hat' };
  }
  try {
    const r = await soapJson('FiloDurum/SeferGerceklesme.asmx', 'GetFiloAracKonum_json', {});
    for (const x of r || []) {
      const k = String(x.KapiNo || x.kapino || ''), e = st.m[k]; if (!e) continue;
      const [la, lo] = latlng(x.Enlem, x.Boylam);
      araclar.push([e.h, k, e.y, +la.toFixed(6), +lo.toFixed(6), zaman(x.Saat), sayi(x.Hiz), '']);
    }
    return { a: araclar, k: 'filo' };
  } catch (e) {
    hata.push('filo: ' + e.message);
    const o = oku('otobus.json', { a: [] }); // son bilinen konumlar kalsın
    return { a: o.a || [], k: 'eski' };
  }
}

async function trafik() {
  const eski = oku('otobus.json', {}).tr;
  if (eski && Date.now() - eski.t < 4 * 60e3) return eski;
  for (const u of ['https://tkmservices.ibb.gov.tr/web/api/TrafficData/v1/TrafficIndex_Sc1_Cont', 'https://api.ibb.gov.tr/tkmservices/api/TrafficData/v1/TrafficIndex_Sc1_Cont']) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), x = Array.isArray(j) ? j[0] : j, n = v => { const z = sayi(v); return isFinite(z) ? Math.round(z) : null; };
      const o = { t: Date.now(), g: n(x.TI ?? x.ti ?? x.TrafficIndex), an: n(x.TI_An ?? x.TI_AN), av: n(x.TI_Av ?? x.TI_AV) };
      if (o.g != null) return o;
      hata.push('trafik: tanınmayan yanıt ' + JSON.stringify(x).slice(0, 120));
    } catch (e) { hata.push('trafik ' + u.split('/')[2] + ': ' + e.message); }
  }
  return eski || null;
}

if (!HATLAR.length) { console.log('OTOHAT bulunamadı'); process.exit(0); }
fs.mkdirSync(DIR, { recursive: true });
try { await sabit(); } catch (e) { hata.push('sabit: ' + e.message); }
const c = await canli();
const tr = await trafik();
yaz('otobus.json', { t: Date.now(), k: c.k, a: c.a, tr, hata });
console.log(`otobüs: ${c.a.length} araç (${c.k}), trafik ${tr ? tr.g : '-'}, hata ${hata.length}`);
if (hata.length) console.log(hata.join('\n'));
