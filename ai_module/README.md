# Mock AI modülü

Kurepa karar ağacı için sahte sonuç üretir. Gerçek modül aynı sözleşmeye uyarsa yalnızca backend'deki
`AI_MODULE_URL` değişir.

## `POST /analyze`

```json
{ "analysisId": "uuid", "studyUid": "1.2.826…", "videos": [{ "region": "R1", "url": "http://…/R1.mp4?…" }] }
```

- Muayenenin bütün oynatılabilir videoları (en fazla 6, `R1`–`R6`) tek istekte gelir.
- Linkler 60 dakika geçerlidir ve MP4 döner. İmza içerdikleri için log'a yazılmamalıdır.
- Videolar hamdır: ekrandaki ön işleme ve kare seçimi uygulanmamıştır.
- Backend yanıtı en fazla 120 saniye bekler.

```json
{
  "modelVersion": "mock-1",
  "isMock": true,
  "nodeProbabilities": {
    "lungSliding": 0.08, "aLinesSlidingPresent": 0.10, "bProfile": 0.20, "doubleLungPoint": 0.20,
    "aLinesSlidingAbsent": 0.05, "lungPoint": 0.05, "bilateralConsolidation": 0.92, "shredSign": 0.40
  },
  "boxes": [{ "region": "R1", "frameIndex": 42, "x": 110, "y": 75, "width": 40, "height": 245, "confidence": 0.94 }]
}
```

- Muayene başına **tek** olasılık seti döner. Sekiz değerin hepsi zorunludur ve 0–1 arasındadır; biri eksikse analiz
  başarısız sayılır.
- Gerçek modül `isMock: false` döndürmelidir, yoksa ekranda "Mock AI result" yazar.
- `boxes` isteğe bağlıdır; saklanır ama henüz çizilmez.

**Olasılıklar koşulludur.** Her değer, ağaçta o düğüme gelindiği varsayılarak bulgunun "var" olma olasılığıdır:

| Düğüm | Koşul |
|---|---|
| `lungSliding` | yok |
| `aLinesSlidingPresent` | sliding var |
| `bProfile` | sliding var, A-line yok |
| `doubleLungPoint` | sliding var, A-line yok, B profile var |
| `aLinesSlidingAbsent` | sliding yok |
| `lungPoint` | sliding yok, A-line var |
| `bilateralConsolidation` | sliding yok, A-line yok |
| `shredSign` | sliding yok, A-line yok, bilateral consolidation yok |

Koşulsuz olasılık verilirse tanı yüzdeleri yanlış çıkar.
