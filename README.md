# Animation Mechanism Pipeline (`D:\animation-mechanism`)

Pipeline produksi video animasi **9:16 (1080×1920, 24 fps)** berbasis *shared-engine* Three.js dengan gaya **cel-shading matte + own-colour outline**, **cutaway 3D deterministik**, **klip ilustratif PBR 3D (`realClips[]` + `clips.js`)**, dan **karakter 2D Cutout (Leo & Multi-Asker)**.

---

## Preview Visual (Contact Sheet 3×3)

| Episode 07 — Elevator Safety Brake *(Patokan Utama)* | Episode 02 — Gas Pump Nozzle |
| :---: | :---: |
| ![Episode 07 Elevator Safety Brake Contact Sheet](projects/07-elevator-safety-brake/out/contact-sheet.png) | ![Episode 02 Gas Pump Nozzle Contact Sheet](projects/02-gas-pump-nozzle/out/contact-sheet.png) |

<details>
<summary>Preview Episode Awal, Sandbox &amp; Character Pose Test</summary>

| Episode 01 — Click Pen Cam | Sandbox Test | Character Pose Test |
| :---: | :---: | :---: |
| ![Episode 01 Click Pen Cam Contact Sheet](projects/01-click-pen-cam/out/contact-sheet.png) | ![Sandbox Test Contact Sheet](projects/00-sandbox-test/out/contact-sheet.png) | ![Character Pose Test Contact Sheet](projects/00-character-pose-test/out/contact-sheet.png) |

</details>

---

## 1. Struktur Folder

```text
D:\animation-mechanism/
├── engine/                         # [READ-ONLY] Shared 3D engine & PBR clip stage
│   ├── film.js                     # Director deterministik 9:16 + Dev HUD speed preview
│   ├── cutoutRig.js                # Rig 2D Cutout (Leo + Asker, lip-sync, dive_in, drop_in, peek_out)
│   ├── overlay.js                  # HUD 1080×1920 (Hook, FIG, topCards, gauges, 3D leaders, subtitles)
│   ├── realClips.js                # Overlay klip video/gambar ("card", "split_top", exitStyle "tv_off")
│   ├── clipRunner.js & clipStage.html # Stage PBR Three.js + tekstur industrial prosedural untuk clips.js
│   ├── staging.js                  # Panggung kerja 3D & properti latar belakang -Z adaptif
│   ├── themes.js                   # 6 tema preset, lighting, color grading & 7 pola backdrop
│   ├── gears.js & vfx.js           # Builder CAD prosedural & 3D VFX (torque/force arrow, impact burst)
│   └── shaders/                    # celDyeHatch.js (3-tone cel + dye + cutaway hatch) & outlinePass.js
├── scripts/                        # [READ-ONLY] CLI pipeline & otomasi
│   ├── work.mjs                    # CLI utama (status, use, check, preview, render-one, render-batch)
│   ├── resolve_project.mjs         # Resolver slug/prefix & auto-compile blueprint.json
│   ├── init_batch.mjs              # Parser batch script.txt dari clipboard Windows
│   ├── prep.py                     # Transkrip faster-whisper, alignment speaker, envelope 24fps, timeline.txt
│   ├── validate.mjs                # Kompilasi blueprint.json + audit kontrak & Three.js headless (<1s)
│   ├── preview-grid.mjs            # Generator contact-sheet.png 3×3
│   ├── dev.mjs                     # Preview server lokal + endpoint /__api/save-speed-preset
│   ├── render.mjs                  # Renderer GPU CDP + FFmpeg (single-pass speed render)
│   ├── render_clip.mjs             # Renderer klip PBR 3D dari projects/<SLUG>/clips.js -> clips/*.mp4
│   ├── clip_cache.mjs              # Ekstraktor frame-cache JPEG 24 fps deterministik untuk realClips[]
│   ├── speedup.mjs                 # Post-render pitch-preserved speedup presets (snappy/reels/fast/turbo/shorts)
│   ├── generate_audio.py           # Synth SFX berlapis + score prosedural + exporter subtitles.srt
│   └── mix_audio.mjs               # Smart BGM Remixer + sidechain ducking + mastering -14.0 LUFS
├── assets/                         # [READ-ONLY] Sprite PNG Leo & Multi-Asker (asker_base, asker_female asker_male2)
├── projects/<SLUG>/                # Folder kerja per episode
│   ├── script.txt                  # Naskah TTS ([LEO | ...] / [ASKER | ...])
│   ├── audio.wav (atau dual)       # Voiceover hasil TTS
│   ├── bgm.mp3 (opsional)          # BGM kustom (otomatis terdeteksi & di-remix oleh mix_audio.mjs)
│   ├── blueprint.auto.json         # [AUTO] Dibuat oleh prep.py (durasi terkunci + subtitle)
│   ├── timeline.txt                # [AUTO] Ringkasan detik dialog, jeda & gridAuditTimes
│   ├── vo_envelope.json            # [AUTO] Amplop lip-sync 24 fps
│   ├── scene.js                    # [EDIT] Geometri 3D (const GEOM), kinematika, dynamicAnchors, metrics.live
│   ├── director.json               # [EDIT] Kamera, cutaway, dye, karakter, realClips, gauges, label, SFX, theme, postProcess
│   ├── clips.js (opsional)         # [EDIT] Definisi klip PBR 3D untuk hook/proof -> dirender ke clips/*.mp4
│   ├── clips/ (opsional)           # Video/gambar sumber untuk realClips[]
│   ├── blueprint.json              # [AUTO] Hasil kompilasi blueprint.auto.json + director.json
│   └── out/
│       ├── contact-sheet.png       # 3×3 audit visual 9 frame
│       ├── master.wav              # Audio ter-mastering -14.0 LUFS
│       ├── subtitles.srt           # Subtitle ekspor SRT
│       └── <SLUG>[_<preset>].mp4   # Video final 1080×1920
├── .agents/skills/build-episode/   # Skill & cheatsheet otomatis untuk Antigravity
├── GEMINI.md                       # Aturan workspace otomatis (read-only guard & routing skill)
├── RULES.md                        # Kontrak kerja dasar workspace
├── DIRECTOR_SCHEMA.json            # Skema referensi director.json
└── BLUEPRINT_SCHEMA.json           # Referensi struktur hasil kompilasi blueprint.json
```

---

## 2. Fitur Utama Shared Engine

- **6 Tema Preset, 4-Pass Outline & Color Grading (`engine/themes.js`, `engine/shaders/outlinePass.js`):**
  - 4 tema terang (`editorial_cream`, `drafting_paper`, `ceramic_studio`, `outdoor_sage`) dan 2 tema gelap (`workshop_slate`, `blueprint_dark`).
  - Pipeline 4-pass dengan 2× supersampled own-colour outline, 4×4 Cubic B-Spline resolve, 24-step FXAA, Contrast-Adaptive Micro-Sharpen (CAS), dan studio color grading.
  - Latar dilengkapi *studio key-light halo*, *horizon shading*, paralaks kamera, 7 gaya pola (`radial_studio`, `drafting_grid`, `dot_matrix`, `blueprint_grid`, `tile_grid`, `diagonal_stripes`, `solid`), serta **Bingkai Teknis Studio (`#studio-frame`)** (`background.frame: true/false`).
- **Klip Ilustratif PBR 3D & Real-Clips Overlay (`engine/clipRunner.js`, `engine/realClips.js`, `scripts/render_clip.mjs`, `scripts/clip_cache.mjs`):**
  - Setiap episode dapat menyertakan `clips.js` untuk merender klip PBR Three.js bertekstur industrial prosedural (tanpa artefak AI generatif) ke `clips/*.mp4` lewat `npm run render-clip -- --project=<SLUG>`.
  - `clip_cache.mjs` mengekstrak klip ke frame-cache JPEG 24 fps agar 100% frame-exact di headless render, mendukung layout `"card"` (hook pembuka) maupun `"split_top"` (bukti paruh atas sinkron 3D cutaway), lengkap dengan animasi keluar `exitStyle: "tv_off"` bergaya CRT.
- **Karakter 2D Cutout Multi-Asker (`engine/cutoutRig.js`):**
  - Mendukung Leo + pilihan avatar Asker lewat `characters.askerId` (`asker_base`, `asker_female`, `asker_male2`) dan tint opsional `askerHueDeg`.
  - Mode gerakan lengkap: `normal`, `miniature` (tinggi layar terkunci `16–20%H`), `dive_in`, `drop_in`, `peek_out`, dan `peek_in` sudut 2D dengan lip-sync 4 mulut & *talk bounce* dari `vo_envelope.json`.
- **Live Mechanical Telemetry Gauges & Upper Story HUD (`engine/overlay.js`):**
  - `gauges[]` (`dial`, `bar`, `counter`) membaca nilai real-time dari `scene.js` (`metrics.live[metricKey]`) dan otomatis menghindar dari `peek_in` Asker maupun panel `split_top`.
  - `topCards[]` (`question`, `fact`, `legend`, `steps`) + 8 ikon SVG bawaan dan auto-SFX (`card_pop`, `card_stamp`, `card_legend`, `step_tick`) mengisi ruang atas pada *wide shot* pembuka.
- **Staging 3D & Properti Kontekstual Otomatis (`engine/staging.js`):**
  - Membangun panggung kerja 3D + properti latar belakang di `-Z` sesuai topik/tema (`gas_station`, `workshop_bench`, `drafting_desk`, `blueprint_rig`, `ceramic_plumbing`, `outdoor_cargo`, atau `none`), dengan auto-deteksi alas kustom agar tidak z-fighting.
- **Smart BGM Remixer & Broadcast Leveling (`scripts/mix_audio.mjs`, `scripts/generate_audio.py`):**
  - Mendukung BGM prosedural (`audioTheme`) maupun BGM kustom (`bgm.mp3`/`.wav`/`.m4a` atau `bgm.file`) dengan `mode`: `"auto"`, `"custom"`, `"procedural"`, atau `"blend"`.
  - Pre-normalisasi BGM ke `-24 LUFS`, high-pass 45 Hz, *EQ presence carve* `2.2 kHz` untuk vokal, *sidechain ducking* dinamis di bawah VO + SFX (`bgm.sfxGain`), `silenceDrops`, serta mastering final `-14.0 LUFS` (`TP <= -1.0 dB`).
- **Single-Pass Speed Render & Interactive Speed Preview (`scripts/render.mjs`, `scripts/speedup.mjs`, `scripts/dev.mjs`):**
  - Preset kecepatan *pitch-preserved*: `none` (1.00×), `snappy` (1.08×), `reels` (1.15×), `fast` (1.20×), `turbo` (1.25×), dan `shorts` (auto-fit `≤ 58.5s`).
  - Dapat dicoba langsung saat `npm run preview` lalu disimpan ke `director.json` (`postProcess.speedPreset`) dengan tombol **Save**; `render.mjs` langsung merender pada kecepatan terpilih dalam **1 pass** tanpa re-encode ganda.

---

## 3. Alur Produksi Episode (End-to-End)

### Langkah 1 — Buat Folder Episode & Naskah
Salin batch naskah ke clipboard lalu jalankan:
```powershell
npm run init-batch
```
*(Opsi: `-- --dry-run`, `-- --force`, atau `-- --file=batch.txt`.)*

### Langkah 2 — Masukkan Audio VO (dan BGM Opsional) & Jalankan Prep
Taruh file audio hasil TTS (`audio.wav` / `.mp3` atau dual-stem `audio_leo.wav` + `audio_asker.wav`) serta opsional `bgm.mp3` di `projects/<SLUG>/`, lalu jalankan:
```powershell
npm run prep
```
`prep.py` mentranskrip (faster-whisper), menyelaraskan speaker dari `script.txt`, serta membuat `timestamps.json`, `vo_envelope.json`, `blueprint.auto.json`, dan `timeline.txt`.

### Langkah 3 — Bangun Episode di Antigravity (Cukup 1 Baris!)
Karena workspace ini dilengkapi `GEMINI.md` dan skill `build-episode`, cukup ketik:
```text
Bangun episode 07-elevator-safety-brake
```
atau pakai prefix angkanya:
```text
Bangun episode 07
```
*(Opsional tambah arahan kreatif, mis: `Bangun episode 07, pakai theme drafting_paper dengan hook clip PBR.`)*

AI akan otomatis:
1. Mengunci proyek target (`npm run use <SLUG>`).
2. Membaca 3 file referensi ringan (`timeline.txt`, `DIRECTOR_SCHEMA.json`, dan `cheatsheet.md`).
3. Membangun `scene.js` (dengan `const GEOM`), opsional `clips.js` (+ render `clips/*.mp4` via `scripts/render_clip.mjs`), lalu `director.json` dalam sesi yang sama.
4. Menjalankan `npm run check -- <SLUG>` hingga `RESULT: PASS`.
5. Membuka dan mengaudit visual `projects/<SLUG>/out/contact-sheet.png` sebelum selesai.

### Langkah 4 — Preview Interaktif, Pilih Speed Preset & Render Final
```powershell
# (Opsional bila memakai clips.js) Render klip PBR 3D ke projects/<SLUG>/clips/*.mp4
npm run render-clip -- --project=07-elevator-safety-brake

# Preview di browser (validate -> mix audio -> dev server + speed preset tester & Save)
npm run preview -- 07

# Render cepat (output *_preview.mp4)
npm run render-one -- 07 --fast

# Render produksi full quality (single-pass mengikuti postProcess.speedPreset di director.json)
npm run render-one -- 07

# Override preset kecepatan langsung dari CLI saat render
npm run render-one -- 07 --preset=shorts

# Atau percepat video MP4 yang sudah terlanjur dirender 1.0x
npm run speedup -- 07 --preset=reels

# Render massal semua episode produksi yang belum up-to-date
npm run render-batch
```

---

## 4. Daftar Lengkap Perintah CLI

| Perintah | Fungsi |
| :--- | :--- |
| `npm run status` | Tampilkan dashboard status seluruh episode di `projects/` |
| `npm run use <SLUG>` | Kunci proyek aktif di `.active-project` (mendukung prefix, mis. `07`) |
| `npm run init-batch` | Buat folder episode + `script.txt` dari clipboard Windows |
| `npm run prep` | Transkrip VO & generate `timeline.txt`, `vo_envelope.json`, `blueprint.auto.json` (`-- --project=<SLUG>`, `-- --force`, `-- --cpu`, `-- --model=small`) |
| `npm run render-clip -- --project=<SLUG>` | Render klip PBR 3D dari `projects/<SLUG>/clips.js` ke `projects/<SLUG>/clips/*.mp4` (opsional `--clip=<id>`) |
| `npm run check -- <SLUG>` | Jalankan `validate` (kompilasi `blueprint.json` + audit Three.js headless) lalu cetak `out/contact-sheet.png` |
| `npm run preview -- <SLUG>` | Jalankan `validate` → `mix_audio` → buka dev preview interaktif (termasuk speed preset & tombol Save) |
| `npm run render-one -- <SLUG>` | Validasi & render 1 episode (`-- --fast`, `-- --png`, `-- --no-subtitles`, `-- --cpu`, `-- --fps=24`, `-- --preset=snappy\|reels\|shorts`, `-- --speed=1.15`, `-- --target-sec=58`, `-- --replace`, `-- --no-speedup`) |
| `npm run render-batch` | Render otomatis seluruh episode produksi (`-- --fast`, `-- --force`, plus flag speed yang sama) |
| `npm run speedup -- <SLUG> [preset\|speed]` | Post-render speedup FFmpeg *pitch-preserved* pada MP4 yang sudah ada (`-- --list`, `-- --preset=reels\|shorts`, `-- --speed=1.18`, `-- --target-sec=55`, `-- --replace`) |
| `npm run validate -- --project=<SLUG>` | Validasi & kompilasi `blueprint.json` saja (< 1 detik) |
| `npm run grid -- --project=<SLUG>` | Cetak `out/contact-sheet.png` saja |
| `npm run mix -- --project=<SLUG>` | Generate SFX/score prosedural + remix BGM kustom (opsional `--bgm=<file>`, `--bgm-mode=blend`, `--bgm-db=-2`) + mastering `-14 LUFS` ke `out/master.wav` |

---

## 5. Pemeliharaan Kustomisasi AI
- **`GEMINI.md`** — Aturan *always-on* untuk memproteksi folder read-only dan memicu skill `build-episode`.
- **`RULES.md`** — Kontrak dasar workspace dan struktur ekspor `scene.js`.
- **`.agents/skills/build-episode/SKILL.md`** — Prosedur standar pembangunan episode (`scene.js` + opsional `clips.js` + `director.json`) + audit visual.
- **`.agents/skills/build-episode/references/cheatsheet.md`** — Katalog API `createCelMaterial`, `gears.js`, `vfx.js`, `clipRunner.js` PBR helpers, daftar pose PNG & avatar Asker, `theme`, `audioTheme`, `bgm`, `sfx`, `realClips`, dan `postProcess`. Perbarui file ini hanya jika kamu menambah aset pose baru di `assets/` atau mengubah preset/helper di `engine/`.
