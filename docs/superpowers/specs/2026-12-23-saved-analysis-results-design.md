# Kayıtlı analiz sonuçları

**Amaç:** Doktor, hastanın daha önce analiz edilmiş muayenelerini arama ekranında görsün ve sonucu Kurepa ağacında yeniden açabilsin. Kayıt için bir şeye basması gerekmesin.

**Bugün:** AI sonucu `us_ai_analyses` tablosuna zaten yazılıyor, ama kimliği yalnızca tarayıcı sekmesinde duruyor. Sekme kapanınca sonuca ulaşılamıyor. Simülatördeki değişiklikler hiçbir yere yazılmıyor.

## Hedefler

**Muayene listesi**
- Arama tablosuna "AI result" sütunu eklenir: en olası tanı ve yüzdesi. Mock sonuç öyle etiketlenir. Analiz yoksa "–".
- Simülatörde değiştirilmiş muayenede AI tanısının altında "Doctor: TTN 64%" yazar.
- Tıklayınca Kurepa ağacı açılır. AI yeniden çalışmaz.

**Muayene başına tek sonuç**
- Her zaman son **tamamlanan** analiz gösterilir. Yeni analiz başarısız olursa önceki geçerli kalır.
- Önceki satırlar silinmez, ekranda gösterilmez.
- Muayene `study_instance_uid` ile eşleştirilir; accession number tekil değildir.

**Simülatörde otomatik kayıt**
- Kaydırıcı ya da örnek senaryo değişince, son değişiklikten yaklaşık 1 saniye sonra kaydedilir. Sayfadan hemen çıkılırsa bekleyen kayıt kaybolmaz.
- Buton yok. Durum yazıyla görünür: "Saving…", "Saved", "Could not save" (yeniden deneme ile).
- Değerler AI sonucunun **yanına** yazılır, üzerine değil. Kimin ne zaman değiştirdiği de tutulur.
- Muayene başına tek simülasyon durumu vardır; son değişiklik öncekinin yerine geçer.
- Ağaç son kaydedilen durumla açılır: "Adjusted by doctor", değiştiren kişi ve tarih görünür. "Simulated values" etiketi yalnızca kaydedilmeyen denemelerde kalır.
- "Back to AI result" kayıtlı simülasyonu siler ve AI sonucuna döner.
- Yeni analiz tamamlanınca simülasyon sıfırlanır.
- Tamamlanmış analizi olmayan muayenede simülatör çalışır ama kaydetmez; ekranda "Not saved" yazar.

**Rapor**
- AI sonucu ve doktorun değiştirdiği sonuç yan yana, ayrı başlıklarla gösterilir: "AI result" ve "Doctor's result". İkincisinde değiştiren kişi ve tarih yazar.
- Doktor değişiklik yapmadıysa yalnızca AI sonucu görünür.
- Ekrandaki rapor ve PDF aynı içeriği taşır.

**Değişen videolar**
- Analizde kullanılan videoların `version` değerleri sonuçla birlikte saklanır.
- PACS'taki videolar artık farklıysa ağaçta "This result belongs to earlier videos" uyarısı çıkar ve rapor bu kaydı (AI ve doktor sonucu) kullanmaz.
- Eski analizlerde bu bilgi yoktur, PACS'a da ulaşılamayabilir. İki durumda da ağaç açılır ve videoların denetlenemediği yazılır.

## Hedef dışı

Kaydet butonu, sonuç geçmişi listesi, raporun kaydedilmesi, nabız oksimetresi ve EKG akışları, tanı hesabının değişmesi.

## Olmaması gerekenler

- Elle değiştirilmiş değerin AI sonucu gibi görünmesi ya da AI sonucunu silmesi.
- Raporda doktorun sonucu ile AI sonucunun birbirine karışması ya da kaynağının belirsiz kalması.
- Eski sonucun yeni karelerle aynı raporda birleşmesi.

## Kısıtlar

- Uçlar `ULTRASOUND` yetkisi ister; bu yetkisi olan her kullanıcı sonucu görür ve simülasyonu değiştirebilir.
- Backend, kaydedilecek 8 düğüm değerinin eksiksiz ve 0–1 arasında olduğunu denetler.
- Şema değişince `01-init.sql` güncellenir ve mevcut veritabanı için veri silmeyen bir migration yazılır.
- Tanı frontend'deki tek hesapla (`computeDiagnosisProbabilities`) bulunur; backend'de ikinci bir kopya olmaz.
- Arayüz metinleri İngilizce. Yeni bağımlılık yok.

## Yaklaşımlar

1. **Tek sonuç, otomatik kayıt, simülasyon ayrı alanda (seçilen).** Unutulacak bir adım yok ve AI sonucu korunur. Bedeli: analiz tablosuna birkaç sütun ve bir migration.
2. **Kaydet butonu ve sonuç listesi.** Doktor basmayı unutabilir; aynı girdi aynı sonucu verdiği için liste tekrar içerir.
3. **Simülasyonu AI sonucunun üzerine yazmak.** Şema değişmez, ama denemek için basılan bir örnek senaryo gerçek sonucu yok eder.

Tek sonuç, butonsuz kayıt ve simülatörde otomatik güncelleme kullanıcının kararıdır. Raporda doktorun sonucunun da görünmesi yine kullanıcının kararıdır. Değerlerin ayrı alanda tutulması, iki sonucun raporda ayrı başlıklarla durması ve "Back to AI result" davranışı öneridir.

## Yapana kalan

Uç adresleri, sütun adları, bekleme süresinin kesin değeri, sütunun görünümü.

## Doğrulama

Backend: son tamamlanan analizin seçilmesi, başarısız analizin öncekini gizlememesi, simülasyonun AI sonucunu değiştirmemesi, geçersiz değerin reddi, yetki. Frontend: kayıt zamanlaması, video sürümü karşılaştırması, raporda ve PDF'te iki sonucun doğru başlık altında görünmesi. Son olarak tarayıcıda uçtan uca deneme.
