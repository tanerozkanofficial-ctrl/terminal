// Taner Terminal · Market aktüel afişleri + sepet fiyat kıyası (GitHub Actions'ta 3 saatte bir)
// Kullanım: node uyari/market.mjs <klasör> [--zorla]  →  <klasör>/market.json
// Kaynaklar:
//   • Akakçe broşür sayfaları: BİM, A101, ŞOK, Migros, CarrefourSA, Tarım Kredi afiş sayfa görselleri ve tarihleri
//   • bim.com.tr: BİM aktüel ürünleri, isim ve fiyatlarıyla (yazı olarak)
//   • habergazetesi.com.tr: A101 ve ŞOK günlük aktüel ürün-fiyat tabloları
//   • marketfiyati.org.tr (Ticaret Bakanlığı / TÜBİTAK): temel sepet ürünlerinin zincirlere göre fiyatı
// Kişisel bilgi gönderilmez; sepet kıyası TT_GIZLI'deki semt merkezine (yoksa İstanbul merkezine) göre yapılır.
import fs from 'node:fs';
import path from 'node:path';
import { gizli } from './gizli.mjs';

const DIR = process.argv[2] || '/tmp/veri';
const ZORLA = process.argv.includes('--zorla');
const UA = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36', 'Accept-Language': 'tr-TR,tr;q=0.9' };
// [Akakçe sayfası, ad, (yedek sayfa adları)]
export const ZINCIR = [['bim', 'BİM'], ['a101', 'A101'], ['sok', 'ŞOK'], ['migros', 'Migros'], ['carrefoursa', 'CarrefourSA'], ['kooperatifmarket', 'Tarım Kredi'],
  ['macrocenter', 'Macrocenter'], ['happy-center', 'Happy Center', ['bicenmarket', 'happycenter']], ['onurmarket', 'Onur Market'], ['kimmarket', 'Kim Market'], ['namlihipermarketleri', 'Namlı']];
const SURUM = 5; // çıktı biçimi/zincir listesi değişince sunucu 3 saati beklemeden hemen yeniler
const LOGO = {}; // zincir adı → Akakçe mağaza logosu (broşür görsel adresindeki mağaza numarasından)
// Temel sepet: aynı boy ürün zincirler arasında karşılaştırılır (her zincirde eşleşen en ucuz ürün)
// Kıyas sepeti. Sabit boylu ürünlerde (boy) aynı boy karşılaştırılır; boyu değişen ürünlerde (birim) kg / L / adet fiyatına çevrilir.
// kat: temel · sut · et · manav · temizlik · bebek  (uygulamada bu sırayla gruplanır)
const KG1 = /(^|[^\d,.])1\s*kg|1000\s*g/i, G500 = /\b500\s*(g|gr)\b/i;
export const SEPET = [
  { e: '🥛', ad: 'Süt 1 L', kat: 'sut', q: 'süt 1 l', ic: /\bsüt\b/i, boy: /(^|[^\d,.])1\s*(l|lt|litre)\b|1000\s*ml/i, dis: /çikolata|kakao|çilek|muz|vanilya|laktoz|keçi|bebek|devam|kefir|ayran|kahve|protein|badem|yulaf|soya|hindistan|organik|kremalı|\b6\s*x|\b4\s*x|\b2\s*x|light|şekersiz/i },
  { e: '🥚', ad: 'Yumurta 30\'lu', kat: 'temel', q: 'yumurta 30', ic: /yumurta/i, boy: /\b30\b/, dis: /bıldırcın|çikolata|organik|köy|gezen|omega|sürpriz|kinder/i },
  { e: '🌻', ad: 'Ayçiçek yağı 5 L', kat: 'temel', q: 'ayçiçek yağı 5 l', ic: /ayçiçe/i, boy: /(^|[^\d,.])5\s*(l|lt|litre)\b/i, dis: /mısır|zeytin|kanola|fındık/i },
  { e: '🫒', ad: 'Sızma zeytinyağı', kat: 'temel', q: 'sızma zeytinyağı', ic: /zeytinya/i, birim: 'l', min: .5, max: 5, dis: /riviera|pomace|sprey|spray|sabun|zeytin\s*ezmesi/i },
  { e: '🍬', ad: 'Toz şeker 1 kg', kat: 'temel', q: 'toz şeker 1 kg', ic: /toz\s*şeker|kristal\s*şeker/i, boy: KG1, dis: /pudra|esmer|küp|stevia|vanilin/i },
  { e: '🌾', ad: 'Un 5 kg', kat: 'temel', q: 'buğday unu 5 kg', ic: /\bun\b|unu\b/i, boy: /(^|[^\d,.])5\s*kg/i, dis: /mısır|tam\s*buğday|kepek|glutensiz|pirinç|nohut|galeta|kek|pizza|börek/i },
  { e: '🍵', ad: 'Siyah çay 1 kg', kat: 'temel', q: 'siyah çay 1 kg', ic: /çay/i, boy: KG1, dis: /bitki|yeşil|ıhlamur|adaçayı|demlik poşet|bardak poşet|soğuk|ice|meyve|limon|elma|kış/i },
  { e: '☕', ad: 'Türk kahvesi', kat: 'temel', q: 'türk kahvesi', ic: /türk\s*kahve/i, birim: 'kg', min: .05, max: 1, dis: /kapsül|hazır|3\s*ü?\s*1|makine|fincan|sütlü|damla|menengiç|dibek/i },
  { e: '🍚', ad: 'Baldo pirinç 1 kg', kat: 'temel', q: 'baldo pirinç 1 kg', ic: /pirinç/i, boy: KG1, dis: /basmati|jasmine|yasemin|siyah|kırık|esmer|unu/i },
  { e: '🍝', ad: 'Makarna 500 g', kat: 'temel', q: 'spagetti makarna 500 g', ic: /makarna|spagetti/i, boy: G500, dis: /tam\s*buğday|glutensiz|bakliyat|mercimek|nohut|sebzeli|yumurtalı|kepekli|organik|lazanya/i },
  { e: '🫘', ad: 'Kırmızı mercimek 1 kg', kat: 'temel', q: 'kırmızı mercimek 1 kg', ic: /kırmızı\s*mercimek/i, boy: KG1, dis: /çorba|cips|makarna|unu|organik/i },
  { e: '🫘', ad: 'Nohut 1 kg', kat: 'temel', q: 'nohut 1 kg', ic: /nohut/i, boy: KG1, dis: /konserve|haşlanmış|leblebi|unu|cips|humus|organik/i },
  { e: '🌾', ad: 'Pilavlık bulgur 1 kg', kat: 'temel', q: 'pilavlık bulgur 1 kg', ic: /bulgur/i, boy: KG1, dis: /köftelik|organik|esmer|siyez/i },
  { e: '🥫', ad: 'Domates salçası', kat: 'temel', q: 'domates salçası', ic: /domates\s*salça/i, birim: 'kg', min: .3, max: 5, dis: /biber|acı|karışık|sos|ketçap/i },
  { e: '🧂', ad: 'Sofra tuzu', kat: 'temel', q: 'sofra tuzu', ic: /tuz/i, birim: 'kg', min: .5, max: 3, dis: /kaya|himalaya|deniz|bulaşık|makine|çamaşır|iyotsuz|baharat|tuzlu|tuzsuz|limon/i },
  { e: '🧀', ad: 'Beyaz peynir', kat: 'sut', q: 'beyaz peynir', ic: /beyaz\s*peynir|tam\s*yağlı\s*peynir/i, birim: 'kg', min: .2, max: 3, dis: /keçi|koyun|light|labne|lor|tulum|kaşar|çeçil|dil\b|süzme|krem|üçgen|dilimli/i },
  { e: '🧀', ad: 'Kaşar peyniri', kat: 'sut', q: 'kaşar peyniri', ic: /kaşar/i, birim: 'kg', min: .2, max: 3, dis: /eski|dilimli|rende|tost|light|keçi|koyun|füme|burger/i },
  { e: '🥣', ad: 'Yoğurt', kat: 'sut', q: 'yoğurt', ic: /yoğurt/i, birim: 'kg', min: .5, max: 4, dis: /içecek|meyveli|çilek|süzme|kefir|ayran|probiyotik|protein|bebek|light|laktoz|keçi|koyun|manda/i },
  { e: '🧈', ad: 'Tereyağı', kat: 'sut', q: 'tereyağı', ic: /tereya/i, birim: 'kg', min: .1, max: 2, dis: /margarin|sürülebilir|ghee|sade\s*yağ|bitkisel/i },
  { e: '🫒', ad: 'Siyah zeytin', kat: 'sut', q: 'siyah zeytin', ic: /siyah\s*zeytin/i, birim: 'kg', min: .2, max: 3, dis: /ezme|dilim|çekirdeksiz|kokteyl/i },
  { e: '🍗', ad: 'Tavuk göğüs', kat: 'et', q: 'tavuk göğüs', ic: /tavuk\s*göğ|piliç\s*göğ|bonfile/i, birim: 'kg', min: .2, max: 3, dis: /pane|nugget|schnitzel|marine|füme|haşlanmış|döner|kanat|but|baget|şiş|dana|hindi/i },
  { e: '🥩', ad: 'Dana kıyma', kat: 'et', q: 'dana kıyma', ic: /dana\s*kıyma|kıyma/i, birim: 'kg', min: .2, max: 3, dis: /kuzu|tavuk|hindi|vegan|bitkisel|köfte|soya|kasap\s*sucuk/i },
  { e: '🍅', ad: 'Domates', kat: 'manav', q: 'domates kg', ic: /domates/i, birim: 'kg', min: .4, max: 3, dis: /salça|kurusu|kuru|çeri|cherry|konserve|rende|sos|püre|ketçap|suyu|doğranmış|soyulmuş|tohum/i },
  { e: '🥔', ad: 'Patates', kat: 'manav', q: 'patates kg', ic: /patates/i, birim: 'kg', min: .4, max: 5, dis: /cips|kızartma|dondurulmuş|pane|püre|baharat|tatlı|parmak/i },
  { e: '🧅', ad: 'Kuru soğan', kat: 'manav', q: 'kuru soğan kg', ic: /soğan/i, birim: 'kg', min: .4, max: 5, dis: /taze|yeşil|halka|cips|toz|granül|arpacık|mor/i },
  { e: '🍌', ad: 'Muz', kat: 'manav', q: 'muz kg', ic: /\bmuz\b/i, birim: 'kg', min: .3, max: 3, dis: /cips|kurusu|aromalı|süt|püre|bebek|yoğurt|çikolata/i },
  { e: '🍎', ad: 'Elma', kat: 'manav', q: 'elma kg', ic: /elma/i, birim: 'kg', min: .4, max: 3, dis: /suyu|cips|kurusu|sirke|aromalı|püre|bebek|çay/i },
  { e: '🧺', ad: 'Toz çamaşır deterjanı', kat: 'temizlik', q: 'toz çamaşır deterjanı', ic: /toz.*deterjan|matik|çamaşır\s*deterjan/i, birim: 'kg', min: 1, max: 12, dis: /sıvı|jel|kapsül|tablet|bulaşık|yumuşatıcı|leke|elde|el\s*yıkama/i },
  { e: '🫧', ad: 'Sıvı çamaşır deterjanı', kat: 'temizlik', q: 'sıvı çamaşır deterjanı', ic: /sıvı.*deterjan|sıvı\s*çamaşır/i, birim: 'l', min: .8, max: 6, dis: /bulaşık|yumuşatıcı|kapsül|elde|leke|halı/i },
  { e: '🍽️', ad: 'Bulaşık makinesi tableti', kat: 'temizlik', q: 'bulaşık makinesi tableti', ic: /bulaşık\s*makine.*tablet|tablet.*bulaşık/i, birim: 'adet', min: 15, max: 200, dis: /temizleyici|parlatıcı|tuz|koku|deterjan\s*jel/i },
  { e: '🧴', ad: 'Elde bulaşık deterjanı', kat: 'temizlik', q: 'elde bulaşık deterjanı', ic: /bulaşık\s*deterjan|sıvı\s*bulaşık|elde\s*bulaşık/i, birim: 'l', min: .4, max: 5, dis: /makine|tablet|toz|kapsül|parlatıcı/i },
  { e: '🧻', ad: 'Tuvalet kağıdı', kat: 'temizlik', q: 'tuvalet kağıdı', ic: /tuvalet\s*kağıd/i, birim: 'adet', min: 8, max: 64, dis: /ıslak|havlu|peçete/i },
  { e: '🧻', ad: 'Kağıt havlu', kat: 'temizlik', q: 'kağıt havlu', ic: /kağıt\s*havlu|havlu\s*kağıt/i, birim: 'adet', min: 2, max: 24, dis: /ıslak|tuvalet|peçete|mendil/i },
  { e: '🧪', ad: 'Çamaşır suyu', kat: 'temizlik', q: 'çamaşır suyu', ic: /çamaşır\s*suyu/i, birim: 'l', min: .7, max: 6, dis: /jel|mendil|sprey/i },
  { e: '👶', ad: 'Bebek bezi (4 numara)', kat: 'bebek', q: 'bebek bezi 4 numara', ic: /bebek\s*bezi|külot\s*bez/i, birim: 'adet', min: 10, max: 150, dis: /ıslak|mendil|alıştırma|yetişkin|krem|pişik/i, ek: /\b4\s*(numara|no\b|beden)|maxi(?!\s*plus)|\bmaxi\b/i },
  { e: '🧴', ad: 'Islak mendil', kat: 'bebek', q: 'islak mendil', ic: /ıslak\s*mendil|ıslak\s*havlu/i, birim: 'adet', min: 20, max: 1000, dis: /makyaj|temizlik\s*havlusu|antibakteriyel\s*yüzey|tuvalet/i },
];
// Ürün adından miktar: "6x1 L", "4 x 250 g", "750 ml", "1,5 kg", "32'li", "Kg" → { kg | l | adet }
export function miktar(t, birim) {
  const s = ' ' + String(t || '').toLocaleLowerCase('tr-TR').replace(/,/g, '.') + ' ';
  if (birim === 'adet') {
    const c = s.match(/(\d{1,4})\s*(?:'|’)?\s*(?:li|lı|lu|lü|adet|rulo|yaprak|tablet|kapsül|yıkama|ad\.?)(?=[\s.,)]|$)/); return c ? +c[1] : null;
  }
  const m = s.match(/(\d{1,3})\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(kg|gr|g|lt|l|litre|ml|cl)\b/) || null;
  const t1 = m ? [null, m[2], m[3]] : s.match(/(\d+(?:\.\d+)?)\s*(kg|gr|g|lt|l|litre|ml|cl)\b/);
  let v = null;
  if (t1) { const n = +t1[1], u = t1[2]; v = u === 'kg' || u === 'lt' || u === 'l' || u === 'litre' ? n : u === 'cl' ? n / 100 : n / 1000; if (m) v *= +m[1]; }
  else if (/\bkg\b/.test(s) && birim === 'kg') v = 1; // manav: "Domates Kg"
  if (v == null) return null;
  if ((birim === 'kg' && /\b(ml|lt|l|litre|cl)\b/.test(t1 ? t1[2] : '')) || (birim === 'l' && /\b(g|gr|kg)\b/.test(t1 ? t1[2] : ''))) return null;
  return v;
}
// Karşılaştırma değeri: sabit boyda fiyat, birimli üründe birim fiyat
export function kiyasDeger(k, ad, fiyat) {
  if (!k.ic.test(ad) || k.dis.test(ad) || (k.ek && !k.ek.test(ad))) return null;
  if (k.boy) return k.boy.test(ad) ? fiyat : null;
  const q = miktar(ad, k.birim); if (!q || q < k.min || q > k.max) return null;
  return fiyat / q;
}
// Aktüel ürünleri kategoriye ayır (uygulamada temel gıda başta olacak şekilde sıralanır)
const SINIF = [
  ['temizlik', /deterjan|yumuşatıcı|çamaşır suyu|bulaşık (sıvı|deterjan|makine)|temizle|sünger|çöp (torba|poşet)|tuvalet kağıd|kağıt havlu|peçete|ıslak mendil|oda kokusu|kireç|leke çıkar|cam sil|yüzey|matik|bulaşık.*tablet|tablet.*bulaşık|klor/i],
  ['bebek', /bebek|külot bez|mama\b|biberon|emzik|pişik/i],
  ['bakim', /şampuan|diş (macun|fırça)|sabun|duş jeli|deodorant|el kremi|yüz kremi|vücut|tıraş|jilet|\bped\b|hijyenik|parfüm|kolonya|losyon|saç (kremi|boya|spreyi|jölesi)|ağız|makyaj|cilt bakım/i],
  ['elektronik', /\btv\b|televizyon|süpürge|buzdolabı|çamaşır makinesi|bulaşık makinesi|kurutma makine|ütü|kettle|su ısıtıcı|blender|mikser|airfryer|fritöz|tost makinesi|kahve makinesi|telefon|kulaklık|hoparlör|\btablet\b|laptop|bilgisayar|ısıtıcı|radyatör|klima|vantilatör|mini fırın|ocak|robot|şarj|powerbank|kamera|akıllı saat|playstation|konsol|monitör|matkap|elektrikli|motosiklet|moped|scooter|bisiklet/i],
  ['ev', /tencere|tava\b|tavası|barda[kğ]|taba[kğ]|kupa|çatal|kaşı[kğ]|bıça[kğ]|saklama kab|termos|çaydanlık|demlik|kevgir|rende|nevresim|battaniye|yastı[kğ]|yorgan|havlu|halı|paspas|perde|çarşaf|pike|sepet|kutu|askı|mutfak|banyo|dekor|mum\b|vazo|çerçeve|sandalye|masa|dolap|raf|koltuk|lamba|ağaç|süs/i],
  ['icecek', /\bsu\b(?!\s*(bardağ|ısıtıcı|sebili|şişe|matara|geçirmez))|maden suyu|soda\b|gazoz|(^|[^a-zçğıöşü])(kola|cola)(?![a-zçğıöşü])|meyve suyu|nektar|ice tea|soğuk çay|enerji içeceği|limonata|şalgam|ayran|kefir|boza|içecek/i],
  ['atistirmalik', /çikolata|gofret|bisküvi|kraker|cips|\bkek\b|kurabiye|şekerleme|sakız|lokum|helva|dondurma|magnum|cornetto|algida|carte d.or|\bbar\b|jelibon|marshmallow|lolipop|kuruyemiş|fındık|fıstık|badem|çerez|popcorn|patlamış|puding|kremalı|tatlı|nutella|krem çikolata/i],
  ['et', /\bet\b|dana|kuzu|kıyma|tavuk|piliç|hindi|\bbut\b|kanat|göğüs|bonfile|sucuk|salam|sosis|jambon|pastırma|kavurma|balık|somon|levrek|çipura|hamsi|ton balığı|köfte|döner|nugget|şinitzel/i],
  ['sut', /\bsüt\b|sütü|peynir|kaşar|labne|\blor\b|yoğurt|tereyağ|margarin|kaymak|zeytin(?!yağ)|\bbal\b|reçel|tahin|pekmez|kahvaltı|yumurta|quark|krem şanti/i],
  ['manav', /domates|patates|soğan|biber|salatalık|elma|armut|portakal|mandalina|limon|\bmuz\b|üzüm|\bnar\b|kivi|ıspanak|marul|havuç|kabak|patlıcan|sarımsak|meyve|sebze|maydanoz/i],
  ['temel', /yağ|ayçiçek|zeytinyağ|\bun\b|unu\b|şeker|(^|[^a-zçğıöşü])çay(?![a-zçğıöşü])|çaykur|kahve|pirinç|bulgur|makarna|erişte|mercimek|nohut|fasulye|barbunya|salça|\bsos|ketçap|mayonez|\btuz\b|baharat|konserve|ekmek|lavaş|tortilla|galeta|irmik|nişasta|maya\b|kabartma|çorba|bakliyat|yulaf|müsli|granola|gevrek|vanilin/i],
];
export const sinif = ad => { for (const [k, re] of SINIF) if (re.test(ad)) return k; return 'diger'; };
const hata = [];
const KONUM = ((g) => g && Array.isArray(g.konum) && g.konum.length === 2 ? g.konum : [41.015, 28.979])(gizli());
const trGun = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
const trSaat = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const AYASC = ['ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik'];
const sade = s => String(s || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
const ent = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (x, n) => String.fromCharCode(n)).replace(/&#x([0-9a-f]+);/gi, (x, n) => String.fromCharCode(parseInt(n, 16)));
const metin = h => ent(h.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const baslik = s => s === s.toLocaleUpperCase('tr-TR') ? s.toLocaleLowerCase('tr-TR').replace(/(^|[\s(.'/-])(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr-TR')) : s;
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const gunFark = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

async function getir(url, opt = {}) {
  let r;
  try { r = await fetch(url, { ...opt, headers: { ...UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.ms || 15000) }); }
  catch (e) { const c = e.cause || {}; throw new Error(`${e.message} [${c.code || c.name || ''}] ${url.slice(0, 70)}`); }
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.slice(0, 70));
  return r;
}

// ---------- Akakçe broşürleri ----------
export function brosurLinkleri(h, slug, bugun) {
  const re = new RegExp(`/brosurler/(${slug})-(\\d{1,2})-([a-z]+)(?:-\\d{1,2}-[a-z]+)?-(20\\d\\d)-([a-z0-9-]*?)-?(\\d{4,7})(?=["'?#/\\s])`, 'g'), out = new Map();
  for (const m of h.matchAll(re)) {
    const ay = AYASC.indexOf(m[3]) + 1; if (!ay) continue;
    const bas = iso(+m[4], ay, +m[2]), id = m[6];
    if (!out.has(id)) out.set(id, { id, url: 'https://www.akakce.com' + m[0], bas, slugBaslik: m[5].replace(/^aktuel-katalogu-?/, '') });
  }
  // 40 gün içinde başlamış ya da 6 gün içinde başlayacak olanlar (aylık broşürler de olsun); bitmiş olanlar sayfa okununca elenir
  return [...out.values()].filter(b => { const f = gunFark(b.bas, bugun); return f >= -40 && f <= 6; }).sort((a, b) => b.bas.localeCompare(a.bas));
}
export function brosurSayfasi(h, id, bas) {
  const re = new RegExp(`https?://cdn\\.akakce\\.com/_bro/([a-z])/(\\d+)/${id}/${id}_(\\d+)\\.(jpg|jpeg|webp|png)`, 'gi'), m0 = new Map();
  for (const m of h.matchAll(re)) { const n = +m[3]; const u = m[0].replace(/^http:/, 'https:'); if (!m0.has(n) || m[1] === 'l') m0.set(n, u); }
  const sayfalar = [...m0.entries()].sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const t = metin(h);
  const sm = [...t.matchAll(/\b1\s*\/\s*(\d{1,2})\b/g)].map(x => +x[1]).filter(x => x > 1 && x <= 60), toplam = sm.length ? Math.max(...sm) : sayfalar.length;
  // Geçerlilik: "3 Aralık - 9 Aralık" ya da "3 - 9 Aralık"
  let bit = null, bas2 = bas;
  const AY = AYLAR.join('|'), d = t.match(new RegExp(`(\\d{1,2})\\s*(${AY})?\\s*[-–]\\s*(\\d{1,2})\\s+(${AY})`, 'i'));
  if (d) {
    const y = +bas.slice(0, 4), a2 = AYLAR.indexOf(d[4].toLocaleLowerCase('tr-TR')) + 1, a1 = d[2] ? AYLAR.indexOf(d[2].toLocaleLowerCase('tr-TR')) + 1 : a2;
    bas2 = iso(y, a1, +d[1]); bit = iso(a2 < a1 ? y + 1 : y, a2, +d[3]);
    if (Math.abs(gunFark(bas2, bas)) > 20) { bas2 = bas; bit = null; } // yanlış eşleşme
  }
  let bas3 = (h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]; bas3 = bas3 ? metin(bas3) : (h.match(/property=["']og:title["'][^>]*content=["']([^"']+)/i) || [])[1] || '';
  return { sayfalar, toplam, bas: bas2, bit, baslik: ent(bas3) };
}
const ZADLAR = { bim: 'BİM|Bim|BIM', a101: 'A101', sok: 'ŞOK|Şok|SOK|Sok', migros: 'Migros|MİGROS', carrefoursa: 'CarrefourSA|Carrefour', kooperatifmarket: 'Tarım Kredi(?: Kooperatif)?(?: Market(?:leri)?)?|Kooperatif Market',
  macrocenter: 'Macrocenter|MACROCENTER', onurmarket: 'Onur Market(?:leri)?|Onur', kimmarket: 'Kim Market|KİM Market|Kim', namlihipermarketleri: 'Namlı Hipermarketleri|Namlı Market|Namlı', 'happy-center': 'Happy Center|HAPPY CENTER|Happy', bicenmarket: 'Happy Center|Biçen Market|Happy', happycenter: 'Happy Center|Happy' };
const temizBaslik = (t, z, slugB) => {
  let s = String(t || '').replace(new RegExp(`(^|\\s)(${ZADLAR[z] || z})(?=\\s|$|[-–'’])('?[a-zçğıöşü]*)?`, 'g'), ' ').replace(/\b\d{1,2}\s+(ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)(\s+20\d\d)?/gi, '')
    .replace(/aktüel\s*(ürünler\s*)?katalo[gğ]u|broşürü|kataloğu|indirim(leri)?|afişi?|akakçe/gi, '').replace(/[|·–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 40) s = slugB ? slugB.split('-').map(w => w[0].toLocaleUpperCase('tr-TR') + w.slice(1)).join(' ') : '';
  return s || 'Aktüel';
};
async function sayfaVarMi(u) { try { const r = await fetch(u, { method: 'HEAD', headers: UA, signal: AbortSignal.timeout(8000) }); return r.ok; } catch { return false; } }
// Akakçe yalnız "l" boyutunu gösteriyor; daha büyük bir boy varsa (sunucuda deneyerek) onu kullan
let BOYC = null; // bulunan büyük boy harfi (bir kez denenir)
async function boyut(u) { try { const r = await fetch(u, { method: 'HEAD', headers: UA, signal: AbortSignal.timeout(8000) }); return r.ok && /image/.test(r.headers.get('content-type') || '') ? +(r.headers.get('content-length') || 0) : 0; } catch { return 0; } }
async function buyukBoy(sayfalar) {
  if (BOYC === '') return sayfalar;
  const ilk = sayfalar[0]; if (!/\/_bro\/l\//.test(ilk)) return sayfalar;
  if (BOYC === null) {
    const l = await boyut(ilk); BOYC = '';
    for (const c of ['o', 'x', 'xl', 'b', 'h', 'z', 'f', 'org']) { const b = await boyut(ilk.replace('/_bro/l/', `/_bro/${c}/`)); if (l && b > l * 1.25) { BOYC = c; break; } }
    console.log('akakçe büyük boy: ' + (BOYC || 'yok'));
  }
  return BOYC ? sayfalar.map(u => u.replace('/_bro/l/', `/_bro/${BOYC}/`)) : sayfalar;
}
// BİM afişleri kendi sitesinden (tam boy, net): her blok "04 Aralık Cuma" etiketi + İndir bağlantısı + küçük resimler
export function bimAfisleri(h, bugun) {
  const AY = AYLAR.join('|'), out = [], y0 = +bugun.slice(0, 4), m0 = +bugun.slice(5, 7);
  const yil = ay => ay < m0 - 6 ? y0 + 1 : ay > m0 + 6 ? y0 - 1 : y0, ayNo = a => AYLAR.indexOf(a.toLocaleLowerCase('tr-TR')) + 1;
  const re = /(?:https?:)?\/\/cdn\d*\.bim\.com\.tr\/uploads\/afisler\/(k_)?([0-9a-f-]{20,40})\.(jpg|jpeg|png|webp)/gi;
  let blok = null, sonI = 0; const gor = new Set();
  for (const m of h.matchAll(re)) {
    const id = m[2], ext = m[3], tam = `https://cdn1.bim.com.tr/uploads/afisler/${id}.${ext}`;
    if (!m[1] && !gor.has(id)) { // yeni blok: İndir bağlantısı
      const once = metin(h.slice(sonI, m.index)), t = [...once.matchAll(new RegExp(`(\\d{1,2})\\s+(${AY})(?:\\s*[-–]\\s*(\\d{1,2})\\s+(${AY}))?`, 'gi'))].pop();
      blok = { id, t: t ? t[0] : '', s: [tam] }; out.push(blok); gor.add(id);
      if (t) { const a1 = ayNo(t[2]); blok.bas = iso(yil(a1), a1, +t[1]); if (t[3]) { const a2 = ayNo(t[4]); blok.bit = iso(yil(a2), a2, +t[3]); } }
      sonI = m.index + m[0].length; continue;
    }
    sonI = m.index + m[0].length;
    if (blok && m[1] && !blok.s.includes(tam) && !gor.has(id)) blok.s.push(tam);
  }
  return out.filter(b => b.bas && (b.bit ? b.bit >= bugun && mkFark(b.bas, bugun) <= 6 : mkFark(b.bas, bugun) >= -6 && mkFark(b.bas, bugun) <= 6))
    .map(b => ({ z: 'bim', ad: 'BİM', id: 'bim-' + b.id.slice(0, 8), baslik: b.bit ? 'İndirim afişi' : 'Aktüel afişi', bas: b.bas, bit: b.bit || null, s: b.s, url: 'https://www.bim.com.tr/Categories/680/afisler.aspx' }));
}
const mkFark = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
async function bimAfis(bugun) {
  try { const l = bimAfisleri(await (await getir('https://www.bim.com.tr/Categories/680/afisler.aspx?top=1')).text(), bugun); console.log('bim afiş: ' + l.length); return l; }
  catch (e) { hata.push('BİM afiş: ' + e.message); return []; }
}
// Akakçe çok sık istek gelince 429 ("çok fazla istek") veriyor: istekleri araya süre koyarak sırayla at,
// 429 gelirse bir kez bekleyip yeniden dene, yine olmazsa bu turda Akakçe'yi bırak ve eldeki broşürleri koru.
let akSon = 0, akDur = false;
const ATLA = new Set(); // süresi bittiği görülmüş broşürler: bir daha indirilmez
const uyu = ms => new Promise(r => setTimeout(r, ms));
async function akakce(url) {
  if (akDur) throw new Error('Akakçe bu tur dinlendiriliyor');
  for (let den = 0; den < 2; den++) {
    const bekle = akSon + 1300 - Date.now(); if (bekle > 0) await uyu(bekle);
    akSon = Date.now();
    try { return await (await getir(url)).text(); }
    catch (e) {
      if (!/HTTP 429/.test(e.message)) throw e;
      if (den === 0) { console.log('akakçe 429: bekleniyor'); await uyu(10000); continue; }
      akDur = true; throw e;
    }
  }
}
const gecerli = (b, bugun) => b.bit ? b.bit >= bugun : gunFark(b.bas, bugun) >= -10;
async function brosurler(bugun, onceki = []) {
  const out = [], bas0 = Date.now(), eskiId = new Map(onceki.filter(b => b && b.id && b.ad).map(b => [b.ad + '|' + b.id, b]));
  // Her turda başka bir zincirden başla: hata olursa hep aynı marketler eksik kalmasın
  const n = ZINCIR.length, k0 = Math.floor(Date.now() / 3 / 3600e3) % n, sira = ZINCIR.slice(k0).concat(ZINCIR.slice(0, k0));
  for (const [slug, ad, yedek] of sira) {
    const eldeki = onceki.filter(b => b.ad === ad && gecerli(b, bugun));
    if (akDur || Date.now() - bas0 > 85e3) { out.push(...eldeki); if (eldeki.length) console.log(`akakçe ${ad}: eldeki ${eldeki.length} broşür korundu`); continue; }
    try {
      let l = [], kullanilan = slug;
      for (const sl of [slug, ...(yedek || [])]) {
        let h; try { h = await akakce(`https://www.akakce.com/brosurler/${sl}`); } catch (e) { if (/HTTP 404/.test(e.message)) continue; throw e; }
        l = brosurLinkleri(h, [slug, ...(yedek || [])].join('|'), bugun); kullanilan = sl;
        if (l.length) break;
      }
      l = l.slice(0, 4);
      let yeniSay = 0;
      for (const b of l) {
        const es = eskiId.get(ad + '|' + b.id);
        if (es) { if (gecerli(es, bugun)) out.push({ ...es, z: kullanilan, ad }); continue; } // daha önce okunmuş: yeniden indirme
        if (ATLA.has(ad + '|' + b.id)) continue;
        if (akDur || Date.now() - bas0 > 85e3) break;
        try {
          const bh = await akakce(b.url), s = brosurSayfasi(bh, b.id, b.bas);
          let sayfalar = s.sayfalar;
          // Tembel yüklenen sayfalar: numaralar ardışıksa eksikleri tahmin edip var mı diye bak
          if (sayfalar.length && s.toplam > sayfalar.length && s.toplam <= 40) {
            const ilk = sayfalar[0], n0 = +ilk.match(/_(\d+)\.\w+$/)[1], tahmin = [];
            for (let i = 0; i < s.toplam; i++) tahmin.push(ilk.replace(/_(\d+)(\.\w+)$/, `_${n0 + i}$2`));
            const yeni = tahmin.filter(u => !sayfalar.includes(u)), var_ = await Promise.all(yeni.map(sayfaVarMi));
            sayfalar = [...new Set([...sayfalar, ...yeni.filter((u, i) => var_[i])])].sort((a, c) => +a.match(/_(\d+)\.\w+$/)[1] - +c.match(/_(\d+)\.\w+$/)[1]);
          }
          if (!sayfalar.length) { hata.push(`${ad} ${b.id}: sayfa görseli bulunamadı`); continue; }
          if (s.bit ? s.bit < bugun : gunFark(s.bas, bugun) < -10) { ATLA.add(ad + '|' + b.id); continue; } // süresi bitmiş (bitişi yazmıyorsa 10 günden eskiyi at)
          sayfalar = await buyukBoy(sayfalar);
          out.push({ z: kullanilan, ad, id: b.id, baslik: temizBaslik(s.baslik, kullanilan, b.slugBaslik), bas: s.bas, bit: s.bit, s: sayfalar, url: b.url }); yeniSay++;
        } catch (e) { hata.push(`${ad} broşür: ${e.message}`); }
      }
      // Bu turda okunamayan ama hâlâ geçerli eski broşürleri de koru
      for (const e of eldeki) if (!out.some(o => String(o.id) === String(e.id))) out.push(e);
      console.log(`akakçe ${ad}: ${l.length} broşür (${yeniSay} yeni)`);
    } catch (e) { hata.push(`${ad}: ${e.message.replace(/https?:\/\/\S+/, '').trim()}`); out.push(...eldeki); }
  }
  const zi = a => ZINCIR.findIndex(z => z[1] === a);
  out.sort((a, b) => zi(a.ad) - zi(b.ad) || String(b.bas).localeCompare(String(a.bas)));
  for (const b of out) { const mg = (b.s && b.s[0] || '').match(/\/_bro\/[a-z]+\/(\d+)\//); if (mg && !LOGO[b.ad]) LOGO[b.ad] = `https://cdn.akakce.com/im/m4/${mg[1]}.png`; }
  return out;
}

// ---------- BİM aktüel ürünleri (yazılı fiyat listesi) ----------
export function bimTarihleri(h, bugun) {
  const out = [], gor = new Set(), y0 = +bugun.slice(0, 4), m0 = +bugun.slice(5, 7);
  for (const m of h.matchAll(/Bim_AktuelTarihKey=(\d+)[^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
    const k = m[1], t = metin(m[2]); if (gor.has(k)) continue; gor.add(k);
    const d = t.match(new RegExp(`^(\\d{1,2})\\s+(${AYLAR.join('|')})\\s*([A-Za-zÇĞİÖŞÜçğıöşü]*)$`, 'i'));
    if (!d) continue; // aralıklı (haftalık/aylık) listeleri atla
    const ay = AYLAR.indexOf(d[2].toLocaleLowerCase('tr-TR')) + 1, y = ay < m0 - 6 ? y0 + 1 : ay > m0 + 6 ? y0 - 1 : y0, g = iso(y, ay, +d[1]);
    const f = gunFark(g, bugun); if (f >= -7 && f <= 7) out.push({ k, g, t });
  }
  return out.sort((a, b) => a.g.localeCompare(b.g));
}
const BOY = /\d\s*(g|gr|kg|ml|l|lt|cl|cm|mm|adet|'?li|'?lı|'?lu|'?lü|x\s*\d|parça|kişilik|watt|w\b|inç|numara|yaprak|m\b)/i;
export function bimUrunleri(h) {
  const urls = [...h.matchAll(/href=["']([^"']*\/aktuel-urunler\/[^"']+\/aktuel\.aspx)["']/gi)].map(m => ({ u: m[1], i: m.index }));
  const sira = []; for (const x of urls) if (!sira.length || sira[sira.length - 1].u !== x.u) { if (!sira.some(s => s.u === x.u)) sira.push(x); }
  const out = [];
  sira.forEach((x, n) => {
    const son = n + 1 < sira.length ? Math.max(x.i + 1, h.lastIndexOf('<', sira[n + 1].i)) : Math.min(h.length, x.i + 8000);
    let blok = h.slice(Math.max(0, x.i - 400), son);
    const ilk = blok.indexOf(x.u); blok = blok.slice(Math.max(0, blok.lastIndexOf('<', ilk)));
    const sat = blok.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(br|p|div|li|h[1-6]|span|a|ul|strong|b)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ');
    const satirlar = ent(sat).split('\n').map(s => s.replace(/\s+/g, ' ').replace(/^[•·\-\s]+/, '').trim()).filter(Boolean);
    const tam = satirlar.join(' ');
    const fm = tam.match(/(\d{1,3}(?:\.\d{3})*|\d+)\s*,\s*(\d{2})\s*(?:₺|TL)/) || tam.match(/(\d{1,3}(?:\.\d{3})*|\d+)\s*(?:₺|TL)/);
    if (!fm) return;
    const fiyat = parseFloat(fm[1].replace(/\./g, '') + '.' + (fm[2] || '00'));
    const kalan = satirlar.filter(s => !/^(paylaş|detay|incele|daha fazla|sepete|₺|tl)$/i.test(s) && !/^\d{1,3}(\.\d{3})*\s*,?\s*\d{0,2}\s*(₺|TL)?$/.test(s) && !/^\d{1,2}$/.test(s) && !/(₺|TL)\s*$/.test(s));
    const boy = kalan.filter(s => BOY.test(s) && s.length < 40), yazi = kalan.filter(s => !boy.includes(s) && s.length > 1 && s.length < 90);
    if (!yazi.length) return;
    const marka = yazi.length > 1 ? baslik(yazi[0]) : '', ad = baslik(yazi.length > 1 ? yazi.slice(1, 3).join(' ') : yazi[0]);
    const img = (blok.match(/https?:\/\/cdn\d*\.bim\.com\.tr\/uploads\/aktuel-urunler\/[^"'\s)]+\.(?:jpg|jpeg|png|webp)/i) || [])[0] || '';
    out.push({ m: marka.slice(0, 30), a: ad.slice(0, 70), b: boy.slice(0, 2).join(' · ').slice(0, 40), f: fiyat, i: img });
  });
  // aynı ürün iki kez çıktıysa tekille
  const g = new Set(); return out.filter(u => { const k = u.m + u.a + u.f; if (g.has(k)) return false; g.add(k); return true; });
}
async function bim(bugun) {
  const ana = 'https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx';
  const h = await (await getir(ana)).text(), tar = bimTarihleri(h, bugun), out = [];
  for (const t of tar.slice(-5)) {
    try {
      const sh = await (await getir(`${ana}?Bim_AktuelTarihKey=${t.k}`)).text(), u = bimUrunleri(sh);
      if (u.length) out.push({ g: t.g, t: t.t, u }); else hata.push(`BİM ${t.t}: ürün ayrıştırılamadı`);
    } catch (e) { hata.push(`BİM ${t.t}: ${e.message}`); }
  }
  console.log(`bim: ${out.map(x => x.t + ' ' + x.u.length).join(', ') || 'yok'}`);
  return out;
}

// ---------- Haber Gazetesi: A101, ŞOK (BİM için yedek) günlük aktüel fiyat tabloları ----------
// A101 ve ŞOK kendi sitelerini yurt dışı sunuculara kapatıyor; bu site her gün ürün-fiyat tablolarıyla yayımlıyor.
const HG = 'https://www.habergazetesi.com.tr';
const ZTAN = t => /\bA101\b/i.test(t) ? 'A101' : /(^|[^\wçğıöşü])(ŞOK|Şok)(?=[^\wçğıöşü]|$)/.test(t) ? 'ŞOK' : /(^|[^\wçğıöşü])(BİM|Bim)(?=[^\wçğıöşü]|$)/.test(t) ? 'BİM' : /migros/i.test(t) ? 'Migros' : /carrefour/i.test(t) ? 'CarrefourSA' : /tarım kredi/i.test(t) ? 'Tarım Kredi' : null;
export function hgRss(x, bugun) {
  const out = [], y0 = +bugun.slice(0, 4), m0 = +bugun.slice(5, 7);
  for (const m of x.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const al = t => ent(((m[0].match(new RegExp(`<${t}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\/${t}>`, 'i')) || [])[1] || '').trim());
    const title = al('title'), link = al('link'), z = ZTAN(title), d = title.match(new RegExp(`(\\d{1,2})\\s+(${AYLAR.join('|')})`, 'i'));
    if (!z || !d || !/^https?:\/\//.test(link) || !/aktüel|katalo|afiş|indirim|broşür|fiyat listesi/i.test(title)) continue;
    const ay = AYLAR.indexOf(d[2].toLocaleLowerCase('tr-TR')) + 1, y = ay < m0 - 6 ? y0 + 1 : ay > m0 + 6 ? y0 - 1 : y0;
    out.push({ z, g: iso(y, ay, +d[1]), t: title, url: link });
  }
  return out;
}
const tlSay = s => { const m = String(s || '').replace(/\s/g, '').match(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/); return m ? parseFloat(m[1].replace(/\./g, '') + '.' + (m[2] || '0')) : NaN; };
const temizKat = b => String(b || '').replace(/\b(A101|BİM|Bim|ŞOK|Şok)('?[a-zçğıöşü]*)?/g, ' ').replace(new RegExp(`\\d{1,2}\\s+(${AYLAR.join('|')})(\\s+20\\d\\d)?`, 'gi'), ' ')
  .replace(/aktüel|katalo[gğ]u?n?(da|daki)?|fiyat(lar)?(ı|i)?|fiyat listesi|listesi|ürünler(i)?|indirimli|kaç tl\??|neler var\??|hangi/gi, ' ').replace(/[:!?|–—-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Diğer';
export function hgTablolar(h) {
  const out = []; let bas = '';
  for (const p of h.matchAll(/<(h[2-4])\b[^>]*>([\s\S]*?)<\/\1>|<table\b[\s\S]*?<\/table>/gi)) {
    if (p[1]) { bas = metin(p[2]); continue; }
    const rows = [...p[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(r => [...r[0].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c => metin(c[1])));
    if (rows.length < 2) continue;
    const hd = rows[0].map(c => c.toLocaleLowerCase('tr-TR')), son = rows[0].length - 1;
    let iAd, iF, iO = -1, iM = -1, bas0 = 1;
    if (/(^|\s)₺?\s*\d[\d.,]*\s*(tl|₺)?$/i.test(hd[son] || '') && /\d/.test(hd[son]) && !/ürün|marka|fiyat/.test(hd[0] || '')) { iAd = 0; iF = son; iM = rows[0].length === 3 ? 1 : -1; bas0 = 0; } // başlıksız tablo
    else {
      iAd = hd.findIndex(c => /ürün|marka|model|çeşit/.test(c)); iF = hd.findIndex(c => /kampanyal|indirimli/.test(c));
      if (iF < 0) iF = hd.findIndex(c => /fiyat|tutar|\btl\b/.test(c) && !/önceki|eski|normal|başına|liste/.test(c));
      iO = hd.findIndex(c => /önceki|eski|normal|liste fiyat/.test(c)); iM = hd.findIndex(c => /miktar|gramaj|boyut|ölçü|hacim|ağırlık|adet\b/.test(c) && !/fiyat|maliyet/.test(c));
    }
    if (iAd < 0 || iF < 0) continue;
    const kat = temizKat(bas);
    for (const r of rows.slice(bas0)) {
      const f = tlSay(r[iF]), ad = (r[iAd] || '').trim();
      if (!(f > 0) || !ad || ad.length > 120) continue;
      const o = iO >= 0 ? tlSay(r[iO]) : NaN;
      out.push({ k: kat, a: ad.slice(0, 90), b: iM >= 0 && iM !== iAd ? (r[iM] || '').slice(0, 30) : '', f, ...(o > f ? { o } : {}) });
    }
  }
  return out;
}
async function haberGazetesi(bugun, zincirler) {
  let ogeler = [];
  try { ogeler = hgRss(await (await getir(`${HG}/rss/aktuel-katalogu`)).text(), bugun); }
  catch (e) { hata.push('Haber Gazetesi RSS: ' + e.message); }
  if (!ogeler.length) { // RSS olmazsa liste sayfası
    try {
      const h = await (await getir(`${HG}/aktuel-katalogu`)).text();
      for (const m of h.matchAll(/<a\b[^>]*href=["']((?:https?:\/\/www\.habergazetesi\.com\.tr)?\/[a-z0-9-]*aktuel[a-z0-9-]*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
        const t = metin(m[2]) || m[1].replace(/-/g, ' '); const r = hgRss(`<item><title>${t.replace(/[<&]/g, ' ')}</title><link>${m[1].startsWith('http') ? m[1] : HG + m[1]}</link></item>`, bugun); ogeler.push(...r);
      }
    } catch (e) { hata.push('Haber Gazetesi liste: ' + e.message); }
  }
  const out = {};
  for (const z of zincirler) {
    const gor = new Set(), sec = ogeler.filter(o => o.z === z && Math.abs(gunFark(o.g, bugun)) <= 1).sort((a, b) => b.g.localeCompare(a.g)).filter(o => !gor.has(o.g) && gor.add(o.g)).slice(0, 2);
    for (const o of sec) {
      try {
        const u = hgTablolar(await (await getir(o.url)).text());
        if (u.length >= 3) (out[z] = out[z] || []).push({ g: o.g, src: 'habergazetesi.com.tr', url: o.url, u: u.slice(0, 400) });
        else hata.push(`${z} ${o.g}: tablo bulunamadı`);
      } catch (e) { hata.push(`${z} ${o.g}: ${e.message}`); }
    }
    if (out[z]) out[z].sort((a, b) => a.g.localeCompare(b.g));
  }
  console.log('haber gazetesi: ' + (Object.entries(out).map(([z, l]) => z + ' ' + l.map(x => x.g.slice(5) + ':' + x.u.length).join(',')).join(' · ') || 'yok'));
  return out;
}

// ---------- Sepet kıyası (marketfiyati.org.tr) ----------
const ZAD = s => { const x = sade(s); return /bim/.test(x) ? 'BİM' : /a101/.test(x) ? 'A101' : /sok/.test(x) ? 'ŞOK' : /migros|macro/.test(x) ? 'Migros' : /carrefour/.test(x) ? 'CarrefourSA' : /tarim|kooperatif/.test(x) ? 'Tarım Kredi' : /hakmar/.test(x) ? 'Hakmar' : /file/.test(x) ? 'File' : String(s || '').toUpperCase(); };
export function sepetKalemi(k, content) {
  const enUcuz = {};
  for (const p of content || []) {
    const ad = `${p.brand || ''} ${p.title || ''} ${p.refinedVolumeOrWeight || ''}`;
    for (const d of p.productDepotInfoList || []) {
      const z = ZAD(d.marketAdi || d.depotName), f = +d.price; if (!(f > 0)) continue;
      const v = kiyasDeger(k, ad, f); if (v == null) continue;
      if (!enUcuz[z] || v < enUcuz[z].f) enUcuz[z] = { f: +v.toFixed(2), ...(k.birim ? { p: f } : {}), u: `${baslik(p.brand || '')} ${baslik(p.title || '')}`.trim().slice(0, 60) };
    }
  }
  return enUcuz;
}
async function mfAra(q) {
  const r = await getir('https://api.marketfiyati.org.tr/api/v2/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'cache-control': 'no-cache', Origin: 'https://marketfiyati.org.tr', Referer: 'https://marketfiyati.org.tr/' }, body: JSON.stringify({ keywords: q, latitude: KONUM[0], longitude: KONUM[1], distance: 5000, pages: 0, size: 40 }) });
  return (await r.json()).content || [];
}
async function sepet() {
  const kalem = [];
  for (const k of SEPET) {
    try { const z = sepetKalemi(k, await mfAra(k.q)); if (Object.keys(z).length) kalem.push({ e: k.e, ad: k.ad, kat: k.kat, ...(k.birim ? { b: k.birim } : {}), z }); }
    catch (e) { hata.push(`sepet ${k.ad}: ${e.message}`); if (/HTTP 40[13]|ECONN|ENOTFOUND|ETIMEDOUT|aborted|Timeout/i.test(e.message)) break; }
    await new Promise(r => setTimeout(r, 300));
  }
  console.log(`sepet: ${kalem.length}/${SEPET.length} kalem`);
  return kalem;
}

// Liste ürünlerine kategori (c) ve "avantajlı" işareti (av: d=indirim %, p=piyasadan % ucuz, k=kıyas kalemi)
export function isaretle(liste, sp) {
  const enIyi = {}; for (const k of sp || []) { const v = Object.values(k.z).map(x => x.f); if (v.length) enIyi[k.ad] = Math.min(...v); }
  for (const gunler of Object.values(liste)) for (const g of gunler) for (const u of g.u) {
    const ad = `${u.m || ''} ${u.a} ${u.b || ''}`; u.c = sinif(`${u.a} ${u.k || ''}`);
    const av = {}; if (u.o > u.f) av.d = Math.round((1 - u.f / u.o) * 100);
    for (const k of SEPET) { const min = enIyi[k.ad]; if (!min) continue; const v = kiyasDeger(k, ad, u.f); if (v != null && v < min * .97) { av.p = Math.round((1 - v / min) * 100); av.k = k.ad; break; } }
    if (av.d >= 10 || av.p >= 3) u.av = av; else delete u.av;
  }
}
async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  const dosya = path.join(DIR, 'market.json');
  let once = {}; try { once = JSON.parse(fs.readFileSync(dosya, 'utf8')); } catch {}
  const saat = trSaat(), bugun = trGun(new Date());
  if (!ZORLA && once.v === SURUM && (saat < 6 || (once.t && Date.now() - once.t < 3 * 3600e3 && once.gun === bugun))) { console.log('market: güncel'); return; }
  (once.atla || []).forEach(x => ATLA.add(String(x)));
  // Kaynaklar farklı sitelerde: aynı anda çalıştır (iş akışındaki süre sınırına takılmasın)
  let [br, bl, ba, hg, sp] = await Promise.all([
    brosurler(bugun, once.br || []),
    bim(bugun).catch(e => (hata.push('BİM: ' + e.message), [])),
    bimAfis(bugun),
    haberGazetesi(bugun, ['A101', 'ŞOK', 'BİM']).catch(e => (hata.push('Haber Gazetesi: ' + e.message), {})),
    sepet().catch(e => (hata.push('Sepet: ' + e.message), []))]);
  if (ba.length) br = [...ba, ...br.filter(b => b.ad !== 'BİM')]; // BİM'in kendi net afişleri varsa Akakçe'dekilerin yerine
  if (bl.length) delete hg['BİM']; // BİM'in resmi listesi varsa haber sitesindekine gerek yok
  const liste = { ...hg }; if (bl.length) liste['BİM'] = bl.map(x => ({ g: x.g, src: 'bim.com.tr', url: 'https://www.bim.com.tr/Categories/100/aktuel-urunler.aspx', u: x.u }));
  const eski = once.liste || {}; for (const z of Object.keys(eski)) if (!liste[z]) { const k = eski[z].filter(x => gunFark(x.g, bugun) >= -2); if (k.length) liste[z] = k; } // geçici hata olursa eldekini koru
  const lg = { ...(once.lg || {}), ...LOGO };
  isaretle(liste, sp.length ? sp : (once.sepet && once.sepet.k) || []);
  const j = { v: SURUM, t: Date.now(), gun: bugun, br: br.length ? br : (once.br || []).filter(b => !b.bit || b.bit >= bugun), liste, lg, atla: [...ATLA].slice(-300), sepet: sp.length ? { t: Date.now(), k: sp } : (once.sepet || null), hata };
  fs.writeFileSync(dosya, JSON.stringify(j));
  console.log(`market: ${j.br.length} broşür, liste ${Object.keys(liste).join('/') || 'yok'}, sepet ${j.sepet ? j.sepet.k.length : 0}` + (hata.length ? '\n' + hata.join('\n') : ''));
}
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) await main();
