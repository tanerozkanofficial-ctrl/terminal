// Piyasa takvimi sonuçları: açıklanan veriyi (gerçekleşen), beklentiyi ve önceki değeri bulur.
// Kaynak: haber başlıkları (Google Haberler, yedek Bing Haberler RSS). Tek bir habere güvenilmez;
// aynı rakamı veren en az 2 başlık gerekir (çoğunluk oyu). TÜFE için TCMB'nin tablosu da kullanılır.
import fs from 'node:fs';

const UA = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36', 'Accept-Language': 'tr-TR,tr;q=0.9' };
const SAAT = 36e5, GUN = 864e5;
const tkT = s => Date.parse(s + ':00+03:00');

export function takvimOku() {
  try {
    const s = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const m = s.match(/const TAKVIM=(\[[\s\S]*?\]\]);/);
    return m ? JSON.parse(m[1]) : [];
  } catch (e) { return []; }
}

const ent = s => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
export function rssOku(x) {
  const out = [];
  for (const m of String(x || '').matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const it = m[0], al = t => ent((it.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')) || [])[1] || '');
    const baslik = al('title').replace(/<[^>]+>/g, ' '), acik = al('description').replace(/<[^>]+>/g, ' ');
    const t = Date.parse(al('pubDate'));
    out.push({ m: (baslik + ' — ' + acik).replace(/\s+/g, ' ').trim(), b: baslik.trim(), t: isFinite(t) ? t : 0 });
  }
  return out;
}

const sayi = s => { const v = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return isFinite(v) ? v : null; };
const N = '(-?\\d{1,3}(?:[.,]\\d{1,2})?)';
const YZ = '(?:yüzde|%)\\s*';
// Bir metinde aylık / yıllık oranı ara ("ekimdeki", "önceki", "geçen ay" gibi eski değerleri atla)
const ARA = "(?:(?!deki|daki|teki|taki|önceki|geçen|ten |tan |den |dan )[^.%\\d]){0,30}?";
function oranlar(m) {
  const ay = m.match(new RegExp(`aylık${ARA}${YZ}${N}`, 'i'));
  const yil = m.match(new RegExp(`yıllık${ARA}${YZ}${N}`, 'i'));
  return { ay: ay ? sayi(ay[1]) : null, yil: yil ? sayi(yil[1]) : null };
}
const BEK = /beklen|bekliyor|tahmin|anket|öngör|medyan|konsensüs/i;
const DIS_TR = /\bABD\b|Amerika|Euro Bölgesi|Avro Bölgesi|Almanya|İngiltere|Japonya|Çin\b|Rusya|İTO|İstanbul Ticaret|ENAG|Türk-İş|mutfak|Yİ-ÜFE'de|ÜFE yıllık/i;

// Tür başına: arama sorgusu, metin uygun mu, metinden değer çıkar
const TUR = {
  tufe: {
    q: e => `${ay(e)} enflasyon TÜFE aylık yıllık`,
    uygun: m => /enflasyon|TÜFE/i.test(m) && !DIS_TR.test(m),
    al: m => { const o = oranlar(m); return o.ay != null && o.yil != null && Math.abs(o.ay) < 20 && o.yil > 0 && o.yil < 150 ? o : null; },
    anahtar: v => `${v.ay}|${v.yil}`,
    alB: m => { const o = oranlar(m); if (o.ay == null) { const r = m.match(new RegExp(`${YZ}${N}'?[a-zçğıöşü]*\\s+(?:olarak\\s+)?(?:bekl|olması bekl|tahmin|öngör)`, 'i')); if (r) o.ay = sayi(r[1]); }
      return o.ay != null && Math.abs(o.ay) < 20 ? o : null; },
    anahtarB: v => `${v.ay}`
  },
  cpi: {
    q: e => `ABD ${ay(e)} enflasyon TÜFE`,
    uygun: m => /\bABD\b|Amerika/i.test(m) && /enflasyon|TÜFE|tüketici fiyat/i.test(m) && !/Türkiye|TÜİK|çekirdek enflasyon yıllık/i.test(m),
    al: m => { const o = oranlar(m); return o.yil != null && o.yil > -5 && o.yil < 20 ? o : null; },
    anahtar: v => `${v.yil}`
  },
  tcmb: {
    q: () => 'TCMB politika faizi kararı',
    uygun: m => /TCMB|Merkez Bankası/i.test(m) && /faiz/i.test(m) && !/\bFed\b|ECB|Avrupa Merkez/i.test(m),
    al: m => {
      let r = m.match(new RegExp(`${YZ}${N}'?[dt][ae]n\\s+${YZ}${N}`, 'i'));
      if (r) { const o = sayi(r[1]), y = sayi(r[2]); if (o > 0 && y > 0 && o < 100 && y < 100) return { faiz: y, once: o }; }
      r = m.match(new RegExp(`(?:politika faizi(?:ni)?|faizi|faiz oranını|haftalık repo(?: faizini)?)[^.]{0,40}?${YZ}${N}`, 'i'));
      if (r) { const y = sayi(r[1]); if (y > 0 && y < 100) return { faiz: y, sabit: /sabit|değiştirmedi|aynı/i.test(m) || undefined }; }
      return null;
    },
    anahtar: v => `${v.faiz}`
  },
  fed: {
    q: () => 'Fed faiz kararı',
    uygun: m => /\bFed\b|Federal Rezerv|FOMC/i.test(m) && /faiz/i.test(m),
    al: m => {
      const r = m.match(new RegExp(`${YZ}${N}\\s*(?:[-–]|ile)\\s*(?:yüzde\\s*|%)?${N}`, 'i')) || m.match(new RegExp(`${N}\\s*[-–]\\s*%?${N}\\s*(?:aralığ|band)`, 'i'));
      if (r) { const a = sayi(r[1]), b = sayi(r[2]); if (a >= 0 && b > a && b < 15 && b - a <= 0.5) return { aralik: `${a.toFixed(2)}-${b.toFixed(2)}`, ust: b }; }
      return null;
    },
    anahtar: v => v.aralik
  }
};
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
function ay(e) { const m = String(e[2]).match(/\(([^)]+)\)/); return m ? m[1] : AYLAR[(new Date(tkT(e[0])).getUTCMonth() + 11) % 12]; }

// Çoğunluk oyu: aynı değeri veren en çok başlık. Gerçekleşen: açıklamadan sonra yayımlanan haberler
// (metnin "beklenti" kelimesinden önceki kısmı). Beklenti: açıklamadan önce yayımlanan ve beklenti/tahmin geçen haberler.
const kes = s => { const i = s.search(BEK); return i > 0 ? s.slice(0, i) : i === 0 ? '' : s; };
export function oyla(haberler, tur, bas, bit, beklenti) {
  const T = TUR[tur], al = beklenti ? (T.alB || T.al) : T.al, an = beklenti ? (T.anahtarB || T.anahtar) : T.anahtar, say = new Map();
  for (const h of haberler) {
    if (!h.t || h.t < bas || h.t > bit) continue;
    if (!T.uygun(h.m)) continue;
    let v;
    if (beklenti) { if (!BEK.test(h.m)) continue; v = al(h.m) || al(h.b); }
    else v = al(kes(h.b)) || al(kes(h.m));
    if (!v) continue;
    const k = an(v), x = say.get(k) || { v, n: 0 }; x.n++; for (const q in v) if (x.v[q] == null && v[q] != null) x.v = { ...x.v, [q]: v[q] }; say.set(k, x);
  }
  const s = [...say.values()].sort((a, b) => b.n - a.n);
  return s.length && s[0].n >= 2 && (!s[1] || s[0].n > s[1].n) ? { ...s[0].v, n: s[0].n } : null;
}

function zaman(ms, f) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return f(c.signal).finally(() => clearTimeout(t)); }
async function haberAra(q) {
  const urller = [`https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:10d')}&hl=tr&gl=TR&ceid=TR:tr`,
    `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=tr-TR&cc=TR`];
  for (const u of urller) {
    try {
      const r = await zaman(12000, s => fetch(u, { headers: UA, signal: s }));
      if (!r.ok) continue;
      const l = rssOku(await r.text());
      if (l.length) return l;
    } catch (e) { /* yedeğe geç */ }
  }
  return [];
}

// TCMB'nin TÜFE tablosu: "10-2026 | 29.77 | 2.58" (yıllık, aylık)
export function tcmbTufe(h) {
  const out = {};
  for (const m of String(h || '').matchAll(/(\d{2})-(20\d\d)\s*<\/td>\s*<td[^>]*>\s*(-?[\d.,]+)\s*<\/td>\s*<td[^>]*>\s*(-?[\d.,]+)/gi)) out[`${m[2]}-${m[1]}`] = { yil: sayi(m[3]), ay: sayi(m[4]) };
  return out;
}
async function tcmbTablo() {
  try {
    const r = await zaman(12000, s => fetch('https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Istatistikler/Enflasyon+Verileri/Tuketici+Fiyatlari', { headers: UA, signal: s }));
    return r.ok ? tcmbTufe(await r.text()) : {};
  } catch (e) { return {}; }
}
const ayKod = (e, geri = 1) => { const d = new Date(tkT(e[0])); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - geri); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

// eski: önceki veri.json'daki tk. Döner: yeni tk
export async function takvimSonuclari(eski = {}, simdi = Date.now()) {
  const T = takvimOku(), tk = {};
  // Son 60 günün sonuçlarını koru
  for (const [k, v] of Object.entries(eski || {})) if (v && tkT(k.split('|')[0]) > simdi - 60 * GUN) tk[k] = v;
  let tablo = null;
  const tcmb = async () => tablo || (tablo = await tcmbTablo());
  let sorgu = 0;
  for (const e of T) {
    const t = tkT(e[0]), tur = e[1], k = e[0] + '|' + tur; if (!TUR[tur]) continue;
    const x = tk[k] = { ...(tk[k] || {}) };
    // Gerçekleşen: açıklamadan sonraki 3 gün içinde, emin olunana kadar (10 dk arayla) ara
    if (t <= simdi && t > simdi - 3 * GUN && !(x.a && x.a.n >= 3) && (!x.qa || simdi - x.qa > 10 * 6e4) && sorgu < 3) {
      x.qa = simdi; sorgu++;
      if (tur === 'tufe') { const tb = await tcmb(), r = tb[ayKod(e)]; if (r && r.ay != null) x.a = { ...r, n: 9, k: 'TCMB' }; }
      if (!(x.a && x.a.n >= 3)) { const v = oyla(await haberAra(TUR[tur].q(e)), tur, t - 5 * 6e4, t + 3 * GUN, false); if (v && (!x.a || v.n > x.a.n)) x.a = v; }
    }
    // Beklenti: açıklamadan önceki 8 gün içinde, 3 saatte bir
    if (t > simdi && t < simdi + 8 * GUN && (!x.qb || simdi - x.qb > 3 * SAAT) && sorgu < 3) {
      x.qb = simdi; sorgu++;
      const v = oyla(await haberAra(TUR[tur].q(e) + ' beklenti'), tur, t - 10 * GUN, t - 60e3, true); if (v) x.b = v;
    }
    // Açıklama geçmiş ama beklenti hiç bulunmamışsa bir kez geriye dönük ara
    if (t <= simdi && t > simdi - 3 * GUN && !x.b && !x.qb && sorgu < 3) {
      x.qb = simdi; sorgu++;
      const v = oyla(await haberAra(TUR[tur].q(e) + ' beklenti'), tur, t - 10 * GUN, t - 60e3, true); if (v) x.b = v;
    }
    // Önceki: aynı türün bir önceki sonucu (TÜFE'de TCMB tablosu)
    if (!x.o && t > simdi - 3 * GUN && t < simdi + 8 * GUN) {
      const onceki = T.filter(z => z[1] === tur && tkT(z[0]) < t).pop(), ov = onceki && tk[onceki[0] + '|' + tur];
      if (ov && ov.a) x.o = { ...ov.a, n: undefined };
      else if (tur === 'tufe') { const tb = await tcmb(), r = tb[ayKod(e, 2)]; if (r && r.ay != null) x.o = r; }
    }
    if (!x.a && !x.b && !x.o && !x.qa && !x.qb) delete tk[k];
  }
  return tk;
}
