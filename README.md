# Animation Mechanism Pipeline (`D:\animation-mechanism`)

Pipeline produksi video animasi **9:16 (1080×1920, 24 fps)** berbasis *shared-engine* Three.js dengan gaya **cel-shading matte + own-colour outline**, **cutaway 3D deterministik**, dan **karakter 2D Cutout (Leo & Asker)**.

---

## Preview Visual (Contact Sheet 3×3)

| Episode 01 — Click Pen Cam | Episode 02 — Gas Pump Nozzle |
| :---: | :---: |
| ![Episode 01 Click Pen Cam Contact Sheet](projects/01-click-pen-cam/out/contact-sheet.png) | ![Episode 02 Gas Pump Nozzle Contact Sheet](projects/02-gas-pump-nozzle/out/contact-sheet.png) |

<details>
<summary>Preview Sandbox &amp; Character Pose Test</summary>

| Sandbox Test | Character Pose Test |
| :---: | :---: |
| ![Sandbox Test Contact Sheet](projects/00-sandbox-test/out/contact-sheet.png) | ![Character Pose Test Contact Sheet](projects/00-character-pose-test/out/contact-sheet.png) |

</details>

---

## 1. Struktur Folder

```text
D:\animation-mechanism/
├── engine/                       # [READ-ONLY] Shared 3D engine (film.js, staging.js, gears.js, vfx.js, themes.js, cutoutRig.js, overlay.js, shaders/)
├── scripts/                      # [READ-ONLY] CLI pipeline (work.mjs, prep.py, validate.mjs, preview-grid.mjs, render.mjs, generate_audio.py, mix_audio.mjs)
├── assets/                       # [READ-ONLY] Sprite PNG karakter Leo & Asker
├── projects/<SLUG>/              # Folder kerja per episode
│   ├── script.txt                # Naskah TTS ([LEO | ...] / [ASKER | ...])
│   ├── audio.wav (atau dual)     # Voiceover hasil TTS
│   ├── blueprint.auto.json       # [AUTO] Dibuat oleh prep.py (durasi terkunci + subtitle)
│   ├── timeline.txt              # [AUTO] Ringkasan detik dialog, jeda & gridAuditTimes
│   ├── vo_envelope.json          # [AUTO] Amplop lip-sync 24 fps
│   ├── scene.js                  # [EDIT] Geometri 3D (const GEOM), kinematika, dynamicAnchors
│   ├── director.json             # [EDIT] Kamera, cutaway, dye, karakter, label, SFX, theme
│   ├── blueprint.json            # [AUTO] Hasil kompilasi blueprint.auto.json + director.json
│   └── out/
│       ├── contact-sheet.png     # 3×3 audit visual 9 frame
│       ├── master.wav            # Audio ter-mastering -14 LUFS
│       └── <SLUG>.mp4            # Video final 1080×1920
├── .agents/skills/build-episode/ # Skill & cheatsheet otomatis untuk Antigravity
├── GEMINI.md                     # Aturan workspace otomatis (read-only guard & routing skill)
├── RULES.md                      # Kontrak dasar workspace
└── DIRECTOR_SCHEMA.json          # Skema referensi director.json
```

---

## 2. Fitur Utama Shared Engine

- **6 Tema Preset & Shader Latar Berdimensi (`engine/themes.js`, `engine/shaders/outlinePass.js`):**
  - 4 tema terang (`editorial_cream`, `drafting_paper`, `ceramic_studio`, `outdoor_sage`) dan 2 tema gelap (`workshop_slate`, `blueprint_dark`).
  - Latar dilengkapi *studio key-light halo* terkalibrasi, *horizon shading*, paralaks kamera, serta 7 gaya pola (`radial_studio`, `drafting_grid`, `dot_matrix`, `blueprint_grid`, `tile_grid`, `diagonal_stripes`, `solid`).
  - **Bingkai Teknis Studio (`#studio-frame`):** 4 *corner registration brackets*, *outer scale ticks*, dan micro-footer tema (otomatis mengikuti `uiStyle`, dapat dimatikan via `background.frame: false`).
- **Staging 3D & Properti Kontekstual Otomatis (`engine/staging.js`):**
  - Otomatis membangun panggung kerja 3D + properti latar belakang di `-Z` sesuai **topik/tema episode** (`gas_station`, `workshop_bench`, `drafting_desk`, `blueprint_rig`, `ceramic_plumbing`, `outdoor_cargo`, atau `none`), mengukur `Box3` & pijakan karakter secara otomatis, dan mendeteksi alas kustom agar tidak tumpang-tindih.
- **Upper Story HUD `topCards[]` + Auto-SFX (`engine/overlay.js`, `scripts/generate_audio.py`):**
  - Kartu informasi *time-windowed* (`question`, `fact`, `legend`, `steps`) + 8 ikon SVG bawaan untuk mengisi ruang kosong atas pada *wide shot* pembuka, dengan *auto-collision guard* terhadap `hookBeat`, `comparisons`, dan `peek_in`.
  - Otomatis memicu SFX UI/mekanis (`card_pop`, `card_stamp`, `card_legend`, `step_tick`) di `generate_audio.py` (dapat di-override via `sfx` / `sfxFile` / `sfxGain` atau dimatikan lewat `sfx: "none"`).
- **Smart BGM Remixer & Broadcast Leveling (`scripts/mix_audio.mjs`):**
  - **Default otomatis prosedural** (`audioTheme` dari `generate_audio.py`), tetapi jika kamu menaruh `bgm.mp3`/`.wav`/`.m4a` (`custom_bgm.*`) di `projects/<SLUG>/` atau mencantumkan `bgm.file` di `director.json` / `--bgm=...`, mixer otomatis me-remix-nya (`mode`: `"auto"`, `"custom"`, `"procedural"`, atau `"blend"` untuk menggabungkan BGM kustom + tekstur prosedural).
  - **Kontrol rendah-tinggi suara otomatis:** pre-normalisasi BGM ke `-24 LUFS` (mencegah lagu MP3 keras menenggelamkan VO), *loop/trim* mulus sesuai durasi, *EQ presence carve* di `2.2 kHz` agar vokal jernih, *sidechain ducking* dinamis di bawah VO + SFX besar, *silenceDrops* dramatis, serta mastering final `-14.0 LUFS` (`TP <= -1.0 dB`).

---

## 3. Alur Produksi Episode (End-to-End)

### Langkah 1 — Buat Folder Episode & Naskah
Salin batch naskah ke clipboard lalu jalankan:
```powershell
npm run init-batch
```
*(Bisa tambah `-- --dry-run`, `-- --force`, atau `-- --file=batch.txt`.)*

### Langkah 2 — Masukkan Audio VO & Jalankan Prep
Taruh file audio hasil TTS (`audio.wav` / `.mp3` atau dual-stem `audio_leo.wav` + `audio_asker.wav`) di `projects/<SLUG>/`, lalu jalankan:
```powershell
npm run prep
```
`prep.py` otomatis mentranskrip (faster-whisper), menyelaraskan speaker dari `script.txt`, serta membuat `vo_envelope.json`, `blueprint.auto.json`, dan `timeline.txt`.

### Langkah 3 — Bangun Episode di Antigravity (Cukup 1 Baris!)
Karena workspace ini sudah dilengkapi `GEMINI.md` dan skill `build-episode`, kamu **tidak perlu** menulis prompt panjang lagi. Cukup ketik:
```text
Bangun episode 02-gas-pump-nozzle
```
atau cukup pakai prefix angkanya:
```text
Bangun episode 02
```
*(Opsional tambah arahan kreatif, mis: `Bangun episode 02, pakai theme workshop_slate dan fokus di katup venturi.`)*

AI akan otomatis:
1. Mengunci proyek target (`npm run use <SLUG>`).
2. Membaca hanya 3 file ringan (`timeline.txt`, `DIRECTOR_SCHEMA.json`, dan `cheatsheet.md`).
3. Membangun `scene.js` (dengan `const GEOM`) lalu `director.json` dalam konteks yang sama.
4. Menjalankan `npm run check -- <SLUG>` hingga `RESULT: PASS`.
5. Membuka dan mengaudit visual `projects/<SLUG>/out/contact-sheet.png` sebelum selesai.

### Langkah 4 — Preview Interaktif & Render Final
```powershell
# Preview di browser (validate -> mix audio -> dev server)
npm run preview -- 02

# Render cepat (ss=1.0, output *_preview.mp4)
npm run render-one -- 02 --fast

# Render produksi full quality (ss=2.0, 24 fps, NVENC/H.264 + audio -14 LUFS)
npm run render-one -- 02

# Render massal semua episode yang siap dan belum up-to-date
npm run render-batch
```

---

## 4. Daftar Lengkap Perintah CLI

| Perintah | Fungsi |
| :--- | :--- |
| `npm run status` | Tampilkan dashboard status seluruh episode di `projects/` |
| `npm run use <SLUG>` | Kunci proyek aktif di `.active-project` (mendukung prefix, mis. `02`) |
| `npm run init-batch` | Buat folder episode + `script.txt` dari clipboard Windows |
| `npm run prep` | Transkrip VO & generate `timeline.txt`, `vo_envelope.json`, `blueprint.auto.json` (`-- --project=<SLUG>`, `-- --force`, `-- --cpu`) |
| `npm run check -- <SLUG>` | Jalankan `validate` (kompilasi `blueprint.json` + audit Three.js headless) lalu cetak `out/contact-sheet.png` |
| `npm run preview -- <SLUG>` | Jalankan `validate` → `mix_audio` → buka dev preview interaktif di browser |
| `npm run render-one -- <SLUG>` | Validasi & render 1 episode (`-- --fast`, `-- --png`, `-- --no-subtitles`, `-- --cpu`, `-- --fps=24`) |
| `npm run render-batch` | Render otomatis seluruh episode produksi (`-- --fast`, `-- --force`) |
| `npm run validate -- --project=<SLUG>` | Validasi & kompilasi `blueprint.json` saja (< 1 detik) |
| `npm run grid -- --project=<SLUG>` | Cetak `out/contact-sheet.png` saja |
| `npm run mix -- --project=<SLUG>` | Generate SFX/score prosedural + remix BGM kustom (opsional `--bgm=<file>`, `--bgm-mode=blend`, `--bgm-db=-2`) + mastering `-14 LUFS` ke `out/master.wav` |

---

## 5. Pemeliharaan Kustomisasi AI
- **`GEMINI.md`** — Aturan *always-on* untuk memproteksi folder read-only dan memicu skill `build-episode`.
- **`.agents/skills/build-episode/SKILL.md`** — Prosedur standar pembangunan episode + audit visual.
- **`.agents/skills/build-episode/references/cheatsheet.md`** — Katalog API `createCelMaterial`, `gears.js`, `vfx.js`, daftar pose PNG, `theme`, `audioTheme`, dan `sfx`. Perbarui file ini hanya jika kamu menambah aset pose baru di `assets/` atau mengubah preset/helper di `engine/`.
