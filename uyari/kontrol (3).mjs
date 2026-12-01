// Taner Terminal arka plan uyarısı: GitHub Actions her 10 dakikada bir çalıştırır.
// Altın, dolar/euro, petrol, gümüş ve ABD borsalarında günlük ±%ESIK hareket olursa ntfy ile telefona bildirim yollar.
import fs from 'node:fs';
import { grupVaris } from './iett.mjs';

const TOPIC = process.env.NTFY_TOPIC;
const ESIK = Number(process.env.ESIK || 3);
const APP_URL = process.env.APP_URL || '';
const DOSYA = new URL('./durum.json', import.meta.url);
if (!TOPIC) { console.log('NTFY_TOPIC tanımlı değil, çıkılıyor.'); process.exit(0); }

// Elle çalıştırınca (Run workflow) deneme bildirimi gönder
if (process.env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
  await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic: TOPIC, title: '✅ Taner Terminal uyarı servisi çalışıyor',
    message: `Altın, dolar/euro, petrol, gümüş ve ABD borsalarında ±%${ESIK} hareket olunca buraya bildirim gelecek.` }) });
}

const GRUPLAR = [
  ['altin', '🥇', 'Altın', [['GC=F', 'Ons altın']]],
  ['doviz', '💵', 'Dolar / Euro', [['USDTRY=X', 'Dolar/TL'], ['EURTRY=X', 'Euro/TL']]],
  ['petrol', '🛢️', 'Petrol', [['BZ=F', 'Brent'], ['CL=F', 'WTI']]],
  ['gumus', '🥈', 'Gümüş', [['SI=F', 'Ons gümüş']]],
  ['abd', '🇺🇸', 'ABD borsaları', [['^GSPC', 'S&P 500'], ['^NDX', 'Nasdaq 100'], ['^DJI', 'Dow Jones']]],
];

const fmt = (v, d = 2) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });

async function fiyat(sym) {
  for (const h of ['query1', 'query2']) {
    try {
      const r = await fetch(`https://${h}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=5m`,
        { headers: { 'User-Agent': 'Mozilla/5.0 (TanerTerminalUyari)' } });
      if (!r.ok) continue;
      const m = (await r.json()).chart.result[0].meta;
      const p = m.regularMarketPrice, prev = m.chartPreviousClose ?? m.previousClose;
      if (p > 0 && prev > 0) return { p, c: (p / prev - 1) * 100, t: (m.regularMarketTime || 0) * 1000 };
    } catch (e) { /* diğer sunucuyu dene */ }
  }
  return null;
}

// İstanbul hava durumu (Open-Meteo): sıcaklık ve yağmur uyarısı
async function hava() {
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=41.04&longitude=28.98&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum&timezone=Europe%2FIstanbul&forecast_days=1', { signal: AbortSignal.timeout(10000) });
    const d = (await r.json()).daily, en = Math.round(d.temperature_2m_min[0]), ey = Math.round(d.temperature_2m_max[0]), ol = d.precipitation_probability_max[0] ?? 0, mm = d.precipitation_sum[0] ?? 0;
    const s = [`🌡️ İstanbul bugün ${en}° / ${ey}°`];
    if (ol >= 50 || mm >= 1) s.push(`☂️ Yağmur bekleniyor (%${ol}${mm ? ', ' + fmt(mm, 1) + ' mm' : ''}) — şemsiye al`);
    return s;
  } catch (e) { return null; }
}
const ayar = (() => { try { return fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'); } catch { return ''; } })();
const ayarStr = ad => (ayar.match(new RegExp(`[ ,]${ad}="([^"]*)"`)) || [])[1] || '';
const ayarJson = (ad, d) => { const m = ayar.match(new RegExp(`const ${ad}=(\\[[^\\n]*?\\]|"[^"]*");`)); try { return m ? JSON.parse(m[1]) : d; } catch { return d; } };
async function gonder(body) { if (APP_URL) body.click = APP_URL; const r = await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic: TOPIC, ...body }) }); return r.status; }

const bugun = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
let durum = {};
try { durum = JSON.parse(fs.readFileSync(DOSYA, 'utf8')); } catch (e) {}
if (durum.gun !== bugun) durum = { gun: bugun, gonderilen: {} };

for (const [id, emoji, ad, semboller] of GRUPLAR) {
  const veriler = [];
  for (const [sym, isim] of semboller) {
    const f = await fiyat(sym);
    // 6 saatten eski fiyatlar (kapalı piyasa) dikkate alınmaz
    if (f && Date.now() - f.t < 6 * 3600e3) veriler.push({ isim, ...f });
  }
  for (const yon of ['up', 'dn']) {
    const hit = veriler.filter(v => yon === 'up' ? v.c >= ESIK : v.c <= -ESIK);
    if (!hit.length) continue;
    const mx = Math.max(...hit.map(v => Math.abs(v.c)));
    const seviye = mx >= ESIK + 2 ? 2 : 1, anahtar = id + '|' + yon;
    if ((durum.gonderilen[anahtar] || 0) >= seviye) continue;
    durum.gonderilen[anahtar] = seviye;
    const baslik = `${emoji} ${ad} sert ${yon === 'up' ? 'yükseldi 🚀' : 'düştü 📉'}`;
    const mesaj = hit.map(v => `${v.isim}: ${fmt(v.p)} (${v.c > 0 ? '+' : '−'}%${fmt(Math.abs(v.c))})`).join('\n');
    const body = { topic: TOPIC, title: baslik, message: mesaj, priority: 4, tags: [yon === 'up' ? 'chart_with_upwards_trend' : 'chart_with_downwards_trend'] };
    if (APP_URL) body.click = APP_URL;
    const r = await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify(body) });
    console.log(baslik, '→', r.status);
  }
}
// ---- Sabah özeti: hafta içi, sabah 08:30–13:00 arasındaki ilk çalışmada bir kez ----
const trSaat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date());
const parca = t => (trSaat.find(x => x.type === t) || {}).value;
const dk = Number(parca('hour')) * 60 + Number(parca('minute')), gun = parca('weekday');
if (process.env.OZET !== '0' && !durum.ozet && !['Sat', 'Sun'].includes(gun) && dk >= 8 * 60 + 30 && dk < 13 * 60) {
  const [usd, eur, ons, brent, bist, spx, btc] = await Promise.all(['USDTRY=X', 'EURTRY=X', 'GC=F', 'BZ=F', 'XU100.IS', '^GSPC', 'BTC-USD'].map(fiyat));
  const ok = (v, c) => (c > 0 ? '▲ +' : c < 0 ? '▼ −' : '') + '%' + fmt(Math.abs(c));
  const sat = [];
  const hv = await hava();
  if (hv) sat.push(...hv, '');
  if (usd) sat.push(`💵 Dolar: ${fmt(usd.p, 4)} ₺  ${ok(0, usd.c)}`);
  if (eur) sat.push(`💶 Euro: ${fmt(eur.p, 4)} ₺  ${ok(0, eur.c)}`);
  if (ons && usd) sat.push(`🥇 Gram altın: ~${fmt(ons.p * usd.p / 31.1035, 0)} ₺  ${ok(0, ons.c + usd.c)}`);
  if (ons) sat.push(`🌕 Ons altın: $${fmt(ons.p, 0)}  ${ok(0, ons.c)}`);
  if (brent) sat.push(`🛢️ Brent: $${fmt(brent.p)}  ${ok(0, brent.c)}`);
  if (bist) sat.push(`📊 BIST 100: ${fmt(bist.p, 0)}  ${ok(0, bist.c)}`);
  if (spx) sat.push(`🇺🇸 S&P 500: ${fmt(spx.p, 0)}  ${ok(0, spx.c)}`);
  if (btc) sat.push(`₿ Bitcoin: $${fmt(btc.p, 0)}  ${ok(0, btc.c)}`);
  // Takvim: bugün ve bir sonraki iş günü (liste uygulamanın kendisinden okunur)
  try {
    const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const m = html.match(/const TAKVIM=(\[.*?\]);/);
    if (m) {
      const tk = JSON.parse(m[1]);
      const trGun = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
      const bugunS = trGun(new Date());
      let ileri = new Date(Date.now() + 864e5); while ([0, 6].includes(new Date(trGun(ileri) + 'T12:00:00Z').getUTCDay())) ileri = new Date(+ileri + 864e5);
      const sonrakiS = trGun(ileri), etiket = gun === 'Fri' ? 'Pazartesi' : 'Yarın';
      const satirlar = tk.filter(e => e[0].slice(0, 10) === bugunS).map(e => `📅 Bugün ${e[0].slice(11)} · ${e[2]}`)
        .concat(tk.filter(e => e[0].slice(0, 10) === sonrakiS).map(e => `🗓️ ${etiket} ${e[0].slice(11)} · ${e[2]}`));
      if (satirlar.length) sat.push('', ...satirlar);
    }
  } catch (e) { console.log('Takvim okunamadı', e.message); }
  if (sat.length >= 3) {
    const body = { topic: TOPIC, title: '☀️ Günaydın · piyasa özeti', message: sat.join('\n'), priority: 3 };
    if (APP_URL) body.click = APP_URL;
    const r = await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify(body) });
    console.log('Sabah özeti →', r.status);
    durum.ozet = true;
  }
}

// ---- Yola çık / eve dön: hafta içi YOLCIK (evden) ve YOLDON (işten) saatlerinden sonraki 30 dk içinde birer kez ----
{
  const DUR = ayarJson('DURAKLAR', []);
  for (const [anahtar, saat, yon, baslik] of [['yol', ayarStr('YOLCIK'), 'g', '🚌 Yola çıkma vakti'], ['don', ayarStr('YOLDON'), 'd', '🏠 Eve dönüş · otobüsler']]) {
    if (!saat || process.env.YOL === '0' || durum[anahtar] || ['Sat', 'Sun'].includes(gun)) continue;
    const bas = Number(saat.split(':')[0]) * 60 + Number(saat.split(':')[1] || 0);
    if (dk < bas || dk >= bas + 30) continue;
    const sat = [];
    for (const g of DUR.filter(x => x.yon === yon)) {
      const gor = new Set(), benim = (await grupVaris(g)).filter(a => (g.hat || []).includes(a[0])).sort((a, b) => a[2] - b[2]).filter(a => !gor.has(a[0]) && gor.add(a[0])).slice(0, 4);
      const yol = yon === 'g' ? `${g.ad} → ${g.ins}` : `${g.ad} (İTÜ'den M2 ile ${g.m2} durak) → ${g.ins}`;
      sat.push(`🚏 ${yol}: ` + (benim.length ? benim.map(a => `${a[0]} ${a[2]} dk${a[4] ? '*' : ''}`).join(' · ') : 'yaklaşan otobüs yok'));
    }
    if (yon === 'g') { const hv = await hava(); if (hv && hv[1]) sat.push(hv[1]); sat.push('🚇 Aktarma: M2 Hacıosman yönü → İTÜ-Ayazağa'); }
    else sat.unshift('🚇 İTÜ-Ayazağa → M2 Yenikapı yönü');
    if (sat.some(x => x.includes(' dk'))) {
      if (sat.some(x => x.includes('*'))) sat.push('* henüz kalkmamış ya da sinyali yok');
      console.log(baslik, '→', await gonder({ title: baslik, message: sat.join('\n'), priority: 4, tags: ['bus'] }));
      durum[anahtar] = true;
    }
  }
}

// ---- Akşam kapanış özeti: hafta içi 18:15–21:00 arasındaki ilk çalışmada bir kez ----
if (process.env.AKSAM !== '0' && !durum.aksam && !['Sat', 'Sun'].includes(gun) && dk >= 18 * 60 + 15 && dk < 21 * 60) {
  const [usd, eur, ons, brent, bist, btc] = await Promise.all(['USDTRY=X', 'EURTRY=X', 'GC=F', 'BZ=F', 'XU100.IS', 'BTC-USD'].map(fiyat));
  const ok = c => (c > 0 ? '▲ +' : c < 0 ? '▼ −' : '') + '%' + fmt(Math.abs(c));
  const sat = [];
  if (bist) sat.push(`📊 BIST 100 kapanış: ${fmt(bist.p, 0)}  ${ok(bist.c)}`);
  if (usd) sat.push(`💵 Dolar: ${fmt(usd.p, 4)} ₺  ${ok(usd.c)}`);
  if (eur) sat.push(`💶 Euro: ${fmt(eur.p, 4)} ₺  ${ok(eur.c)}`);
  if (ons && usd) sat.push(`🥇 Gram altın: ~${fmt(ons.p * usd.p / 31.1035, 0)} ₺  ${ok(ons.c + usd.c)}`);
  if (brent) sat.push(`🛢️ Brent: $${fmt(brent.p)}  ${ok(brent.c)}`);
  if (btc) sat.push(`₿ Bitcoin: $${fmt(btc.p, 0)}  ${ok(btc.c)}`);
  // Günün en çok yükselen/düşen hisseleri (sunucunun yazdığı veri dosyasından)
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY}/veri/veri.json`, { signal: AbortSignal.timeout(10000) });
    const q = (await r.json()).q || {}, h = Object.entries(q).filter(([k, v]) => k.endsWith('.IS') && k !== 'XU100.IS' && v.p > 0 && v.prev > 0)
      .map(([k, v]) => [k.replace('.IS', ''), (v.p / v.prev - 1) * 100]).sort((a, b) => b[1] - a[1]);
    if (h.length >= 4) sat.push('', `🚀 En çok yükselen: ${h.slice(0, 2).map(x => `${x[0]} ${ok(x[1])}`).join(' · ')}`, `🔻 En çok düşen: ${h.slice(-2).reverse().map(x => `${x[0]} ${ok(x[1])}`).join(' · ')}`);
  } catch (e) { console.log('Hisse verisi okunamadı', e.message); }
  if (sat.length >= 3) { console.log('Akşam özeti →', await gonder({ title: '🌆 Günün kapanışı', message: sat.join('\n'), priority: 3 })); durum.aksam = true; }
}

fs.writeFileSync(DOSYA, JSON.stringify(durum, null, 2) + '\n');
