// Taner Terminal canlı veri servisi (GitHub Actions'ta çalışır).
// 1) Tarayıcının doğrudan alamadığı borsa verilerini (BIST, ABD, DAX, enerji) Yahoo'dan çeker.
// 2) Radyo adreslerini tek tek dener; çalışanları sıraya koyar (uygulama önce bunları çalar).
// Sonucu tek bir veri.json dosyasına yazar; iş akışı bunu "veri" dalına gönderir.
import fs from 'node:fs';

const CIKTI = process.argv[2] || 'veri.json';
const TUR = Number(process.argv[3] || 1);
const UA = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) TanerTerminal/1.0' };

const SEMBOLLER = ['XU100.IS', 'XU030.IS', '^GSPC', '^NDX', '^DJI', '^GDAXI', 'DX-Y.NYB',
  'GC=F', 'SI=F', 'BZ=F', 'CL=F', 'NG=F', 'TTF=F', 'RB=F', 'HO=F', 'EURUSD=X', 'USDTRY=X', 'EURTRY=X'];

function zaman(ms, f, ...a) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  return f(c.signal, ...a).finally(() => clearTimeout(t));
}

async function yahoo(sym, iv = '5m') {
  for (const h of ['query1', 'query2']) {
    try {
      const r = await zaman(10000, s => fetch(`https://${h}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=${iv}&includePrePost=false`, { headers: UA, signal: s }));
      if (!r.ok) continue;
      const res = (await r.json()).chart.result[0], m = res.meta || {};
      const ts = res.timestamp || [], cl = ((res.indicators || {}).quote || [{}])[0].close || [];
      const ser = [];
      ts.forEach((t, i) => { if (cl[i] != null && isFinite(cl[i])) ser.push([t * 1000, +(+cl[i]).toPrecision(7)]); });
      const p = isFinite(m.regularMarketPrice) ? m.regularMarketPrice : ser.length ? ser[ser.length - 1][1] : NaN;
      if (!(p > 0)) continue;
      return { p, prev: m.chartPreviousClose ?? m.previousClose ?? null, t: (m.regularMarketTime || 0) * 1000 || Date.now(), ser };
    } catch (e) { /* diğer sunucuyu dene */ }
  }
  return null;
}

// BIST hisseleri: liste uygulamanın kendisinden okunur (index.html içindeki HSL)
function hisseler() {
  try {
    const s = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const m = s.match(/const HSL='([^']+)'/);
    return m ? m[1].split(',').map(x => x.split(':')[0] + '.IS') : [];
  } catch (e) { return []; }
}

// ---- radyo ----
function istasyonlar() {
  const s = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const a = s.indexOf('const RF='), b = s.indexOf('const stById');
  if (a < 0 || b < 0) return [];
  return new Function(s.slice(a, b) + ';return ST')();
}

async function rbAra(ad) {
  for (const h of ['de1', 'de2', 'fi1', 'nl1']) {
    try {
      const r = await zaman(8000, s => fetch(`https://${h}.api.radio-browser.info/json/stations/byname/${encodeURIComponent(ad)}?hidebroken=true&order=votes&reverse=true&limit=8`, { headers: UA, signal: s }));
      if (r.ok) return await r.json();
    } catch (e) { /* sonraki sunucu */ }
  }
  return [];
}

// Bir adresin gerçekten ses verdiğini kontrol eder (yalnızca https: telefondaki uygulama http çalamaz)
async function dene(url) {
  if (!/^https:\/\//i.test(url)) return false;
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 9000);
  try {
    const r = await fetch(url, { headers: UA, signal: c.signal, redirect: 'follow' });
    if (!r.ok || !r.body) return false;
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const rd = r.body.getReader(); let n = 0, ilk = '';
    while (n < 16000) { const { done, value } = await rd.read(); if (done) break; if (!ilk) ilk = Buffer.from(value.slice(0, 200)).toString('latin1'); n += value.length; }
    try { await rd.cancel(); } catch (e) {}
    if (/\.m3u8(\?|$)/i.test(url) || ct.includes('mpegurl')) return ilk.startsWith('#EXTM3U');
    if (/text\/html/.test(ct)) return false;
    return n >= 8000;
  } catch (e) { return false; } finally { clearTimeout(t); }
}

async function havuz(isler, es = 8) {
  const out = new Array(isler.length); let i = 0;
  await Promise.all(Array.from({ length: es }, async () => { while (i < isler.length) { const k = i++; out[k] = await isler[k](); } }));
  return out;
}

async function radyoKontrol() {
  const ST = istasyonlar(), sonuc = {};
  await havuz(ST.map(st => async () => {
    let aday = (st.u || []).map(u => u.replace(/^http:\/\//i, 'https://'));
    const adlar = Array.isArray(st.rb) ? st.rb : st.rb ? [st.rb] : [];
    for (const ad of adlar) {
      const x = await rbAra(ad);
      x.forEach(s => { const u = String(s.url_resolved || s.url || '').replace(/^http:\/\//i, 'https://'); if (u) aday.push(u); });
    }
    aday = [...new Set(aday)].slice(0, 10);
    const ok = [];
    for (const u of aday) { if (await dene(u)) ok.push(u); if (ok.length >= 3) break; }
    sonuc[st.id] = ok;
    console.log(ok.length ? '✓' : '✗', st.n, ok[0] || '');
  }), 6);
  return { t: Date.now(), ok: sonuc };
}

// ---- çalıştır ----
let eski = {};
try { eski = JSON.parse(fs.readFileSync(CIKTI, 'utf8')); } catch (e) {}

const q = {};
const sonuclar = await havuz(SEMBOLLER.map(s => () => yahoo(s)), 6);
SEMBOLLER.forEach((s, i) => { if (sonuclar[i]) q[s] = sonuclar[i]; else if (eski.q && eski.q[s]) q[s] = eski.q[s]; });
const HS = hisseler();
const hs = await havuz(HS.map(s => () => yahoo(s, '15m')), 6);
HS.forEach((s, i) => { if (hs[i]) q[s] = hs[i]; else if (eski.q && eski.q[s]) q[s] = eski.q[s]; });
console.log('Hisse:', hs.filter(Boolean).length, '/', HS.length);
console.log('Borsa:', Object.keys(q).length, '/', SEMBOLLER.length);

const radyo = TUR === 1 || !eski.radyo ? await radyoKontrol() : eski.radyo;
fs.writeFileSync(CIKTI, JSON.stringify({ t: Date.now(), q, radyo }));
