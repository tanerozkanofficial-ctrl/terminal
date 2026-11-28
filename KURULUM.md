# Taner Terminal'i telefona uygulama olarak kurma

Bu klasör Taner Terminal'in telefona kurulabilen sürümü. Kurulunca ana ekranda altın-beyaz **TT** simgesiyle açılır. Fully Kiosk gerekmez. Radyo, uygulamadan çıksan da arka planda çalmaya devam eder.

Uygulamanın adresi: **https://tanerozkanofficial-ctrl.github.io/terminal/**

## 1. Depoyu oluştur

1. Chrome'da **github.com/new** adresine gir. Giriş isterse Google hesabınla gir.
2. **Repository name** kutusuna `terminal` yaz.
3. **Public** seçili olsun. Diğer seçeneklere dokunma.
4. **Create repository**'ye bas.

## 2. Dosyaları yükle

1. Açılan sayfada **uploading an existing file** bağlantısına bas.
   - Bağlantıyı göremezsen Chrome'da **⋮ → Masaüstü sitesi**'ni aç.
2. **choose your files**'a bas. Telefonda "taner-terminal" klasörünü aç ve şu 7 dosyayı seç:
   `index.html`, `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `badge-96.png`
3. Yükleme bitince en alttaki yeşil **Commit changes**'e bas.

## 3. Yayına aç

1. Depoda **Settings** → soldaki menüden **Pages**.
2. **Branch** kısmında `main` ve `/ (root)` seç → **Save**.
3. 1–2 dakika bekle. Uygulaman yukarıdaki adreste açılır.

## 4. Telefona kur

1. Chrome'da uygulamanın adresini aç.
2. **⋮ → Uygulamayı yükle** (ya da **Ana ekrana ekle**) de.
3. Ana ekrandaki **TT** simgesinden aç. **Ayarlar → Bildirim çubuğunda göster → İzin ver** de.
4. Xiaomi / Redmi için: **Ayarlar → Uygulamalar → Chrome → Pil tasarrufu → Kısıtlama yok** seç. Böylece radyo arka planda kesilmez.

Güncelleme gerektiğinde GitHub'daki `index.html` dosyasını yenisiyle değiştirmen yeterli.

## 5. Uygulama kapalıyken ±%3 uyarıları (isteğe bağlı)

1. Play Store'dan ücretsiz **ntfy** uygulamasını kur. **+ → Abone ol** de ve Taner Terminal'de **Ayarlar → Uygulama kapalıyken uyarı** bölümündeki kanal adını yaz.
2. GitHub deponda **Add file → Create new file** ile şu üç dosyayı oluştur. İçeriklerini bu klasördeki aynı adlı dosyalardan kopyala:
   - `uyari/kontrol.mjs`
   - `uyari/durum.json` (içine sadece `{}` yaz)
   - `.github/workflows/uyari.yml`
3. **Settings → Secrets and variables → Actions → New repository secret**. Adı `NTFY_TOPIC`, değeri ntfy'deki kanal adın.
4. **Actions** sekmesinde **Taner Terminal uyari → Run workflow** ile bir kez dene.

Eşiği değiştirmek için aynı yerde **Variables** bölümüne `ESIK` adında bir değişken ekle (ör. `2` ya da `5`).

## Bilmen gerekenler

- Kod herkese açık depoda durur, ama içinde kişisel bilgi yok. Depoya şifre ya da kişisel bilgi koyma.
- Uygulama kapalıyken ekranda yüzen bir simge web uygulamalarında mümkün değil. Bunun yerine radyo bildirim çubuğunda ve kilit ekranında görünür.
