---
name: build-episode
description: >-
  Use when initiating, building, or rebuilding a 9:16 3D mechanical cutaway episode
  (scene.js + director.json) under projects/<SLUG>/ in D:\animation-mechanism.
---

# Build Episode Workflow (`projects/<SLUG>/`)

Gunakan prosedur ini untuk membangun episode baru atau membangun ulang episode di `projects/<SLUG>/` dengan alur **"Geometri Dulu, Sutradara Menyusul"** (*Anti Koordinat Buta*) hingga lolos validasi kontrak dan audit visual.

## Tahap 0 — Kunci Target & Baca Hanya 3 File Ringan

1. Tentukan `<SLUG>` proyek:
   - Jika pengguna memberi slug atau prefix (mis. `02` atau `02-gas-pump-nozzle`), jalankan `npm run use <SLUG>` untuk mengunci `.active-project` dan memastikan status `prep=OK`.
   - Jika pengguna menyebut *"episode aktif"*, baca `.active-project`.
   - Jika `.build/timeline.txt` belum ada, hentikan dan beri tahu pengguna untuk menjalankan `npm run prep` terlebih dahulu.
2. **Baca HANYA 3 file ini terlebih dahulu** (JANGAN baca `.build/blueprint.auto.json` dan JANGAN baca `engine/`):
   - `projects/<SLUG>/.build/timeline.txt` — sumber tunggal `LOCKED_VIDEO_DURATION`, dialog + timestamp, jeda (`DETECTED PAUSES`), dan `SUGGESTED gridAuditTimes`.
   - `DIRECTOR_SCHEMA.json` — referensi struktur lengkap field `director.json`.
   - [cheatsheet.md](./references/cheatsheet.md) — katalog valid pose/eye PNG, `theme`, `background.style`, `audioTheme`, `sfx`, `cameraKeys.ease`, serta signature `createCelMaterial`, `gears.js`, dan `vfx.js`.
3. Cek singkat isi folder `projects/<SLUG>/input/` dan `projects/<SLUG>/clips/` (hanya daftar nama file) untuk mengetahui apakah `bgm.*`, `sfx.wav`, atau `clips/*` sudah tersedia.

## Tahap 0.5 — Reminder Pilihan Detail Episode di Room Chat (Wajib Jika Belum Diisi)

Sebelum mulai menulis `scene.js`, `clips.js`, atau `director.json`, periksa apakah permintaan pengguna sudah menyertakan detail arahan kreatif (minimal tema/nuansa visual atau instruksi *"bebas/auto/pakai rekomendasi"*):

- **JIKA pengguna belum memasukkan detail** (mis. hanya mengetik *"Bangun episode 09"*, *"Kerjakan 09-..."*, atau *"Inisiasi episode aktif"*) dan ini adalah pembangunan/pembangunan ulang episode baru:
  - **HENTIKAN proses pembuatan file terlebih dahulu** dan kirim **reminder ringkas di room chat** (gunakan `ask_question` atau daftar pilihan bernomor yang mudah dibalas) berisi **rekomendasi otomatis sesuai topik `timeline.txt`** beserta opsi yang bisa dipilih pengguna:
    1. **Tema Visual & Background (`theme` + `background.style`):** cantumkan 1 rekomendasi terbaik untuk topik episode + daftar preset valid (`editorial_cream`, `drafting_paper`, `blueprint_dark`, `workshop_slate`, `ceramic_studio`, `outdoor_sage`).
    2. **Staging 3D Latar (`staging.preset`):** `auto` *(rekomendasi)*, preset spesifik (`gas_station`, `workshop_bench`, `drafting_desk`, `blueprint_rig`, `ceramic_plumbing`, `outdoor_cargo`), atau `none`.
    3. **Karakter Asker (`characters.askerId`):** *(tampilkan jika `timeline.txt` memuat baris `ASKER`)* `asker_base` *(default)*, `asker_female`, atau `asker_male2` (opsional `askerHueDeg`).
    4. **Klip Hook & Proof (`realClips` / `clips.js`):** rekomendasikan secara eksplisit **1 klip (`hook_*` saja)** atau **2 klip (`hook_*` + `proof_*` `split_top`)** sesuai aturan di Tahap 2 (jelaskan alasannya singkat), lalu pilihan sumbernya: klip ilustrasi PBR 3D (`clips.js`), footage yang sudah/akan ditaruh di `projects/<SLUG>/clips/`, atau langsung 3D cutaway tanpa `realClips`.
    5. **Audio/BGM & Tempo (`audioTheme`, `bgm`, `postProcess.speedPreset`):** sebutkan apakah `bgm.*` / `sfx.wav` sudah terdeteksi di folder proyek, rekomendasikan `audioTheme` (bila belum ada BGM kustom), serta `speedPreset` (`shorts` bila durasi `timeline.txt` > 59s, atau `snappy` / `reels` / `none`).
    6. **Catatan Tambahan (opsional):** mis. komponen yang ingin ditonjolkan, nuansa warna, atau cukup balas *"lanjut pakai semua rekomendasi"*.
  - Tunggu balasan/konfirmasi pengguna di room chat sebelum lanjut ke Tahap 1.
- **LEWATI Tahap 0.5** jika:
  - Pengguna sudah menyebutkan detail tema/preferensinya di prompt awal, **atau**
  - Pengguna secara eksplisit meminta langsung jalan / bebas pilih (*"langsung bangun"*, *"auto saja"*, *"pilihkan yang cocok"*), **atau**
  - Permintaan hanya berupa revisi/perbaikan spesifik pada episode yang `scene.js` & `director.json`-nya sudah ada.

---

## Tahap 1 — Bangun `projects/<SLUG>/scene.js` Terlebih Dahulu

Buat `export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial })` dengan kontrak wajib berikut:

1. **Single Source of Truth (`const GEOM = { ... }`):**
   - Letakkan satu objek `const GEOM = { ... }` di bagian paling atas `createScene` yang menyimpan seluruh dimensi nyata: tinggi total, radius, `baseY`, posisi dinding depan `+Z`, dinding belakang `-Z`, elevasi pijakan karakter (`cutawayRimY`, `floorY`), pusat mekanisme, lintasan komponen bergerak, dan jarak `explode`.
2. **Pemisahan Cutaway (`+Z` vs `-Z`) & Anti Z-Fighting (Wajib):**
   - **Silinder / kerucut / casing bundar yang diiris `sectionCuts` (`mode: "plane"`, `offsetOpen > 0`):** **UTAMAKAN satu mesh berongga utuh 360°** (`gears.cylinderBore` atau kerucut/lathe berongga tertutup tanpa *end-cap* di `z = 0`) dengan `createCelMaterial({ ..., isCuttable: true })`. Shader potong otomatis mempertahankan separuh `-Z` secara utuh dan mengarsir ketebalan dinding terpotong secara mulus tanpa garis jahitan.
   - **DILARANG** membelah casing menjadi dua *half-shell* tertutup (`front` `isCuttable: true` dan `back` `isCuttable: false`, mis. dua `gears.arcRing` `0..PI` dan `PI..2*PI`) yang memiliki *end-cap* datar bertemu (*coplanar*) tepat di **`z = 0`** saat `sectionCuts.offsetOpen > 0`. Sisi belakang *end-cap* `front` (terarsir) akan *Z-fighting* (berkedip bercak) melawan sisi depan *end-cap* `back` (solid) di setiap frame! (Jika terpaksa memakai split *half-shell*, geser bidang mulai *front* atau `offsetOpen` agar tidak ada dua *end-cap* pada bidang yang sama.)
   - Dinding belakang (`-Z`) dan detail padat non-bundar yang tidak boleh hilang saat iris (seperti rel belakang, braket, atau sirip/track di dalam `-Z` yang tidak menyentuh `z = 0`) tetap memakai `isCuttable: false`.
   - Jaga **celah mikro `>= 0.003`** secara radial maupun vertikal antar casing/band yang bertumpuk (mis. *nose cone*, *mid-band*, *barrel*, *top collar*, *grip ring*, dan *track* dalam) agar tidak ada dua permukaan *coplanar* atau saling menembus di bidang iris.
   - Semua material `isCuttable: true` wajib didaftarkan ke array `cuttablePairs` (`if (pair.isCuttable) cuttablePairs.push(pair);`).
3. **Invarian Geometri & Material (Wajib):**
   - Semua `ExtrudeGeometry` wajib `bevelEnabled: false`.
   - Semua `THREE.LatheGeometry` wajib urutan titik profil **bawah-ke-atas (`-Y -> +Y`)** untuk kulit luar dan **atas-ke-bawah (`+Y -> -Y`)** untuk rongga dalam agar normal selalu menghadap keluar.
   - Semua dinding/casing tertutup tebal minimal **`>= 0.06`** (gunakan `gears.arcRing` / `gears.cylinderBore` bila cocok).
   - Semua lubang (`Shape.holes`) harus berjarak aman (`dist(c1, c2) > r1 + r2 + clearance`) agar bebas artefak triangulasi.
   - **DILARANG** memakai hex `#000000` / `#000` atau `#FFFFFF` / `#fff` (jaga rentang gelap `>= #343942` dan terang `<= #F1EFEA`).
   - Alat bantu/pin/casing netral yang tidak ikut diwarnai sistem memakai `system: 'neutral'`.
   - Fluida/cairan/gas **DILARANG** berupa bola `SphereGeometry` seragam; gunakan `TubeGeometry`/ribbon beraliran (`isFlow: true` + daftarkan ke `flowStreams` untuk digerakkan otomatis oleh `clockPhase`), tetesan `gears.teardropGeometry`, atau permukaan tergenang yang dikunci ke siklus kinematika nyata. Jika `scene.js` mengatur `uFlowPhase` secara manual di `update()`, tandai `{ ..., manual: true }` (atau `speedScale: 0`, atau jangan masukkan ke `flowStreams`) agar `engine/film.js` tidak menimpanya.
4. **Kinematika Deterministik & Anchor Dinamis:**
   - `update(t, clockPhase, state)` wajib **100% deterministik** terhadap `t`, `clockPhase`, dan `state.explode` (**DILARANG** `Math.random()` / `Date.now()`).
   - Semua `dynamicAnchors` (termasuk `floor_left`, `floor_right`, `cutaway_rim`, dan setiap anchor untuk `labels[]` / `followAnchor`) wajib berupa `THREE.Vector3` yang diperbarui ke posisi **world-space** di setiap panggilan `update()`.
   - Isi `metrics.baseY` (posisi lantai bayangan kontak) dan `metrics.live` (nilai numerik untuk setiap `gauges[].metricKey` bila ada gauge).
   - Jika memakai `vfx.createImpactBurst`, kembalikan hook opsional `afterCamera(t, camera)` agar billboard menghadap kamera.

---

## Tahap 2 — Tulis `projects/<SLUG>/director.json` dalam Sesi yang Sama

Tarik seluruh koordinat langsung dari `GEOM` / `scene.js` dan seluruh detik transisi langsung dari `timeline.txt`:

1. **Desain Visual, Staging 3D, Real Hook Clip & Audio Unik per Episode (Jangan Seragam):**
   - Pilih `theme`, `background.style`, dan `audioTheme` dari [cheatsheet.md](./references/cheatsheet.md) yang paling cocok dengan nuansa topik episode (bukan selalu mengulang preset yang sama).
   - **Aturan Real Hook Card & Proof Split (`realClips` + opsional `clips.js`):**
     - Jika membuat klip PBR 3D kustom, tulis `projects/<SLUG>/clips.js` (`export function createClips({ THREE, pbr, metadataOnly })`) lalu render ke `projects/<SLUG>/clips/*.mp4` dengan `npm run render-clip -- --project=<SLUG>` sebelum `npm run check`.
     - JANGAN pilih/render shot close-up komponen terisolasi saja untuk hook awal. WAJIB pakai *shot* lebih lebar yang memperlihatkan siluet utuh benda dan konteks nyatanya secara instan (mis. seluruh kotak kabin lift di dalam lorong lengkap dengan pintu + indikator lantai saat diuji jatuh), baru setelah itu masuk ke adegan 3D cutaway.
     - **Posisi Global Tengah & Ukuran Fleksibel Sesuai Topik:** Secara global di `engine/realClips.js`, `layout: "card"` selalu diposisikan di **tengah layar vertikal** (`centerY: true` default) dan otomatis memilih bentuk **horizontal** (`944×540`, `sideMarginPx: 68`, `topPx: 690`) atau **vertikal** yang **fleksibel** mengikuti rasio asli media atau parameter `aspectRatio` (`"auto" | "9:16" | "3:4" | "4:5" | "2:3"`), `maxHeightPx` (default `940`), `maxWidthPx` (default `840`), `widthPx`, `heightPx`, `scale` (`0.5–1.35`), dan `verticalOffsetPx` (untuk mengangkat kartu menjauhi subtitle default `bottomPct: 25`). Pilih bentuk klip di `clips.js` menyesuaikan siluet topik episode (vertikal untuk mekanisme tinggi seperti lift/pena/katup; horizontal untuk subjek melebar seperti roda pesawat/landasan/rem mobil).
     - **Aturan Kapan Pakai 1 Klip vs 2 Klip (`realClips[]`):**
       - **Pakai 1 Klip (`hook_*` `layout: "card"` saja)** bila **salah satu** kondisi ini berlaku:
         1. Mekanisme kompak/genggam yang efek luarnya sudah terlihat penuh di klip hook pembuka (sedangkan *"aha moment"* klimaks murni ada di dalam mekanisme cutaway 3D).
         2. Siluet mekanisme memanjang vertikal sehingga terasa sempit bila layar dipotong `split_top` (`heightPx: ~740px`, sisa cutaway bawah `~620–680px`).
         3. Jendela klimaks menerus `< 4.5s` atau berimpitan dengan segmen `peek_in` Asker.
       - **Pakai 2 Klip (`hook_*` `card` + `proof_*` `split_top`)** **hanya bila SEMUA 3 syarat terpenuhi**:
         1. Ada **fenomena makro dunia nyata baru** di klimaks yang berbeda skalanya dari cutaway internal (mis. wedge rem menjepit rel baja di lorong lift, atau *heat-soak* pada pesawat parkir hingga ban kempis aman).
         2. Subjek cutaway 3D tetap terbaca lega di paruh bawah layar (`~620–680px`).
         3. Tersedia jendela klimaks menerus **`>= 4.5s`** yang bebas dari `peek_in` Asker.
     - Untuk klip CGI/ilustrasi 3D, **JANGAN** beri badge `"REAL INCIDENT"` / `"REAL PROOF"` / `"DROP TEST"` tanpa label ilustrasi — selalu gunakan format **`"ILLUSTRATION · <KONTEKS PROYEK>"`** (mis. `"ILLUSTRATION · ELEVATOR HOISTWAY"`, `"ILLUSTRATION · RAIL BRAKE TEST"`). Boleh gunakan `exitStyle: "tv_off"` untuk transisi CRT keluar yang dramatis.
   - **Koreografi VFX 3D Kinetik & SFX Sinematik Berlapis (Wajib — Hindari Episode Datar):**
     - **VFX 3D Berlapis di `scene.js`:** Jangan biarkan aksi mekanis hanya bergerak polos! Pasangkan setiap fase fisika dengan helper `vfx.*`:
       - *Rotasi / pengereman / gesekan:* `vfx.createTorqueArrow` + `vfx.createSparkStream` + `vfx.createImpactBurst` saat menjepit/mengunci.
       - *Panas / tekanan / stres meningkat:* `vfx.createPulseRings` + `vfx.evalTremor` (micro-tremor halus pada casing/pelek yang menegang).
       - *Klimaks pelepasan / blowout / penguncian:* `vfx.createGasBurst` (untuk fluida/gas) + **double `vfx.createImpactBurst`** (transisi pemicu + momen ledakan/kunci).
     - **SFX Berlapis dengan `durationSec` Eksplisit + Dinamika Kamera:**
       - Selalu isi `durationSec` eksplisit untuk SFX panjang (`brake_roar`, `metal_screech`, `heat_sizzle`, `pressure_creak`, `nitrogen_blast`, `air_hiss`, `freefall_rush`, `governor_whir`, `solved_chime`) agar menyatu penuh dengan durasi aksinya, serta pasang `silenceDrops` sesaat sebelum klimaks dan `bgm.sfxGain: 1.2–1.35`.
       - Catatan otomatis `generate_audio.py`: `dye_ping` (di `dyeEvents[].start`), UI SFX (di `topCards[]`), dan **`tv_off_zap` (otomatis di setiap `realClips[]` dengan `exitStyle: "tv_off"`)** sudah aktif global (otomatis dilewati bila ada SFX manual berdekatan atau dimatikan lewat `exitSfx: false`).
       - Variasikan `cameraKeys[].ease` (`punch_in`, `punch_out`, `snap`, `smooth`) dan lapisi `cameraShakes[]` di setiap momen benturan/pengereman/klimaks agar visual terasa bertenaga.
   - **Durasi Shorts (`postProcess.speedPreset`):** Jika `LOCKED_VIDEO_DURATION` di `timeline.txt` melebihi `59s` (mis. `64.08s`), set `"postProcess": { "speedPreset": "shorts" }` (auto-fit `≤ 58.5s`) atau `"snappy"` (`1.08x`) / `"reels"` (`1.15x`) agar aman untuk YouTube Shorts / Reels.
   - **Hook Headline `accentWords`:** Tulis kata di `hookBeat.accentWords` **tanpa tanda baca** (mis. `"FALL"`, bukan `"FALL?"`) karena parser headline membersihkan tanda baca saat mencocokkan sorotan warna accent.
   - Engine otomatis membangun panggung 3D & properti latar belakang `-Z` lewat `engine/staging.js` berdasarkan kata kunci topik/tema (`staging.preset: "auto"`); cukup set `staging` bila ingin memilih preset spesifik atau menonaktifkannya (`"none"`).
   - Untuk momen *wide/establishing* awal setelah `hookBeat` yang menyisakan ruang kosong di atas mekanisme, gunakan `topCards[]` (`question` → `fact` → `legend` / `steps`) agar tidak ada *dead air* visual (SFX muncul otomatis via `generate_audio.py`).
2. **Koordinat Berbasis `GEOM` (Anti Koordinat Buta):**
   - `cameraKeys[].pos` & `target`: hitung dari ukuran/pusat `GEOM` dengan framing portrait 9:16 (rakitan mengisi ~68–75% lebar layar, menyisakan ruang bersih untuk `figHeaders`/`comparisons` di atas dan subtitle di bawah). Pastikan `t` menaik monoton dan kunci akhir selaras dengan `LOCKED_VIDEO_DURATION` (atau pose awal jika `seamless_loop`).
   - `sectionCuts[].offsetOpen`: posisikan membelah dinding depan `+Z` berdasarkan `GEOM` (selalu di dalam rentang proyeksi Box3 mekanisme).
   - `dyeEvents[].origin`: arahkan tepat ke koordinat 3D komponen pemicu di `GEOM`.
   - Semua `anchor`, `fromAnchor`, `toAnchor`, dan `followAnchor` wajib persis sama dengan key di `dynamicAnchors`.
3. **Koreografi Karakter & Narasi (`timeline.txt`):**
   - Minimal 1 momen `dive_in` + `cutaway` saat Leo mengajak membedah mekanisme (sinkronkan dengan jeda di `DETECTED PAUSES` dan SFX `cut_swish` + `pop_shrink`).
   - Saat Leo mode `miniature`, kunci `screenHeightPct` di rentang **`0.16–0.20`**.
   - Sinkronkan `asker` mode `peek_in` tepat pada rentang waktu baris **`ASKER`** di `timeline.txt` (pastikan tidak ada segmen karakter yang tumpang tindih atau `end <= start`).
   - Hanya gunakan nama pose & mata PNG yang tercantum di [cheatsheet.md](./references/cheatsheet.md).
4. **Field Terlarang & Sorotan Subtitle:**
   - **JANGAN** tulis `subtitles`, `duration`, `fps`, `width`, `height`, atau `outline` di `director.json` (otomatis di-merge dari `blueprint.auto.json`). Default global `subtitlesStyle.bottomPct` adalah **`25`**; hanya tulis partial override `subtitlesStyle` di `director.json` bila episode benar-benar butuh penyesuaian kecil.
   - Isi `emphasisWords` dengan 6–14 kata kunci teknis/dramatis dari `timeline.txt` agar tersorot otomatis di subtitle.
   - Isi `gridAuditTimes` (9 titik, gunakan atau sesuaikan dari `SUGGESTED gridAuditTimes` di `timeline.txt` agar mencakup hook, dive-in, cutaway, klimaks mekanis, dan akhir).

---

## Tahap 3 — Validasi & Cetak Contact Sheet

Jalankan di terminal (selalu sertakan `<SLUG>` secara eksplisit):

```powershell
npm run check -- <SLUG>
```

- Jika `validate` melaporkan `[FAIL]`, perbaiki segera penyebabnya dan ulangi hingga **`RESULT: PASS`** dan `projects/<SLUG>/out/contact-sheet.png` berhasil tercetak.
- Periksa juga setiap `[WARN]` (mis. `offsetOpen` di luar Box3, `metrics.live` kosong, `screenHeightPct` di luar rentang, mismatch `input/song-credit.txt` vs metadata `bgm.*`, atau timestamp melebihi durasi) dan bereskan bila relevan.
- **Metadata YouTube Studio:** `projects/<SLUG>/out/youtube-metadata.txt` dibuat otomatis saat `init-batch` / `prep`. Setelah `director.json` selesai ditulis (atau setelah render/speedup), perbarui draft dengan `npm run yt-meta -- <SLUG>` lalu ubah `# STATUS: AUTO-DRAFT` menjadi `# STATUS: READY` setelah dipoles manual agar tidak tertimpa otomatis.

---

## Tahap 4 — Audit Visual (`contact-sheet.png`)

Setelah `RESULT: PASS`, **WAJIB** baca `projects/<SLUG>/out/contact-sheet.png` menggunakan `read_file` dan periksa 9 panelnya:
- **Framing 9:16:** mekanisme tidak terpotong tepi kiri/kanan dan tidak tertutup subtitle bawah atau header atas.
- **Cutaway:** dinding depan `+Z` teriris rapi sehingga komponen internal bergerak jelas terlihat, tidak ada lubang tembus ke belakang yang janggal.
- **Karakter:** Leo dan Asker tidak melayang aneh, ukuran miniatur Leo proporsional, dan `peek_in` Asker tidak menabrak label/gauge.
- **Keterbacaan:** label callout, garis leader, gauge, dan warna sistem kontras jelas terhadap latar belakang.

Jika ada cacat visual yang mencolok, perbaiki di `scene.js` / `director.json`, jalankan ulang `npm run check -- <SLUG>`, dan verifikasi ulang `contact-sheet.png` sebelum menyatakan episode selesai.
