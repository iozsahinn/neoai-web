# Karar ağacı sayfası: görsel yenileme

**Amaç:** Doktor ya da sunumu izleyen kişi en olası tanıyı ve ona götüren yolu bir bakışta görsün.

**Hedefler**
- Sıra: başlık (en olası tanı ile) → hazır senaryolar → ağaç → seçili tanı ve olasılık listesi → simülatör.
- Dallar kavisli. Kalınlık, o dala ulaşma olasılığını gösterir. Seçili yol tanının renginde, diğerleri soluk.
- Her dalın üstünde "Present %22" biçiminde etiket. Kutularda yeşil/kırmızı "+/−" yok.
- Açıklama metinleri ağaçtan çıkar, tanı seçilince altta görünür. Klinik içerik kaybolmaz.
- Arayüz metinleri İngilizce. Kullanılmayan stiller silinir.

**Hedef dışı:** Olasılık hesabı, düğümler, tanılar, senaryo değerleri, sayfa yenilenince ana sayfaya düşme hatası.

**Kısıtlar:** Yeni bağımlılık yok. Tanı olasılıklarının toplamı 1 kalır. Renk tek başına anlam taşımaz.

**Yaklaşımlar**
1. Mevcut SVG çizimini yenilemek (seçilen): kılavuzun şemasına sadık, bağımlılıksız.
2. Soldan sağa ağaç: alışılmış şemadan uzaklaşır.
3. Hazır çizim kütüphanesi: 16 kutuluk sabit ağaç için gereksiz.

**Yapana kalan:** Koordinatlar, yazı boyutları, geçiş süreleri, dar ekranda yatay kaydırma ayrıntısı.
