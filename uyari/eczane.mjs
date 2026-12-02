// Taner Terminal · Nöbetçi eczane listesi (GitHub Actions'ta günde birkaç kez çalışır)
// Kullanım: node uyari/eczane.mjs <klasör>   →  <klasör>/eczane.json
// Kaynaklar (iki ayrı kaynak karşılaştırılır; ikisinde de geçen eczane "teyitli" sayılır):
//   1) nobetcieczane.org — herkese açık MCP servisi (JSON-RPC), olmazsa ilçe sayfası
//   2) hukukihaber.net — ilçe sayfası (tarihli, harita koordinatlı)
// Ev adresleri burada YOK: sunucu sadece ilçe listelerini çeker, en yakını telefon kendisi hesaplar.
// Hangi ilçeler olduğu TT_GIZLI gizli ayarındadır; çıktı dosyası şifrelidir.
import fs from 'node:fs';
import path from 'node:path';
import { gizli, sifrele, ac } from './gizli.mjs';

const DIR = process.argv[2] || '/tmp/veri';
const ZORLA = process.argv.includes('--zorla');
const G = gizli();
const ILCELER = (G && G.ilce) || []; // [['İlçe adı','ilce-slug'], ...] — TT_GIZLI'den
const UA = { 'User-Agent': 'Mozilla/5.0 (TanerTerminal; kisisel kullanim; github.com/tanerozkanofficial-ctrl/terminal)' };
const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const hata = [];
const baslik = s => s === s.toLocaleUpperCase('tr-TR') ? s.toLocaleLowerCase('tr-TR').replace(/(^|[\s(.'-])(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr-TR')) : s;
const bekle = ms => new Promise(r => setTimeout(r, ms));
const trGun = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
const trSaat = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const sade = s => String(s || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
export const anahtar = ad => sade(ad).replace(/eczanesi|eczane/g, '').replace(/[^a-z0-9]/g, '');

async function getir(url, opt = {}) {
  let r;
  try { r = await fetch(url, { ...opt, headers: { ...UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.ms || 15000) }); }
  catch (e) { const c = e.cause || {}; throw new Error(`${e.message} [${c.code || c.name || ''}]`); }
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.slice(0, 60));
  return r;
}

// ---------- Ortak ayrıştırıcılar ----------
const ent = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (x, n) => String.fromCharCode(n)).replace(/&#x([0-9a-f]+);/gi, (x, n) => String.fromCharCode(parseInt(n, 16)));
const TEL = /(?:\+?90[\s.-]*)?\(?0?\s*[2-5]\d{2}\)?[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}/;
const KOOR = /(4[01]\.\d{3,})\s*,\s*(2[89]\.\d{3,})/;
const ADRES = /(mahalle|mah\.|mh\.|cadde|cad\.|cd\.|sokak|sok\.|sk\.|bulvar|blv|no\s*:|no:)/i;
const SAAT = /(\d{1,2}[:.]\d{2})\s*[–—-]\s*(\d{1,2}[:.]\d{2})/;
const ADI = /^(?:[*_#>\s]|\d+[.)]\s)*(.{2,60}?\b(?:Eczanes[iİ]|ECZANES[İI])(?:\s*\([^)]{1,6}\))?)(?=$|[\s*_|,–—-])/;
const telNo = s => { const d = String(s || '').replace(/\D/g, ''); const n = d.startsWith('90') ? d.slice(2) : d.startsWith('0') ? d.slice(1) : d; return n.length === 10 ? '0' + n : ''; };
const mahOf = s => { const m = String(s || '').match(/([A-Za-zÇĞİÖŞÜçğıöşü0-9.' ]{2,30}?)\s+(?:Mahallesi|MAHALLESİ|Mah\.?|MAH\.?|Mh\.?|MH\.?)(?=[\s,]|$)/); return m ? baslik(m[1].trim()) : ''; };
const temizAdres = s => s.replace(/⟦[^⟧]*⟧/g, ' ').replace(new RegExp(TEL.source, 'g'), ' ').replace(/^[\s—–\-·|:]+/, '').replace(/^(adres|address)\s*:\s*/i, '').replace(/\s*\(?\s*(harita|yol tarifi)[^)]*\)?/i, '').replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/[\s·|,—–-]+$/, '').trim();

// Satırlara bölünmüş metinden eczane kartlarını çıkar (HTML'den ya da MCP'nin düz metninden)
export function metindenListe(satirlar, ilce) {
  const il = sade(ilce), idx = [];
  satirlar.forEach((s, i) => { const t = s.replace(/⟦[^⟧]*⟧/g, ' ').trim(), m = t.match(ADI); if (m && !/nöbetçi|en yakın|listesi|nerede|hangi|bul\b/i.test(m[1])) idx.push([i, baslik(m[1].replace(/[*_]/g, '').trim()), t.slice(m[0].length)]); });
  const out = [];
  idx.forEach(([i, ad, kalan], n) => {
    const son = n + 1 < idx.length ? idx[n + 1][0] : Math.min(satirlar.length, i + 14);
    const parca = [kalan, ...satirlar.slice(i + 1, Math.min(son, i + 14))].filter(Boolean), hep = parca.join(' \n ');
    if (il && !sade(hep).includes(il) && !sade(ad).includes(il)) return; // başka ilçe (kenar menü vb.)
    const tel = (hep.match(/⟦tel:([^⟧]+)⟧/i) || [])[1] || (parca.map(x => x.replace(/⟦[^⟧]*⟧/g, ' ')).join(' ').match(TEL) || [])[0] || '';
    const k = hep.match(KOOR), sa = hep.replace(/⟦[^⟧]*⟧/g, ' ').match(SAAT);
    const adr = temizAdres((parca.find(x => ADRES.test(x.replace(/⟦[^⟧]*⟧/g, ''))) || '').replace(/^(?:[*_#>\s])+/, ''));
    if (!adr && !tel && !k) return;
    out.push({ ad, adr: adr.slice(0, 160), mah: mahOf(adr), tel: telNo(tel), la: k ? +k[1] : null, lo: k ? +k[2] : null, s: sa ? `${sa[1].replace('.', ':')} – ${sa[2].replace('.', ':')}` : '' });
  });
  return out;
}

export function htmldenSatir(h) {
  let s = h.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>/gi, (m, u) => ` ⟦${ent(u)}⟧ `);
  s = s.replace(/<\/?(br|p|div|li|ul|ol|h[1-6]|tr|td|th|dd|dt|dl|article|section|header|footer|table|tbody|button|figure|figcaption)\b[^>]*>/gi, '\n');
  s = ent(s.replace(/<[^>]+>/g, ' '));
  return s.split('\n').map(x => x.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean);
}

// JSON içinden eczane nesneleri dizisini bul ve alanları eşle
const anahtarBul = (o, re) => Object.keys(o).find(k => re.test(k));
function duzle(o, on = '', d = {}) { for (const [k, v] of Object.entries(o || {})) { if (v && typeof v === 'object' && !Array.isArray(v) && on.split('.').length < 3) duzle(v, on + k + '.', d); else d[on + k] = v; } return d; }
export function nesneEsle(o0) {
  const o = duzle(o0), str = k => (k && o[k] != null && typeof o[k] !== 'object') ? String(o[k]).trim() : '';
  let ad = str(anahtarBul(o, /(^|\.)(ad|adi|adı|name|isim|eczane|eczane_?ad[ıi]?|eczaneadi|pharmacy_?name|pharmacyname|title|unvan)$/i));
  if (!/eczane/i.test(ad)) { const v = Object.values(o).find(v => typeof v === 'string' && /Eczanes[iİ]\b/.test(v) && v.length < 70); if (v) ad = v.trim(); }
  if (!ad) return null;
  const adr = str(anahtarBul(o, /adres|address|adress/i)), tel = str(anahtarBul(o, /tel|phone|gsm/i));
  let la = parseFloat(str(anahtarBul(o, /(^|\.)(lat|latitude|enlem)$/i))), lo = parseFloat(str(anahtarBul(o, /(^|\.)(lng|lon|long|longitude|boylam)$/i)));
  if (!(la > 40 && la < 42 && lo > 27 && lo < 31)) {
    const kk = anahtarBul(o, /koordinat|konum|coord|location|geo/i); const v = kk ? (Array.isArray(o[kk]) ? o[kk].join(',') : String(o[kk])) : Object.values(o).filter(v => typeof v === 'string').join(' ');
    const m = v.match(KOOR) || v.match(/(2[89]\.\d{3,})\s*,\s*(4[01]\.\d{3,})/);
    if (m) { const a = +m[1], b = +m[2]; [la, lo] = a > 35 ? [a, b] : [b, a]; } else { la = lo = null; }
    if (!la) { const g = Object.entries(o).find(([k, v]) => Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'number')); if (g) { const [a, b] = g[1]; [la, lo] = a > 35 ? [a, b] : [b, a]; } }
  }
  const sa = str(anahtarBul(o, /saat|hours|nobet|nöbet|duty|calisma|çalışma/i)), mah = str(anahtarBul(o, /mahalle|semt|neighbo/i)), ilce = str(anahtarBul(o, /(^|\.)(ilce|ilçe|district)$/i));
  const ss = sa.match(SAAT);
  return { ad: ad.slice(0, 70), adr: temizAdres(adr).slice(0, 160), mah: mah || mahOf(adr), tel: telNo(tel), la: la || null, lo: lo || null, s: ss ? `${ss[1].replace('.', ':')} – ${ss[2].replace('.', ':')}` : '', _ilce: ilce };
}
export function jsondanListe(x, ilce) {
  let en = null;
  (function gez(v, d) {
    if (en || d > 6 || !v || typeof v !== 'object') return;
    if (Array.isArray(v) && v.length && v.every(e => e && typeof e === 'object' && !Array.isArray(e))) { const m = v.map(nesneEsle).filter(Boolean); if (m.length >= Math.ceil(v.length / 2)) { en = m; return; } }
    for (const w of Array.isArray(v) ? v : Object.values(v)) gez(w, d + 1);
  })(x, 0);
  if (!en) return null;
  const il = sade(ilce);
  return en.filter(e => !e._ilce || sade(e._ilce).includes(il) || il.includes(sade(e._ilce))).map(({ _ilce, ...e }) => e);
}

// ---------- Kaynak 1: nobetcieczane.org (MCP, durumsuz Streamable HTTP) ----------
let mcpOturum = null;
async function mcpIstek(method, params, id = 1) {
  const h = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' };
  if (mcpOturum) h['Mcp-Session-Id'] = mcpOturum;
  const r = await getir('https://nobetcieczane.org/mcp', { method: 'POST', headers: h, body: JSON.stringify(id == null ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id, method, params }) });
  const sid = r.headers.get('mcp-session-id'); if (sid) mcpOturum = sid;
  const t = await r.text(); if (id == null || !t.trim()) return null;
  if (t.trim().startsWith('{')) return JSON.parse(t);
  const datalar = [...t.matchAll(/^data:\s?(.*)$/gm)].map(x => x[1]).filter(x => x.trim().startsWith('{')).map(x => JSON.parse(x));
  return datalar.find(x => x.id === id) || datalar.pop() || null;
}
async function mcpCagir(ilce) {
  const arg = { name: 'nobetci_eczane_listele', arguments: { il: 'istanbul', ilce, limit: 60 } };
  let m = await mcpIstek('tools/call', arg, 2);
  if (!m || (m.error && /initiali|session/i.test(m.error.message || ''))) { // durumlu sunucu: önce tanış
    await mcpIstek('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'taner-terminal', version: '1.0' } }, 1);
    await mcpIstek('notifications/initialized', {}, null).catch(() => {});
    m = await mcpIstek('tools/call', arg, 3);
  }
  if (!m) throw new Error('MCP boş yanıt');
  if (m.error) throw new Error('MCP ' + (m.error.message || m.error.code));
  return m.result || {};
}
async function kaynakMcp(ilce, slug) {
  const res = await mcpCagir(slug);
  let l = res.structuredContent ? jsondanListe(res.structuredContent, ilce) : null;
  if (!l) for (const c of res.content || []) {
    if (c.type !== 'text' || !c.text) continue;
    let j = null; try { j = JSON.parse(c.text); } catch {}
    l = j ? jsondanListe(j, ilce) : metindenListe(c.text.split('\n').map(x => x.trim()).filter(Boolean).map(x => x.replace(/(https?:\/\/\S+)/g, ' ⟦$1⟧ ')), ilce);
    if (l && l.length) break;
  }
  if (res.isError) throw new Error('MCP araç hatası: ' + JSON.stringify(res.content || '').slice(0, 120));
  return l || [];
}
async function kaynakNobetciSayfa(ilce, slug) {
  const h = await (await getir(`https://www.nobetcieczane.org/istanbul/${slug}`)).text();
  return metindenListe(htmldenSatir(h), ilce);
}
async function nobetciTarihi() { // llms.txt "güncel nöbet tarihi"ni yazıyor; bugünden farklıysa veri eski demektir
  try { const t = await (await getir('https://nobetcieczane.org/llms.txt', { ms: 10000 })).text(); const d = [...t.matchAll(/\b(20\d\d-\d\d-\d\d)\b/g)].map(x => x[1]); return d; } catch { return null; }
}

// ---------- Kaynak 2: hukukihaber.net (tarihli ilçe sayfası) ----------
export function sayfaTarihi(satirlar) {
  const t = satirlar.join(' '), re = new RegExp(`(\\d{1,2})\\s+(${AYLAR.join('|')})\\s+(20\\d\\d)`, 'gi'), out = [];
  for (const m of t.matchAll(re)) { const ay = AYLAR.indexOf(m[2].toLocaleLowerCase('tr-TR')) + 1; out.push({ g: `${m[3]}-${String(ay).padStart(2, '0')}-${m[1].padStart(2, '0')}`, nob: /nöbet/i.test(t.slice(m.index, m.index + 80)) }); }
  return out;
}
async function kaynakHukuki(ilce, slug, bugun) {
  const h = await (await getir(`https://www.hukukihaber.net/istanbul-${slug}-nobetci-eczaneler`)).text(), sat = htmldenSatir(h);
  const tr = sayfaTarihi(sat), asil = tr.find(x => x.nob) || null;
  if (asil ? asil.g !== bugun : !tr.some(x => x.g === bugun)) throw new Error(`hukukihaber ${slug}: sayfa tarihi ${asil ? asil.g : 'yok'} (bugün ${bugun})`);
  return metindenListe(sat, ilce);
}

// ---------- Birleştir ----------
export function birlestir(listeler) { // [[kaynakAdı, liste], ...]
  const m = new Map();
  for (const [kay, l] of listeler) for (const e of l || []) {
    const k = anahtar(e.ad); if (!k) continue;
    const o = m.get(k) || { ad: e.ad, adr: '', mah: '', tel: '', la: null, lo: null, s: '', k: [] };
    for (const f of ['adr', 'mah', 'tel', 's']) if (!o[f] && e[f]) o[f] = e[f];
    if (o.la == null && e.la != null) { o.la = +(+e.la).toFixed(5); o.lo = +(+e.lo).toFixed(5); }
    if (e.ad.length > o.ad.length && anahtar(e.ad) === k) o.ad = e.ad;
    if (!o.k.includes(kay)) o.k.push(kay);
    m.set(k, o);
  }
  return [...m.values()].sort((a, b) => b.k.length - a.k.length);
}

// Koordinatı olmayan eczaneleri OpenStreetMap ile bul (sonuç günler boyu saklanır; aynı eczaneler dönüp dolaşır)
async function konumla(e, ilce, geo) {
  const k = anahtar(e.ad) + '|' + sade(ilce);
  if (geo[k]) { [e.la, e.lo] = geo[k]; return false; }
  const cad = (e.adr.match(/([^,]+?\s+(?:Caddesi|Cad\.?|Cd\.?|Sokak|Sokağı|Sok\.?|Sk\.?|Bulvarı|Blv\.?))(?=[\s,]|$)/i) || [])[1] || '', no = (e.adr.match(/No\s*:?\s*(\d+)/i) || [])[1] || '';
  for (const q of [cad && `${cad.trim()} ${no}, ${e.mah ? e.mah + ', ' : ''}${ilce}, İstanbul`, e.mah && `${e.mah}, ${ilce}, İstanbul`].filter(Boolean)) {
    try {
      const j = await (await getir('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=tr&q=' + encodeURIComponent(q), { ms: 10000 })).json();
      await bekle(1100);
      if (j[0]) { e.la = +(+j[0].lat).toFixed(5); e.lo = +(+j[0].lon).toFixed(5); e.yk = e.mah && q.startsWith(e.mah) ? 'mah' : 'cad'; geo[k] = [e.la, e.lo]; return true; }
    } catch (x) { hata.push('konum: ' + x.message); }
  }
  return false;
}

// ---------- Ana akış ----------
async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  const dosya = path.join(DIR, 'eczane.json');
  if (!ILCELER.length) { fs.rmSync(dosya, { force: true }); console.log('eczane: TT_GIZLI gizli ayarı yok, atlandı'); return; }
  let once = {}, ham = ''; try { ham = fs.readFileSync(dosya, 'utf8'); once = ac(ham, G.k) || {}; } catch {}
  if (ham && !ham.startsWith('{"enc"') && once.g) fs.writeFileSync(dosya, sifrele(once, G.k)); // eski şifresiz dosyayı hemen şifrele
  const bugun = trGun(new Date()), saat = trSaat(), g = once.g || {}, geo = once.geo || {};
  const mevcut = g[bugun];
  // Nöbet 19:00'da başlar, sabah 09:00'da biter. Gece yarısından sonra hâlâ dünkü liste geçerli olduğundan
  // bugünün listesi 10:00'dan sonra çekilir; gün içinde 3 saatte bir yenilenir.
  if (!ZORLA) {
    if (saat < 10) { console.log('eczane: 10:00 öncesi, dünkü liste geçerli'); return; }
    if (mevcut && Date.now() - mevcut.t < 3 * 3600e3 && (mevcut.ilce[ILCELER[0][0]] || []).length) { console.log('eczane: güncel'); return; }
  }
  const nt = await nobetciTarihi(), nobetciEski = nt && nt.length && !nt.includes(bugun);
  if (nobetciEski) hata.push(`nobetcieczane.org tarihi ${nt[0]} (bugün ${bugun}), atlandı`);
  const ilce = {}, kaynak = new Set();
  let yeniKonum = 0;
  for (const [n, [ad, slug]] of ILCELER.entries()) {
    const listeler = [];
    if (!nobetciEski) {
      try { const l = await kaynakMcp(ad, slug); if (l.length) listeler.push(['nobetcieczane.org', l]); else throw new Error('MCP boş liste'); }
      catch (e) {
        hata.push(`${ad} MCP: ${e.message}`);
        try { const l = await kaynakNobetciSayfa(ad, slug); if (l.length) listeler.push(['nobetcieczane.org', l]); } catch (e2) { hata.push(`${ad} sayfa: ${e2.message}`); }
      }
    }
    try { const l = await kaynakHukuki(ad, slug, bugun); if (l.length) listeler.push(['hukukihaber.net', l]); } catch (e) { hata.push(`${ad}: ${e.message}`); }
    const l = birlestir(listeler);
    for (const e of l) if (e.la == null && yeniKonum < 8) { if (await konumla(e, ad, geo)) yeniKonum++; }
    for (const e of l) if (e.la != null && !geo[anahtar(e.ad) + '|' + sade(ad)]) geo[anahtar(e.ad) + '|' + sade(ad)] = [e.la, e.lo];
    if (l.length) ilce[ad] = l;
    listeler.forEach(x => kaynak.add(x[0]));
    console.log(`eczane ilçe ${n + 1}: ${l.length} (${listeler.map(x => x[0] + ' ' + x[1].length).join(', ') || 'kaynak yok'})`);
  }
  if (!Object.keys(ilce).length) { // hiçbir şey gelmediyse eski veriyi bozma
    fs.writeFileSync(dosya, sifrele({ ...once, hata, son: Date.now() }, G.k));
    console.log(`eczane: veri alınamadı (${hata.length} hata, ayrıntı şifreli dosyada)`); return;
  }
  g[bugun] = { t: Date.now(), ilce, kaynak: [...kaynak] };
  for (const k of Object.keys(g)) if (k < trGun(new Date(Date.now() - 2 * 864e5))) delete g[k]; // son 3 gün kalsın
  const geoK = Object.keys(geo); if (geoK.length > 400) for (const k of geoK.slice(0, geoK.length - 400)) delete geo[k];
  fs.writeFileSync(dosya, sifrele({ t: Date.now(), g, geo, hata }, G.k));
  if (hata.length) console.log(`eczane: ${hata.length} uyarı (ayrıntı şifreli dosyada)`);
}
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) await main();
