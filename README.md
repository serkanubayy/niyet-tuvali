# Niyet Tuvali

Boş bir tuvalle başlayan, ne istediğini yazdıkça sana göre dolan bir web sayfası. YZM301 bonus ödevi, 2. kısım.

- **Canlı:** <https://serkanubayy.github.io/niyet-tuvali/>
- **Demo videosu (YouTube):** https://youtu.be/RqkWIRiL8xA

| Boş tuval | Dolu tuval |
|---|---|
| ![İlk girişte boş tuval](docs/bos-tuval.png) | ![Altı kutulu tuval](docs/dolu-tuval.png) |

## Nasıl çalışır?

1. Bir kullanıcı adı ve parola yaz. Yeni bir ad hesabı oluşturur, tuval boş açılır.
2. İsteğini yaz: "Final sınavıma geri sayım koy: 15 Ocak 2027 09:00".
3. Kutu önizleme olarak gelir ve sorar: **Saklayayım mı?** Evet sabitler, Hayır atar.
4. Kutuyu başlığından sürükle, sağ alt köşesinden boyutlandır. Klavyede ok tuşları taşır, Shift ile ok tuşları boyutlandırır.
5. **Değiştir** ile yeni bir istek yaz ("ilerleme çubuğu ekle", "sarı yap", "başlığı Final yap") ya da **Sil** de. İkisi de geri alınabilir.

Kutu türleri: not, yapılacaklar, geri sayım, saat, hava durumu, grafik, bağlantı, zamanlayıcı, sayaç.

## Mimari

```mermaid
flowchart LR
  A[Yazılı ya da sesli niyet] --> B{Gemini anahtarı var mı?}
  B -- evet --> C[Gemini: JSON şemalı çıktı, temperature 0]
  B -- hayır --> D[Yerel kural motoru]
  C --> E[validateSpec]
  D --> E
  E -- geçersiz --> F[Anlaşılır hata, tuval değişmez]
  E -- geçerli --> G[Önizleme: Saklayayım mı?]
  G -- Evet --> H[Tuval ve localStorage]
```

LLM hiçbir zaman HTML ya da kod üretmez. Katalogdan bir tür seçer ve parametrelerini doldurur:

```json
{ "type": "countdown", "title": "Final", "target": "2027-01-15T09:00", "w": 4, "h": 2 }
```

Tanım [`js/schema.js`](js/schema.js) içinde doğrulanır, bilinmeyen alanlar atılır, kutuyu [`js/widgets.js`](js/widgets.js) içindeki hazır bileşenler çizer. Metinler sayfaya yalnızca `textContent` ile girer.

| Dosya | Görevi |
|---|---|
| `js/schema.js` | Kutu kataloğu, JSON şeması, doğrulama |
| `js/llm.js` | Gemini çağrısı, zaman aşımı, hata mesajları |
| `js/rules.js` | Anahtarsız çalışan yerel motor |
| `js/grid.js` | Çakışmayan yerleşim |
| `js/store.js` | Giriş ve kullanıcıya özel depo |
| `js/widgets.js`, `js/app.js` | Bileşenler ve arayüz |

**Teknolojiler:** HTML, CSS, JavaScript (çatı ve derleme adımı yok), Gemini API, Open-Meteo, Web Speech API, Playwright, `node:test`.

## İki karar motoru

- **Yerel kurallar (varsayılan):** Anahtar gerektirmez, kalıplara dayanır. Serbest cümlelerde sınırlıdır; anlamadığı isteği kutuya çevirmez, söyler.
- **Gemini:** Sağ üstteki **Motor** düğmesinden kendi anahtarını girersin. Varsayılan model `gemini-3.5-flash-lite`. Hata olursa mesaj ve "Yerel motorla dene" seçeneği çıkar.

Anahtar repoda yoktur; yalnızca kullanıcının tarayıcısındaki localStorage'da durur ve yalnızca Google'a gönderilir.

**Yaklaşık maliyet:** Ücretsiz katmanda 0 $. Ücretli katmanda sorgu başına yaklaşık 0,0003 $; bu değer yaklaşık 1.000 girdi ve 100 çıktı token'ı varsayımıyla (0,15 $ / 1,25 $, milyon token başına) hesaplanmış bir tahmindir, ölçüm değildir.

## Zorunlu özellikler

| # | Karşılığı |
|---|---|
| Z1 Giriş | Kullanıcı adı ve parola ile yerel oturum; her kullanıcının ayrı tuvali var |
| Z2 Boş tuval | İlk girişte sıfır kutu |
| Z3 Niyetten kutu | Yazıyla; destekleyen tarayıcılarda sesle |
| Z4 Onay | Önizleme ve "Saklayayım mı?" |
| Z5 Pin, taşı, boyutlandır | 12 sütunlu ızgara, fare, dokunma ve klavye (dar ekranda kutular alt alta dizilir) |
| Z6 Düzenle, sil | Yeni istekle değiştirme, silme, geri alma |
| Z7 Kalıcılık | localStorage |
| Z8 Canlı yayın | GitHub Pages |
| Z9 Hata yönetimi | API hatası, zaman aşımı, bozuk ve şema dışı çıktı, bozuk kayıt |

## Kurulum

Node.js 22 veya üstü yeterli.

```bash
npm install
npm run dev        # http://localhost:5180
```

## Testler

```bash
npm test                                   # birim testleri ve golden set
npx playwright install chromium
npm run test:e2e                           # uçtan uca ve ekran görüntüsü testleri
GEMINI_API_KEY=... npm test                # golden set'i Gemini ile de çalıştırır
```

Son koşu (23 Aralık 2026, Windows 11):

| Takım | Sonuç |
|---|---|
| Birim testleri | 9 / 9 |
| Golden set, yerel motor | 10 / 10 (`type` ve parametreler) |
| Golden set, Gemini | **Çalıştırılmadı**, anahtar yoktu; 10 test atlandı |
| Playwright uçtan uca | 7 / 7, yerelde ve canlı sitede (biri boş ve dolu tuvalin ekran görüntüsü karşılaştırması) |

Gemini istemcisi sahte yanıtlarla test edildi: geçerli çıktı, bozuk JSON, şema dışı tür, 429, 500, ağ hatası, zaman aşımı. Ekran görüntüsü referansları Windows içindir; başka sistemde `npm run test:e2e -- --update-snapshots` ile yenilenir.

Determinizm için `temperature: 0`, sabit model, sabit şema ve sabit istem kullanılır; testlerde tarih de sabittir.

## Bilinen sınırlar

- Giriş yereldir. Parola PBKDF2 özetiyle saklanır ama tuval verisi şifrelenmez; bu, aynı tarayıcıyı paylaşanların tuvallerini ayırır, sunucu taraflı güvenlik sağlamaz.
- Tuval başka cihaza taşınmaz.

## Yapay zekâ beyanı

Kod, testler ve bu belge Claude Code ile üretildi.
