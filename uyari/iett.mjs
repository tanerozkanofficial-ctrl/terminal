// İETT web sitesi yardımcıları (durak.mjs ve kontrol.mjs ortak kullanır)
export const metin = s => s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&#(\d+);/g, (x, n) => String.fromCharCode(n)).replace(/\s+/g, ' ').trim();
export const HAT = /^(?:\d{1,3}[A-ZÇĞİÖŞÜ]{0,4}|[A-ZÇĞİÖŞÜ]{1,3}\d{1,3}[A-ZÇĞİÖŞÜ]{0,2})$/;
export const UA = { 'User-Agent': 'Mozilla/5.0 (TanerTerminal; kisisel kullanim)' };
export async function varislar(kod) {
  const r = await fetch(`https://iett.istanbul/tr/RouteStation/GetStationInfo?dcode=${kod}&langid=1`, { headers: UA, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return coz(await r.text());
}
// Varış listesini çöz. İETT satırları örn. "63 KAĞITHANE / ÇELİKTEPE - KABATAŞ (16:30) 2 dk" ya da tablo hücreleri biçiminde.
// Dönen her kayıt: [hat, hat adı, kalan dk, saat, B işareti]
const KOD = '(\\d{1,3}[A-ZÇĞİÖŞÜ]{0,4}|[A-ZÇĞİÖŞÜ]{1,3}\\d{1,3}[A-ZÇĞİÖŞÜ]{0,2})';
const SATIR = new RegExp(`(?:^|\\s)${KOD}\\s+(.+?)\\s*(?:\\(\\s*(\\d{1,2}:\\d{2})\\s*\\))?\\s*(?:\\b(B)\\b\\s*)?(\\d{1,3})\\s*(?:dk|dakika)\\b`, 'i');
// Rötar / iptal / trafik duyuruları varış değildir; ayrı listede tutulur (out.duyuru = [[hat, metin], ...])
const DUYURU = /rötar|nedeniyle|yapılamayacak|yapılmayacak|kalkışlı|iptal|duyuru|değişiklik|aksama|güzergah|hizmet veril|seferler/i;
export function coz(h) {
  const out = [], duyuru = [], gor = new Set();
  const not = (kod, tx) => {
    tx = tx.replace(/^\s*[:;,.\-–]+\s*/, '').replace(/(\s+\d{1,3}\s*dk)+\s*$/i, '').replace(/\s+/g, ' ').trim();
    const k = kod + '|' + tx.slice(0, 50); if (tx && !gor.has(k)) { gor.add(k); duyuru.push([kod, tx.slice(0, 220)]); }
  };
  const ekle = (kod, ad, dk, saat, b, ham) => {
    kod = kod.replace(/\s/g, ''); ad = ad.trim();
    if (/^[:;,.\-–]/.test(ad) || /^dakika\b/i.test(ad) || DUYURU.test(ad) || (ham && DUYURU.test(ham) && !saat)) { not(kod, (ham || ad).replace(new RegExp('^' + kod + '\\s*'), '')); return; }
    const z = ad.match(/\s*\(?\s*(\d{1,2}:\d{2})\s*\)?\s*$/); if (z) { saat = saat || z[1]; ad = ad.slice(0, z.index); }
    out.push([kod, ad.trim().slice(0, 60), +dk, saat || '', b ? 1 : 0]);
  };
  let bloklar = [...h.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(x => x[0]);
  if (!bloklar.length) bloklar = [...h.matchAll(/<li\b[\s\S]*?<\/li>/gi)].map(x => x[0]);
  for (const s of bloklar) {
    const t = metin(s), z = t.match(SATIR);
    if (z) { ekle(z[1], z[2], z[5], z[3], z[4] || /<b[^>]*>\s*B\s*<\/b>/i.test(s), t); continue; }
    if (DUYURU.test(t)) { const k = (t.match(new RegExp('^' + KOD + '\\b')) || [])[1] || ''; not(k, t.replace(k, '')); continue; }
    // hücre hücre: hat kodu ayrı hücrede
    const hucre = [...s.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(x => metin(x[1]));
    const kod = hucre.find(c => HAT.test(c.replace(/\s/g, ''))); if (!kod) continue;
    let dk = null, saat = '';
    for (const c of hucre) { if (c === kod) continue; const a = c.match(/(\d{1,2}):(\d{2})/); if (a) saat = a[0]; const d = c.match(/(\d{1,3})\s*(?:dk|dakika)\b/i); if (d) dk = d[1]; }
    if (dk == null) continue;
    const ad = hucre.filter(c => c !== kod && !/^\(?\d{1,2}:\d{2}\)?$/.test(c) && !/\d\s*(dk|dakika)\b/i.test(c) && c !== 'B').sort((a, b) => b.length - a.length)[0] || '';
    ekle(kod, ad, dk, saat, /\bB\b/.test(t.replace(kod, '')));
  }
  if (!out.length && !duyuru.length) { // düz metin
    const g = new RegExp(SATIR.source, 'gi'), t = metin(h);
    for (const z of t.matchAll(g)) ekle(z[1], z[2], z[5], z[3], z[4]);
  }
  out.sort((a, b) => a[2] - b[2]); out.duyuru = duyuru;
  return out;
}

export async function durakAdi(kod) {
  const h = await (await fetch(`https://iett.istanbul/StationDetail?dkod=${kod}`, { headers: UA, signal: AbortSignal.timeout(10000) })).text();
  const t = (h.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const h1 = (h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '';
  return metin(h1 || t).replace(/\s*-\s*İETT.*$/i, '').trim();
}

// Bir durak grubunun (aynı durağın iki tarafı) varışları; tahmini kodlar ad tutmazsa atlanır
export async function grupVaris(g) {
  const tum = [];
  for (const [kod, tahmin] of [...g.k.map(c => [c, 0]), ...(g.t || []).map(c => [c, 1])]) {
    try {
      if (tahmin) { const ad = await durakAdi(kod); if (!ad.toLocaleUpperCase('tr-TR').includes((g.ara || g.ad).toLocaleUpperCase('tr-TR'))) continue; }
      tum.push(...await varislar(kod));
    } catch (e) { /* bir taraf okunamazsa diğerleriyle devam */ }
  }
  return tum;
}
