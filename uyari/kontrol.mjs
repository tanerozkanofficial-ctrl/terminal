// Taner Terminal arka plan uyarısı: GitHub Actions her 10 dakikada bir çalıştırır.
// Altın, dolar/euro, petrol, gümüş ve ABD borsalarında günlük ±%ESIK hareket olursa ntfy ile telefona bildirim yollar.
import fs from 'node:fs';

const TOPIC = process.env.NTFY_TOPIC;
const ESIK = Number(process.env.ESIK || 3);
const APP_URL = process.env.APP_URL || '';
const DOSYA = new URL('./durum.json', import.meta.url);
if (!TOPIC) { console.log('NTFY_TOPIC tanımlı değil, çıkılıyor.'); process.exit(0); }

// Elle çalıştırınca (Run workflow) deneme bildirimi gönder
if (process.env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
  await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic: TOPIC, title: '✅ Taner Terminal uyarı servisi çalışıyor',
    message: `Altın, dolar/euro, petrol, gümüş ve ABD borsalarında ±%${ESIK} hareket olunca buraya bildirim gelecek.`, tags: ['white_check_mark'] }) });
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
fs.writeFileSync(DOSYA, JSON.stringify(durum, null, 2) + '\n');
