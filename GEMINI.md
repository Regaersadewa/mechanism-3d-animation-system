---
description: Workspace contract and automatic episode-build routing for D:\animation-mechanism
---

# Workspace Rules (`D:\animation-mechanism`)

## 1. Batas Folder Wajib (Read-Only vs. Editable)
- **DILARANG mengubah, menulis ulang, atau menghapus** isi `engine/`, `scripts/`, `assets/`, `index.html`, atau `package.json` kecuali pengguna secara eksplisit memerintahkannya.
- **DILARANG mengedit manual** `projects/<SLUG>/blueprint.auto.json` maupun `projects/<SLUG>/blueprint.json` (`blueprint.json` dikompilasi otomatis oleh `scripts/validate.mjs`).
- **Area kerja per episode:** hanya tulis/edit `projects/<SLUG>/scene.js`, `projects/<SLUG>/director.json`, dan opsional `projects/<SLUG>/clips.js` (beserta output `projects/<SLUG>/clips/*.mp4` hasil `scripts/render_clip.mjs`, atau prop khusus di `projects/<SLUG>/assets/` bila diperlukan).

## 2. Routing Otomatis Inisiasi / Pembangunan Episode
- Setiap kali pengguna meminta membangun, menginisiasi, atau memperbaiki episode di `projects/` (misalnya *"Bangun episode 07"*, *"Kerjakan projects/07-elevator-safety-brake"*, atau *"Inisiasi episode aktif"*):
  - **WAJIB** baca dan ikuti prosedur lengkap di skill **`build-episode`** (`.agents/skills/build-episode/SKILL.md`) beserta referensinya (`.agents/skills/build-episode/references/cheatsheet.md`).
  - **JANGAN** membaca `projects/<SLUG>/blueprint.auto.json` (file 1.000+ baris berisi subtitle otomatis; durasi terkunci sudah ada di baris ke-2 `timeline.txt`) dan **JANGAN** membaca `engine/` kecuali benar-benar menemukan error yang tidak tercakup di cheatsheet.
- Untuk perintah terminal pipeline, selalu sertakan target proyek secara eksplisit (`npm run use <SLUG>` lalu `npm run check -- <SLUG>`) agar tidak salah memvalidasi proyek lama di `.active-project`.
