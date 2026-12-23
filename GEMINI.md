---
description: Workspace contract and automatic episode-build routing for D:\animation-mechanism
---

# Workspace Rules (`D:\animation-mechanism`)

## 1. Batas Folder Wajib (Read-Only vs. Editable)
- **DILARANG mengubah, menulis ulang, atau menghapus** isi `engine/`, `scripts/`, `assets/`, `index.html`, atau `package.json` kecuali pengguna secara eksplisit memerintahkannya.
- **DILARANG mengedit manual** `projects/<SLUG>/.build/blueprint.auto.json` maupun `projects/<SLUG>/.build/blueprint.json` (`blueprint.json` dikompilasi otomatis oleh `scripts/validate.mjs`).
- **Struktur folder per episode (Opsi A):**
  - `projects/<SLUG>/input/` — input manual (`script.txt`, `audio.wav`, `bgm.*`, `sfx.*`, `song-credit.txt`).
  - `projects/<SLUG>/.build/` — output mesin auto-generated (`blueprint.auto.json`, `blueprint.json`, `timestamps.json`, `vo_envelope.json`, `timeline.txt`).
  - `projects/<SLUG>/clips/` — klip video `hook_*.mp4`, `proof_*.mp4`.
  - `projects/<SLUG>/out/` — paket siap upload (`<SLUG>_*.mp4`, `.srt`, `contact-sheet.png`, `youtube-metadata.txt`, `stems/`).
- **Area kerja per episode:** hanya tulis/edit `projects/<SLUG>/scene.js`, `projects/<SLUG>/director.json`, dan opsional `projects/<SLUG>/clips.js` (beserta output `projects/<SLUG>/clips/*.mp4` hasil `scripts/render_clip.mjs`, atau prop khusus di `projects/<SLUG>/assets/` bila diperlukan).

## 2. Routing Otomatis Inisiasi / Pembangunan Episode
- Setiap kali pengguna meminta membangun, menginisiasi, atau memperbaiki episode di `projects/` (misalnya *"Bangun episode 07"*, *"Kerjakan projects/07-elevator-safety-brake"*, atau *"Inisiasi episode aktif"*):
  - **WAJIB** baca dan ikuti prosedur lengkap di skill **`build-episode`** (`.agents/skills/build-episode/SKILL.md`) beserta referensinya (`.agents/skills/build-episode/references/cheatsheet.md`).
  - **JANGAN** membaca `projects/<SLUG>/.build/blueprint.auto.json` (file 1.000+ baris berisi subtitle otomatis; durasi terkunci sudah ada di baris ke-2 `.build/timeline.txt`) dan **JANGAN** membaca `engine/` kecuali benar-benar menemukan error yang tidak tercakup di cheatsheet.
  - **Reminder Detail Sebelum Bangun Episode:** jika pengguna meminta membangun episode baru tanpa menyertakan detail arahan (tema visual, staging, karakter Asker, klip hook `realClips`, audio/BGM, atau tempo `speedPreset`) dan tidak menulis *"langsung/auto/bebas"*, **WAJIB** hentikan dulu setelah membaca `.build/timeline.txt` dan kirim reminder pilihan + rekomendasi di room chat (sesuai **Tahap 0.5** di `SKILL.md`) sebelum menulis `scene.js` / `director.json`.
- Untuk perintah terminal pipeline, selalu sertakan target proyek secara eksplisit (`npm run use <SLUG>` lalu `npm run check -- <SLUG>`) agar tidak salah memvalidasi proyek lama di `.active-project`.
