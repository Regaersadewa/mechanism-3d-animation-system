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
   - Jika `timeline.txt` belum ada, hentikan dan beri tahu pengguna untuk menjalankan `npm run prep` terlebih dahulu.
2. **Baca HANYA 3 file ini terlebih dahulu** (JANGAN baca `blueprint.auto.json` dan JANGAN baca `engine/`):
   - `projects/<SLUG>/timeline.txt` — sumber tunggal `LOCKED_VIDEO_DURATION`, dialog + timestamp, jeda (`DETECTED PAUSES`), dan `SUGGESTED gridAuditTimes`.
   - `DIRECTOR_SCHEMA.json` — referensi struktur lengkap field `director.json`.
   - [cheatsheet.md](./references/cheatsheet.md) — katalog valid pose/eye PNG, `theme`, `background.style`, `audioTheme`, `sfx`, `cameraKeys.ease`, serta signature `createCelMaterial`, `gears.js`, dan `vfx.js`.

---

## Tahap 1 — Bangun `projects/<SLUG>/scene.js` Terlebih Dahulu

Buat `export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial })` dengan kontrak wajib berikut:

1. **Single Source of Truth (`const GEOM = { ... }`):**
   - Letakkan satu objek `const GEOM = { ... }` di bagian paling atas `createScene` yang menyimpan seluruh dimensi nyata: tinggi total, radius, `baseY`, posisi dinding depan `+Z`, dinding belakang `-Z`, elevasi pijakan karakter (`cutawayRimY`, `floorY`), pusat mekanisme, lintasan komponen bergerak, dan jarak `explode`.
2. **Pemisahan Cutaway (`+Z` vs `-Z`):**
   - Dinding/casing depan (`+Z`) memakai `createCelMaterial({ ..., isCuttable: true })` dan didaftarkan ke array `cuttablePairs`.
   - Dinding belakang (`-Z`), rangka struktural belakang, dan detail padat yang tidak boleh hilang saat iris memakai `isCuttable: false`.
3. **Invarian Geometri & Material (Wajib):**
   - Semua `ExtrudeGeometry` wajib `bevelEnabled: false`.
   - Semua `THREE.LatheGeometry` wajib urutan titik profil **bawah-ke-atas (`-Y -> +Y`)** untuk kulit luar dan **atas-ke-bawah (`+Y -> -Y`)** untuk rongga dalam agar normal selalu menghadap keluar.
   - Semua dinding/casing tertutup tebal minimal **`>= 0.06`** (gunakan `gears.arcRing` / `gears.cylinderBore` bila cocok).
   - Semua lubang (`Shape.holes`) harus berjarak aman (`dist(c1, c2) > r1 + r2 + clearance`) agar bebas artefak triangulasi.
   - **DILARANG** memakai hex `#000000` / `#000` atau `#FFFFFF` / `#fff` (jaga rentang gelap `>= #343942` dan terang `<= #F1EFEA`).
   - Alat bantu/pin/casing netral yang tidak ikut diwarnai sistem memakai `system: 'neutral'`.
   - Fluida/cairan/gas **DILARANG** berupa bola `SphereGeometry` seragam; gunakan `TubeGeometry`/ribbon beraliran (`isFlow: true` + daftarkan ke `flowStreams`), tetesan `gears.teardropGeometry`, atau permukaan tergenang yang dikunci ke siklus kinematika nyata.
4. **Kinematika Deterministik & Anchor Dinamis:**
   - `update(t, clockPhase, state)` wajib **100% deterministik** terhadap `t`, `clockPhase`, dan `state.explode` (**DILARANG** `Math.random()` / `Date.now()`).
   - Semua `dynamicAnchors` (termasuk `floor_left`, `floor_right`, `cutaway_rim`, dan setiap anchor untuk `labels[]` / `followAnchor`) wajib berupa `THREE.Vector3` yang diperbarui ke posisi **world-space** di setiap panggilan `update()`.
   - Isi `metrics.baseY` (posisi lantai bayangan kontak) dan `metrics.live` (nilai numerik untuk setiap `gauges[].metricKey` bila ada gauge).
   - Jika memakai `vfx.createImpactBurst`, kembalikan hook opsional `afterCamera(t, camera)` agar billboard menghadap kamera.

---

## Tahap 2 — Tulis `projects/<SLUG>/director.json` dalam Sesi yang Sama

Tarik seluruh koordinat langsung dari `GEOM` / `scene.js` dan seluruh detik transisi langsung dari `timeline.txt`:

1. **Desain Visual, Staging 3D & Audio Unik per Episode (Jangan Seragam):**
   - Pilih `theme`, `background.style`, dan `audioTheme` dari [cheatsheet.md](./references/cheatsheet.md) yang paling cocok dengan nuansa topik episode (bukan selalu mengulang preset yang sama).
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
   - **JANGAN** tulis `subtitles`, `duration`, `fps`, `width`, `height`, atau `outline` di `director.json` (otomatis di-merge dari `blueprint.auto.json`). Hindari juga menimpa `subtitlesStyle` kecuali benar-benar perlu partial override kecil seperti `bottomPct`.
   - Isi `emphasisWords` dengan 6–14 kata kunci teknis/dramatis dari `timeline.txt` agar tersorot otomatis di subtitle.
   - Isi `gridAuditTimes` (9 titik, gunakan atau sesuaikan dari `SUGGESTED gridAuditTimes` di `timeline.txt` agar mencakup hook, dive-in, cutaway, klimaks mekanis, dan akhir).

---

## Tahap 3 — Validasi & Cetak Contact Sheet

Jalankan di terminal (selalu sertakan `<SLUG>` secara eksplisit):

```powershell
npm run check -- <SLUG>
```

- Jika `validate` melaporkan `[FAIL]`, perbaiki segera penyebabnya dan ulangi hingga **`RESULT: PASS`** dan `projects/<SLUG>/out/contact-sheet.png` berhasil tercetak.
- Periksa juga setiap `[WARN]` (mis. `offsetOpen` di luar Box3, `metrics.live` kosong, `screenHeightPct` di luar rentang, atau timestamp melebihi durasi) dan bereskan bila relevan.

---

## Tahap 4 — Audit Visual (`contact-sheet.png`)

Setelah `RESULT: PASS`, **WAJIB** baca `projects/<SLUG>/out/contact-sheet.png` menggunakan `read_file` dan periksa 9 panelnya:
- **Framing 9:16:** mekanisme tidak terpotong tepi kiri/kanan dan tidak tertutup subtitle bawah atau header atas.
- **Cutaway:** dinding depan `+Z` teriris rapi sehingga komponen internal bergerak jelas terlihat, tidak ada lubang tembus ke belakang yang janggal.
- **Karakter:** Leo dan Asker tidak melayang aneh, ukuran miniatur Leo proporsional, dan `peek_in` Asker tidak menabrak label/gauge.
- **Keterbacaan:** label callout, garis leader, gauge, dan warna sistem kontras jelas terhadap latar belakang.

Jika ada cacat visual yang mencolok, perbaiki di `scene.js` / `director.json`, jalankan ulang `npm run check -- <SLUG>`, dan verifikasi ulang `contact-sheet.png` sebelum menyatakan episode selesai.
