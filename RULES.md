# RULES.md — Workspace Contract (`D:\animation-mechanism`)

Dokumen ini adalah batas kerja wajib untuk AI di Antigravity saat membangun atau mengedit episode animasi mekanisme 3D + karakter 2D Cutout.

## 1. Batas Folder (Strictly Read-Only vs. Editable)
- **DILARANG mengubah, menulis ulang, atau menghapus** isi folder `engine\`, `scripts\`, `assets\`, `index.html`, dan `package.json` kecuali pengguna secara eksplisit memerintahkannya.
- **DILARANG mengedit manual** `projects\<topik>\blueprint.auto.json` maupun `projects\<topik>\blueprint.json` (file `blueprint.json` dikompilasi otomatis oleh `scripts\validate.mjs`).
- **Area kerja per episode:**
  - **Baca saja:** `RULES.md`, `DIRECTOR_SCHEMA.json`, `.agents\skills\build-episode\references\cheatsheet.md`, dan `projects\<topik>\timeline.txt` (**JANGAN** membaca `blueprint.auto.json` — durasi terkunci sudah tercantum di baris ke-2 `timeline.txt`).
  - **Tulis/Edit:** **`projects\<topik>\scene.js`**, **`projects\<topik>\director.json`**, dan opsional **`projects\<topik>\clips.js`** (untuk klip ilustratif PBR 3D yang dirender ke `projects\<topik>\clips\*.mp4` via `scripts\render_clip.mjs`), plus prop khusus di `projects\<topik>\assets\` bila diperlukan.

## 2. Alur Kerja Wajib "Geometri Dulu, Sutradara Menyusul" (Anti Koordinat Buta)
1. **Bangun `projects\<topik>\scene.js` terlebih dahulu** dengan satu objek konstanta `const GEOM = { ... }` di bagian atas file yang menyimpan seluruh dimensi nyata (tinggi total, radius, posisi `frontWallZ`, elevasi pijakan `cutawayRimY`, pusat komponen utama, dan jarak `explode`).
2. *(Opsional)* Jika episode memakai klip hook/proof PBR 3D (`realClips[]`), tulis **`projects\<topik>\clips.js`** dan render ke `projects\<topik>\clips\*.mp4` menggunakan `node scripts/render_clip.mjs --project=<SLUG>`.
3. **Tulis `projects\<topik>\director.json`** langsung dalam sesi yang sama dengan menarik angka koordinat nyata dari `GEOM` dan detik narasi nyata dari `timeline.txt`:
   - `cameraKeys[].pos` dan `target` dihitung dari tinggi/pusat mekanisme nyata.
   - `sectionCuts[].offsetOpen` diposisikan sesuai `GEOM` agar bidang potong pasti membelah dinding depan `+Z`.
   - `dyeEvents[].origin` diarahkan tepat ke koordinat komponen pemicu.
   - Jangan pernah menulis ulang `subtitles[]`, `duration`, `fps`, `width`, `height`, atau `outline` di `director.json` (partial override kecil seperti `subtitlesStyle.bottomPct` diperbolehkan). Untuk menyorot kata penting di subtitle, isi array `"emphasisWords": ["kata1", "kata2"]`.

## 3. Kontrak Wajib `projects\<topik>\scene.js`
Setiap `scene.js` wajib mengekspor fungsi `createScene(ctx)` dengan struktur berikut:

```js
export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial }) {
  const GEOM = { /* seluruh ukuran & koordinat acuan */ };
  // ... bangun geometri 3D + logika fisika deterministik ...
  return {
    root,           // THREE.Group utama berisi seluruh mekanisme
    cuttablePairs,  // Array [{ mat, ndMat }] khusus bagian yang boleh teriris uCutPlane
    flowStreams,    // Array [{ mesh, mat, speedScale }] untuk aliran otomatis (atau [] jika uFlowPhase dikontrol manual)
    dynamicAnchors, // Object { anchorName: THREE.Vector3 } — wajib di-update world-space tiap frame
    metrics,        // Object { baseY: number, live: { [metricKey]: number } }
    update(t, clockPhase, state) {
      // 100% deterministik terhadap t & clockPhase (DILARANG pakai Math.random / Date.now)
      // Update posisi/rotasi komponen, explode, metrics.live, dan koordinat world-space dynamicAnchors
    },
    afterCamera(t, camera) {
      // Opsional — misal untuk vfx.createImpactBurst().updateAtTime(t, events, camera)
    }
  };
}
```

```