// Taner Terminal · İETT durağa canlı varış süreleri (GitHub Actions'ta dakikada bir çalışır)
// Kullanım: node uyari/durak.mjs <klasör>   →  <klasör>/durak.json
// Durak listesi index.html içindeki DURAKLAR dizisinden okunur. Kaynak: iett.istanbul web sitesinin
// "Duraktan Geçen Otobüsler Varış Süresi" servisi (aynı bilgiyi sitede herkes görebiliyor).
import fs from 'node:fs';
import path from 'node:path';
import { metin, coz, UA, durakAdi } from './iett.mjs';

const DIR = process.argv[2] || '/tmp/veri';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const m = html.match(/const DURAKLAR=(\[[^\n]*?\]);/);
const DURAKLAR = m ? JSON.parse(m[1]) : [];
const SITE = 'https://iett.istanbul';
const hata = [];
const oku = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return d; } };
const buyuk = s => s.toLocaleUpperCase('tr-TR');

async function getir(url, opt = {}) {
  let r;
  try { r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(10000), ...opt }); }
  catch (e) { const c = e.cause || {}; throw new Error(`${e.message} [${c.code || c.name || ''}]`); }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}


if (!DURAKLAR.length) { console.log('DURAKLAR bulunamadı'); process.exit(0); }
fs.mkdirSync(DIR, { recursive: true });
const once = oku('durak.json', {});
if (once.kapali && Date.now() < once.kapali) { console.log('durak: iett.istanbul erişimi kapalı, sonra denenecek'); process.exit(0); }
const gun = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const adlar = once.gun === gun && once.adlar ? once.adlar : {};
const d = {};
let ulasti = 0;
for (const g of DURAKLAR) {
  for (const [kod, tahmin] of [...g.k.map(c => [c, 0]), ...(g.t || []).map(c => [c, 1])]) {
    try {
      if (!(kod in adlar)) { try { adlar[kod] = await durakAdi(kod); } catch (e) { adlar[kod] = ''; } }
      // tahmini kodlar (aynı durağın karşı tarafı) adı tutmuyorsa atlanır
      if (tahmin && !(adlar[kod] && buyuk(adlar[kod]).includes(buyuk(g.ara || g.ad)))) continue;
      const h = await getir(`${SITE}/tr/RouteStation/GetStationInfo?dcode=${kod}&langid=1`);
      ulasti++;
      const a = coz(h);
      d[kod] = { ad: adlar[kod] || g.ad, a, ...(a.duyuru && a.duyuru.length ? { n: a.duyuru } : {}) };
      if (!a.length && !(a.duyuru || []).length && /\d\s*(dk|dakika)/i.test(metin(h))) d[kod].ham = metin(h).slice(0, 600); // çözülemeyen biçim: incelemek için
    } catch (e) { hata.push(`${kod}: ${e.message}`); }
  }
}
const kapali = !ulasti && hata.length && hata.every(x => /fetch failed|timeout|HTTP 403/i.test(x));
fs.writeFileSync(path.join(DIR, 'durak.json'), JSON.stringify({ t: Date.now(), gun, adlar, d, hata, ...(kapali ? { kapali: Date.now() + 3 * 3600e3 } : {}) }));
console.log(`durak: ${Object.keys(d).length} durak, ${Object.values(d).reduce((s, x) => s + x.a.length, 0)} varış, hata ${hata.length}`);
if (hata.length) console.log(hata.join('\n'));
