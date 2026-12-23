# Animation Mechanism Pipeline (`D:\animation-mechanism`)

Pipeline produksi video animasi **9:16 (1080×1920, 24 fps)** berbasis *shared-engine* Three.js dengan gaya **cel-shading matte + own-colour outline**, **cutaway 3D deterministik**, **klip ilustratif PBR 3D (`realClips[]` + `clips.js`)**, dan **karakter 2D Cutout (Leo & Multi-Asker)**.

---

## Preview Visual (Contact Sheet 3×3)

| Episode 07 — Elevator Safety Brake *(Patokan Utama)* | Episode 02 — Gas Pump Nozzle |
| :---: | :---: |
| ![Episode 07 Elevator Safety Brake Contact Sheet](projects/07-elevator-safety-brake/out/contact-sheet.png) | ![Episode 02 Gas Pump Nozzle Contact Sheet](projects/02-gas-pump-nozzle/out/contact-sheet.png) |

<details>
<summary>Preview Episode Awal, Sandbox &amp; Character Pose Test</summary>

| Episode 04 — Torque Wrench Click | Episode 01 — Click Pen Cam | Sandbox Test | Character Pose Test |
| :---: | :---: | :---: | :---: |
| ![Episode 04 Torque Wrench Click Contact Sheet](projects/04-torque-wrench-click/out/contact-sheet.png) | ![Episode 01 Click Pen Cam Contact Sheet](projects/01-click-pen-cam/out/contact-sheet.png) | ![Sandbox Test Contact Sheet](projects/00-sandbox-test/out/contact-sheet.png) | ![Character Pose Test Contact Sheet](projects/00-character-pose-test/out/contact-sheet.png) |

</details>

---

## 1. Struktur Folder

```text
D:\animation-mechanism/
├── engine/                         # [READ-ONLY] Shared 3D engine & PBR clip stage
│   ├── film.js                     # Director deterministik 9:16 + Dev HUD speed preview & Safe-Zone (S)
│   ├── cutoutRig.js                # Rig 2D Cutout (Leo + Asker, lip-sync, dive_in, drop_in, peek_out)
│   ├── overlay.js                  # HUD 1080×1920 (Hook, FIG, topCards, gauges, cached 3D leaders, subtitles)
│   ├── realClips.js                # Overlay klip video/gambar ("card", "split_top", exitStyle "tv_off")
│   ├── clipRunner.js & clipStage.html # Stage PBR Three.js + lighting/material/sparks preset untuk clips.js
│   ├── staging.js                  # Panggung kerja 3D & properti latar belakang -Z adaptif
│   ├── themes.js                   # 6 tema preset, lighting, color grading & 7 pola backdrop
│   ├── gears.js & vfx.js           # Builder CAD prosedural (coilSpring, hexBolt, cutawayShellPair) & 3D VFX
│   └── shaders/                    # celDyeHatch.js (3-tone cel + dye + cutaway hatch) & outlinePass.js
├── scripts/                        # [READ-ONLY] CLI pipeline & otomasi
│   ├── work.mjs                    # CLI utama (status + DUR/CLIPS/STALE/META, use, check, preview, render-one/batch)
│   ├── resolve_project.mjs         # Resolver slug/prefix, path Opsi A (+ fallback legacy) & auto-compile .build/blueprint.json
│   ├── init_batch.mjs              # Parser batch input/script.txt (~135 WPM check) + draft awal out/youtube-metadata.txt
│   ├── scaffold.mjs                # Auto-generator kerangka director.json sinkron dari .build/blueprint.auto.json & timeline.txt
│   ├── prep.py                     # Transkrip faster-whisper -> .build/*, baseline out/subtitles.srt, input/song-credit.txt & youtube-metadata.txt
│   ├── validate.mjs                # Kompilasi .build/blueprint.json, cek kredit BGM, Shorts Safe-Zone & audit Three.js headless (<1s)
│   ├── preview-grid.mjs            # Generator contact-sheet.png 3×3
│   ├── dev.mjs                     # Preview server lokal + endpoint /__api/save-speed-preset
│   ├── render.mjs                  # Renderer GPU CDP + FFmpeg (parallel --workers=N, single-pass speed, synced .srt, --hq)
│   ├── render_clip.mjs             # Renderer klip PBR 3D GPU dari clips.js -> clips/*.mp4 + direct out/.clip_cache/
│   ├── clip_cache.mjs              # Frame-cache JPEG 24 fps deterministik (stem-keyed, skip jika sudah direct-cached)
│   ├── speedup.mjs                 # Post-render pitch-preserved speedup, cache probeEncoder() & sync .srt
│   ├── youtube_meta.mjs            # Generator out/youtube-metadata.txt, cek kredit BGM Unicode-safe & sync .srt
│   ├── clean.mjs                   # Pembersih file intermediate (out/stems/*.wav, out/.clip_cache/, *_preview.*)
│   ├── migrate_layout.mjs          # Migrasi otomatis folder proyek legacy (flat) ke struktur Opsi A
│   ├── generate_audio.py           # Synth SFX berlapis (vectorized NumPy, --skip-sfx/--skip-score) + score prosedural
│   └── mix_audio.mjs               # Smart BGM/SFX Remixer (mtime cache, skip unused synth) + ducking + mastering -14.0 LUFS
├── assets/                         # [READ-ONLY] Sprite PNG Leo & Multi-Asker + self-hosted fonts/ (Inter & IBM Plex Mono)
├── projects/<SLUG>/                # Folder kerja per episode (struktur Opsi A)
│   ├── input/                      # Input manual per episode
│   │   ├── script.txt              # Naskah TTS ([LEO | ...] / [ASKER | ...])
│   │   ├── audio.wav (atau dual)   # Voiceover hasil TTS (audio_leo.* + audio_asker.* juga didukung)
│   │   ├── bgm.* (opsional)        # BGM kustom (otomatis terdeteksi & di-remix oleh mix_audio.mjs)
│   │   ├── sfx.* (opsional)        # Track SFX penuh kustom (menggantikan/memadukan stem SFX)
│   │   ├── song-credit.txt         # Kredit lagu (auto-probe dari tag ID3 bgm.* bila belum ada)
│   │   └── segments.json (opsional)# Timestamp pembicara eksak dari app TTS kustom
│   ├── .build/                     # [AUTO] File mesin (jangan diedit manual)
│   │   ├── blueprint.auto.json     # Durasi terkunci + subtitle chunks hasil prep.py
│   │   ├── blueprint.json          # Hasil kompilasi .build/blueprint.auto.json + director.json
│   │   ├── timestamps.json         # Timestamp per kata hasil alignment
│   │   ├── vo_envelope.json        # Amplop lip-sync 24 fps
│   │   └── timeline.txt            # Ringkasan detik dialog, jeda & gridAuditTimes
│   ├── clips/ (opsional)           # Video/gambar sumber untuk realClips[] (hook_*.mp4, proof_*.mp4)
│   ├── scene.js                    # [EDIT] Geometri 3D (const GEOM), kinematika, dynamicAnchors, metrics.live
│   ├── director.json               # [EDIT] Kamera, cutaway, dye, karakter, realClips, gauges, label, SFX, theme, postProcess
│   ├── clips.js (opsional)         # [EDIT] Definisi klip PBR 3D untuk hook/proof -> dirender ke clips/*.mp4
│   └── out/                        # Paket output & siap upload YouTube
│       ├── contact-sheet.png       # 3×3 audit visual 9 frame
│       ├── master.wav              # Audio ter-mastering -14.0 LUFS
│       ├── subtitles.srt           # Subtitle SRT (baseline 1.0× dari prep, otomatis disinkronkan saat render/speedup)
│       ├── youtube-metadata.txt    # Draft/final metadata YouTube Studio (siap copy-paste)
│       ├── stems/                  # Stem audio (sfx.wav, score.wav, bgm_prepared.wav)
│       ├── <SLUG>[_<preset>].mp4   # Video final 1080×1920
│       └── <SLUG>[_<preset>].srt   # Subtitle SRT sinkron sesuai kecepatan MP4
├── .agents/skills/build-episode/   # Skill & cheatsheet otomatis untuk Antigravity
├── GEMINI.md                       # Aturan workspace otomatis (read-only guard & routing skill)
├── RULES.md                        # Kontrak kerja dasar workspace
├── DIRECTOR_SCHEMA.json            # Skema referensi director.json
└── BLUEPRINT_SCHEMA.json           # Referensi struktur hasil kompilasi blueprint.json
```

> **Catatan kompatibilitas:** Folder proyek lama (*flat*) tetap didukung melalui *fallback* otomatis di `scripts/resolve_project.mjs` dan `engine/film.js`, serta bisa dimigrasikan kapan saja dengan `npm run migrate-layout`.

---

## 2. Fitur Utama Shared Engine

- **6 Tema Preset, 4-Pass Outline & Color Grading (`engine/themes.js`, `engine/shaders/outlinePass.js`):**
  - 4 tema terang (`editorial_cream`, `drafting_paper`, `ceramic_studio`, `outdoor_sage`) dan 2 tema gelap (`workshop_slate`, `blueprint_dark`).
  - Pipeline 4-pass dengan 2× supersampled own-colour outline, 4×4 Cubic B-Spline resolve, 24-step FXAA, Contrast-Adaptive Micro-Sharpen (CAS), dan studio color grading.
  - Latar dilengkapi *studio key-light halo*, *horizon shading*, paralaks kamera, 7 gaya pola (`radial_studio`, `drafting_grid`, `dot_matrix`, `blueprint_grid`, `tile_grid`, `diagonal_stripes`, `solid`), serta **Bingkai Teknis Studio (`#studio-frame`)** (`background.frame: true/false`).
- **Klip Ilustratif PBR 3D, Zero Double-Encode & Real-Clips Overlay (`engine/clipRunner.js`, `engine/realClips.js`, `scripts/render_clip.mjs`, `scripts/clip_cache.mjs`):**
  - Setiap episode dapat menyertakan `clips.js` dengan preset PBR siap pakai (`pbr.setupLighting`, `pbr.createStandardMaterials`, `pbr.createSparks`, `pbr.addHexBolt`, `pbr.projectToScreen`) untuk merender klip ke `clips/*.mp4` lewat encoder GPU (`probeEncoder()`), sambil **langsung menulis frame-cache JPEG ke `out/.clip_cache/<stem>/`** agar bebas double-encode FFmpeg.
  - `check`, `render-one`, dan `render-batch` otomatis menjalankan `render_clip.mjs` bila `clips.js` lebih baru dari `clips/*.mp4` (dapat dilewati lewat `--no-clips`). Mendukung layout `"card"` maupun `"split_top"` serta transisi `exitStyle: "tv_off"`.
- **Karakter 2D Cutout Multi-Asker (`engine/cutoutRig.js`):**
  - Mendukung Leo + pilihan avatar Asker lewat `characters.askerId` (`asker_base`, `asker_female`, `asker_male2`) dan tint opsional `askerHueDeg`.
  - Mode gerakan lengkap: `normal`, `miniature` (tinggi layar terkunci `16–20%H`), `dive_in`, `drop_in`, `peek_out`, dan `peek_in` sudut 2D dengan lip-sync 4 mulut & *talk bounce* dari `vo_envelope.json`.
- **Self-Hosted Offline Fonts, Live Gauges, Shorts Safe-Zone & Zero-Reflow HUD (`engine/overlay.js`, `assets/fonts/`):**
  - `Inter` & `IBM Plex Mono` di-host lokal (`assets/fonts/fonts.css`) sehingga render Playwright 100% offline-deterministic, dengan caching dimensi `.part-label` (bebas layout reflow per frame) dan auto-wrapping untuk judul panjang.
  - Tombol **`Safe-Zone (S)`** di preview menampilkan batas tombol kanan YouTube Shorts (`x > 890`, `y: 920–1620`) & zona bawah (`y > 1520`) — otomatis tersembunyi saat `?render=1` — dilengkapi peringatan otomatis di `validate.mjs`.
  - `gauges[]` (`dial`, `bar`, `counter`) dan `topCards[]` (`question`, `fact`, `legend`, `steps`) otomatis menghindar dari `peek_in` Asker maupun panel `split_top`.
- **Staging 3D & Mechanical Builder Kit (`engine/staging.js`, `engine/gears.js`):**
  - Membangun panggung kerja 3D + properti latar belakang di `-Z` sesuai topik/tema, dilengkapi helper reusable `gears.coilSpring`, `gears.hexBolt`, `gears.cutawayShellPair` (`+Z` cuttable / `-Z` solid), serta `ctx.math` & `ctx.addMesh` di `scene.js`.
- **Smart BGM/SFX Remixer, Mtime Cache & Broadcast Leveling (`scripts/mix_audio.mjs`, `scripts/generate_audio.py`):**
  - Mendukung BGM/SFX prosedural maupun kustom di `input/` (`input/bgm.*`, `input/sfx.wav`) dengan `mode`: `"auto"`, `"custom"`, `"procedural"`, atau `"blend"`.
  - Otomatis melewati sintesis stem yang tidak terpakai (`--skip-sfx` / `--skip-score`) serta melewati mastering bila `out/master.wav` sudah *up-to-date* (override dengan `--force`).
  - Pre-normalisasi BGM ke `-24 LUFS`, *EQ presence carve* `2.2 kHz`, *sidechain ducking* 3-tier, `silenceDrops`, mastering final `-14.0 LUFS` (`TP <= -1.0 dB`), serta verifikasi otomatis `input/bgm.*` vs `input/song-credit.txt`.
- **Parallel Multi-Worker Render, Single-Pass Speed & Synced Subtitles (`scripts/render.mjs`, `scripts/speedup.mjs`, `scripts/dev.mjs`):**
  - Mendukung render paralel multi-worker (`--workers=N`, default `2` untuk produksi non-fast `>= 120` frame) dengan concat lossless `-c:v copy`, cache deteksi encoder GPU (`.cache/encoder.json`), dan profil bitrate hemat YouTube-ready (`-cq 21 -maxrate 8M`; pakai `--hq` bila butuh bitrate arsip tinggi).
  - Preset kecepatan *pitch-preserved*: `none` (1.00×), `snappy` (1.08×), `reels` (1.15×), `fast` (1.20×), `turbo` (1.25×), dan `shorts` (auto-fit `≤ 58.5s`), dapat dicoba & disimpan langsung dari Dev HUD, dengan `.srt` otomatis disinkronkan dari `.build/blueprint.json` kanonik 1.0×.
- **Paket Upload YouTube Studio Otomatis (`scripts/youtube_meta.mjs`):**
  - Otomatis menghasilkan `out/youtube-metadata.txt` siap copy-paste sejak `init-batch`, diperbarui saat `prep`, `render`, dan `speedup` — berisi 3 opsi **Title** (≤ 60 karakter), **Description** + kredit musik terverifikasi + hashtag, **Tags**, **Pinned Comment**, saran timestamp **Cover/Thumbnail Shorts**, serta checklist pengaturan YouTube Studio.
  - **Aman dari timpaan:** draft otomatis memakai header `# STATUS: AUTO-DRAFT`. Setelah diedit manual dan diubah ke `# STATUS: READY`, script otomatis tidak akan menimpanya (kecuali diberi `--force`).
  - **Deteksi Mismatch Kredit BGM (Unicode-safe):** membandingkan isi `input/song-credit.txt` (maupun nama lama `song_credit.txt`) terhadap tag ID3 file `input/bgm.*` melalui `ffprobe` (mendukung karakter non-Latin seperti Cyrillic), lalu memberi `[WARN]` saat `validate`/`check`/`yt-meta` bila kosong atau tidak cocok.

---

## 3. Alur Produksi Episode (End-to-End)

### Langkah 1 — Buat Folder Episode & Naskah
Salin batch naskah ke clipboard lalu jalankan:
```powershell
npm run init-batch
```
Perintah ini otomatis membuat `projects/<SLUG>/input/script.txt` dan draft awal `projects/<SLUG>/out/youtube-metadata.txt`.
*(Opsi: `-- --dry-run`, `-- --force`, atau `-- --file=batch.txt`.)*

### Langkah 2 — Masukkan Audio VO (dan BGM/SFX Opsional) & Jalankan Prep
Taruh file audio hasil TTS (`audio.wav` / `.mp3` atau dual-stem `audio_leo.wav` + `audio_asker.wav`) serta opsional `bgm.*` / `sfx.wav` di `projects/<SLUG>/input/`, lalu jalankan:
```powershell
npm run prep
```
`prep.py` mentranskrip (faster-whisper), menyelaraskan speaker dari `input/script.txt`, lalu membuat:
- `.build/timestamps.json`, `.build/vo_envelope.json`, `.build/blueprint.auto.json`, dan `.build/timeline.txt`
- Baseline `out/subtitles.srt` (1.0×)
- `input/song-credit.txt` (otomatis terisi dari tag ID3 `bgm.*` bila terdeteksi)
- Pembaruan draft `out/youtube-metadata.txt`

### Langkah 3 — Bangun Episode di Antigravity (Cukup 1 Baris!)
Karena workspace ini dilengkapi `GEMINI.md` dan skill `build-episode`, cukup ketik:
```text
Bangun episode 07-elevator-safety-brake
```
atau pakai prefix angkanya:
```text
Bangun episode 07
```
*(Jika arahan kreatif belum disertakan, AI akan mengirim reminder pilihan tema/staging/Asker/klip/audio/tempo di Tahap 0.5 terlebih dahulu.)*

AI akan otomatis:
1. Mengunci proyek target (`npm run use <SLUG>`).
2. Membaca 3 file referensi ringan (`.build/timeline.txt`, `DIRECTOR_SCHEMA.json`, dan `cheatsheet.md`).
3. Membangun `scene.js` (dengan `const GEOM`), opsional `clips.js` (+ render `clips/*.mp4` via `scripts/render_clip.mjs`), lalu `director.json` dalam sesi yang sama.
4. Menjalankan `npm run check -- <SLUG>` hingga `RESULT: PASS` (termasuk cek mismatch kredit `input/song-credit.txt` vs `input/bgm.*`).
5. Membuka dan mengaudit visual `projects/<SLUG>/out/contact-sheet.png` sebelum selesai.

### Langkah 4 — Preview Interaktif, Pilih Speed Preset, Render Final & Cleanup
```powershell
# (Opsional) Buat kerangka awal director.json otomatis dari .build/timeline.txt
npm run scaffold -- 07 --dry-run

# Preview di browser (validate -> mix audio -> dev server + speed preset & Safe-Zone S)
npm run preview -- 07

# Render cepat (output *_preview.mp4)
npm run render-one -- 07 --fast

# Render produksi full quality (auto-render clips.js jika stale, parallel --workers=2, single-pass speed + synced .srt)
npm run render-one -- 07

# Override worker / kualitas arsip / preset kecepatan langsung dari CLI
npm run render-one -- 07 --workers=1 --hq --preset=shorts

# Bersihkan file intermediate (out/stems/*.wav, out/.clip_cache/, *_preview.*) setelah render selesai
npm run clean -- --all --dry-run
npm run clean -- 07

# Render massal semua episode produksi yang belum up-to-date
npm run render-batch
```

Setelah selesai, seluruh file siap upload sudah terkumpul rapi di **`projects/<SLUG>/out/`**:
- `<SLUG>[_<preset>].mp4` — video final 1080×1920 (`-14.0 LUFS`)
- `<SLUG>[_<preset>].srt` — subtitle tersinkronisasi (opsional bila ingin upload CC untuk SEO/terjemahan)
- `youtube-metadata.txt` — judul, deskripsi + kredit musik terverifikasi, tags, pinned comment, saran cover Shorts & checklist Studio (ubah `# STATUS: AUTO-DRAFT` → `# STATUS: READY` setelah dipoles manual)

---

## 4. Daftar Lengkap Perintah CLI

| Perintah | Fungsi |
| :--- | :--- |
| `npm run status` | Tampilkan dashboard status seluruh episode (`DUR`, `PREP`, `BUILD`, `CLIPS`, `GRID`, `MP4`/`STALE`, `META`) |
| `npm run use <SLUG>` | Kunci proyek aktif di `.active-project` (mendukung prefix, mis. `07`) |
| `npm run init-batch` | Buat folder episode (`input/`, `out/`), `input/script.txt` (cek durasi ~135 WPM) & draft `out/youtube-metadata.txt` dari clipboard |
| `npm run prep` | Transkrip VO & generate `.build/*`, baseline `out/subtitles.srt`, `input/song-credit.txt` (auto-probe) & draft metadata (`-- --project=<SLUG>`, `-- --force`, `-- --cpu`, `-- --model=small`) |
| `npm run scaffold -- <SLUG>` | Buat starter `director.json` sinkron otomatis dari `.build/blueprint.auto.json` & `.build/timeline.txt` (`--dry-run`, `--force`, `--theme=<preset>`) |
| `npm run render-clip -- --project=<SLUG>` | Render klip PBR 3D GPU dari `clips.js` ke `clips/*.mp4` + direct `out/.clip_cache/` (`--clip=<id>`, `--cpu`) |
| `npm run check -- <SLUG>` | Auto-render `clips.js` bila stale (`--no-clips`), jalankan `validate` (termasuk cek kredit BGM & Safe-Zone) lalu cetak `out/contact-sheet.png` |
| `npm run preview -- <SLUG>` | Jalankan `validate` → `mix_audio` (mtime cache) → buka dev preview interaktif (speed preset + Save + `Safe-Zone (S)`) |
| `npm run render-one -- <SLUG>` | Auto-render `clips.js` bila stale, validasi & render 1 episode (`-- --fast`, `-- --workers=N`, `-- --hq`, `-- --png`, `-- --no-subtitles`, `-- --no-clips`, `-- --cpu`, `-- --fps=24`, `-- --preset=snappy\|reels\|shorts`, `-- --speed=1.15`, `-- --target-sec=58`, `-- --replace`, `-- --no-speedup`) |
| `npm run render-batch` | Render otomatis seluruh episode produksi (`-- --fast`, `-- --force`, `-- --workers=N`, `-- --hq`, plus flag speed yang sama) |
| `npm run speedup -- <SLUG> [preset\|speed]` | Post-render speedup FFmpeg *pitch-preserved* + auto-sync `.srt` & refresh draft metadata (`-- --list`, `-- --hq`, `-- --preset=reels\|shorts`, `-- --speed=1.18`, `-- --target-sec=55`, `-- --replace`) |
| `npm run yt-meta -- <SLUG>` | Buat/refresh `out/youtube-metadata.txt` & cek mismatch kredit BGM (`-- --sync-srt`, `-- --force`, `-- --all`) |
| `npm run clean -- <SLUG \| --all>` | Hapus file intermediate (`out/stems/*.wav`, `out/.clip_cache/`, `*_preview.*`) untuk menghemat disk (`--dry-run`, `--keep-cache`) |
| `npm run migrate-layout` | Migrasikan folder proyek lama (*flat*) ke struktur Opsi A (`-- --dry-run`, `-- --project=<SLUG>`) |
| `npm run validate -- --project=<SLUG>` | Validasi, cek kredit BGM, cek Safe-Zone Shorts & kompilasi `.build/blueprint.json` saja (< 1 detik) |
| `npm run grid -- --project=<SLUG>` | Cetak `out/contact-sheet.png` saja |
| `npm run mix -- --project=<SLUG>` | Generate stem yang dibutuhkan saja + remix BGM/SFX + mastering `-14 LUFS` ke `out/master.wav` (mtime cache; pakai `--force`, `--bgm=<file>`, `--bgm-mode=blend`, `--bgm-db=-2`) |

---

## 5. Pemeliharaan Kustomisasi AI
- **`GEMINI.md`** — Aturan *always-on* untuk memproteksi folder read-only, mengunci struktur folder Opsi A (`input/`, `.build/`, `clips/`, `out/`), dan memicu skill `build-episode`.
- **`RULES.md`** — Kontrak dasar workspace dan struktur ekspor `scene.js`.
- **`.agents/skills/build-episode/SKILL.md`** — Prosedur standar pembangunan episode (`scene.js` + opsional `clips.js` + `director.json`), reminder Tahap 0.5, alur `out/youtube-metadata.txt`, serta audit visual.
- **`.agents/skills/build-episode/references/cheatsheet.md`** — Katalog API `createCelMaterial`, `gears.js`, `vfx.js`, `clipRunner.js` PBR helpers, daftar pose PNG & avatar Asker, `theme`, `audioTheme`, `bgm`, `sfx`, `realClips`, dan `postProcess`. Perbarui file ini hanya jika kamu menambah aset pose baru di `assets/` atau mengubah preset/helper di `engine/`.
