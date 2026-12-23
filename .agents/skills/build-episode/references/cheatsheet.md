# Episode Authoring Cheatsheet (`D:\animation-mechanism`)

Referensi ringkas ini diekstrak langsung dari `engine/`, `scripts/`, dan `assets/`. Gunakan file ini agar tidak perlu membaca `engine/` atau `blueprint.auto.json` saat membangun episode.

---

## 1. Kontrak `scene.js` & `createCelMaterial`

```js
export function createScene({ THREE, blueprint, theme, gears, vfx, createCelMaterial }) {
  const GEOM = { /* single source of truth untuk semua dimensi & koordinat */ };
  const cuttablePairs = [];
  const flowStreams = [];
  const dynamicAnchors = {
    floor_left: new THREE.Vector3(),
    floor_right: new THREE.Vector3(),
    cutaway_rim: new THREE.Vector3()
  };
  const metrics = { baseY: 0, live: {} };

  const pair = createCelMaterial({
    baseHex: '#C2C7CE',         // warna real-life awal (hindari #000/#FFF)
    targetHex: theme.palette.transmission, // warna tujuan saat dyeEvents aktif
    system: 'transmission',     // 'neutral' | 'energy' | 'transmission' | 'control' | 'accent'
    finish: 'metal',            // 'matte' | 'metal' | 'metallic' | 'glossy' | 'ceramic'
    isCuttable: true,           // true -> DoubleSide, wajib push ke cuttablePairs
    isFlow: false,              // true -> shader aliran ber-chevron (push ke flowStreams)
    flowFreq: 6.0,              // frekuensi band aliran bila isFlow: true
    hatchSpacing: 0.085,        // kerapatan arsir cutaway
    rimStrength: 0.16           // opsional, default ikut theme.lighting.rimStrength
  });
  if (pair.isCuttable) cuttablePairs.push(pair);

  const mesh = new THREE.Mesh(geom, pair.mat);
  mesh.userData.ndMat = pair.ndMat; // mat.userData.ndMat sudah diset, aman diset di mesh juga

  return {
    root,           // THREE.Group utama
    cuttablePairs,  // [{ mat, ndMat }] khusus bagian yang teriris sectionCuts
    flowStreams,    // [{ mesh, mat, speedScale }] untuk fluida/gas (atau [])
    dynamicAnchors, // { name: THREE.Vector3 } — update world-space tiap frame
    metrics,        // { baseY: number, live: { [metricKey]: number } }
    update(t, clockPhase, state) {
      // state = { explode: { [layer]: { factor, offset: [x,y,z] } }, blueprint }
    },
    afterCamera(t, camera) {
      // opsional — misal untuk vfx.createImpactBurst().updateAtTime(t, events, camera)
    }
  };
}
```

### Palet Default (`blueprint.auto.json` sebelum override `theme`)
- **Sistem:** `ground: #F3F0EA`, `neutral: #D6D2CA`, `ink: #25282D`, `energy: #E6B94F`, `transmission: #79B09F`, `control: #8A97D4`, `accent: #E8472A`
- **Material bawaan (`palette.materials`):** `frameAlloy: #C2C7CE`, `darkSteel: #545B66`, `machinedSteel: #8C949F`, `keySteel: #D5DCE4`, `rubberTire: #383D46`, `brassHardware: #CCA95C`, `whiteCeramic: #EEECE6`
- **Batas warna wajib:** DILARANG `#000000`/`#000` atau `#FFFFFF`/`#fff` (jaga `>= #343942` dan `<= #F1EFEA`).

---

## 2. Helper `engine/gears.js` (Passed via `ctx.gears`)

Semua helper sudah memakai `bevelEnabled: false`, normal menghadap luar, dan dinding tertutup `>= 0.06`:

- `gears.slab(THREE, shape, thickness, { centerZ = true, curveSegments = 24, rotateX = 0 })` -> `ExtrudeGeometry`
- `gears.windows(THREE, shape, n, rIn, rOut, spokeW = 0.14)` -> melubangi `shape` dengan `n` jendela jari-jari
- `gears.involute(THREE, z, m, { alphaDeg = 20, thickness = 0.22, rBore = 0.12, spokes = 0, spokeW = 0.14, rotateX = 0 })` -> roda gigi involute (`rp = m * z * 0.5`)
- `gears.clubWheel(THREE, z, rTip, rRoot, { thickness = 0.16, rBore = 0.1, rakeRad = 0.22, rotateX = 0 })` -> roda ratchet / escapement
- `gears.hull(THREE, [{ x, y, r }, { x, y, r }])` -> `THREE.Shape` link / batang penghubung 2 lingkaran
- `gears.arcRing(THREE, rIn, rOut, height, aStart, aEnd, segs = 32, { centerY = true })` -> dinding busur vertikal (sumbu Y), tebal otomatis `>= 0.06`
- `gears.cylinderBore(THREE, rOut, rIn, height, segs = 40, { centerY = true })` -> silinder berlubang vertikal (sumbu Y), tebal otomatis `>= 0.06`
- `gears.spiralStrip(THREE, turns, rIn, rOut, width = 0.08, height = 0.14, segsPerTurn = 36)` -> pegas spiral pipih
- `gears.teardropGeometry(THREE, radius = 0.09, length = 0.28, radialSegments = 16)` -> `LatheGeometry` tetesan fluida (ujung tumpul di `+Y`, ekor di `-Y`)

---

## 3. Helper `engine/vfx.js` (Passed via `ctx.vfx`)

- `vfx.createTorqueArrow(THREE, createCelMaterial, { radius, startAngle, sweepAngle, bandWidth, bandHeight, headWidth, headLength, segments, colorHex, system, finish })`
  - Return: `{ group, mesh, pair, setActive(visible, revealU = 1, pulsePhase = 0) }` (bidang XZ mengelilingi sumbu Y)
- `vfx.createForceArrow(THREE, createCelMaterial, { length, shaftRadius, headLength, headRadius, colorHex, system, finish })`
  - Return: `{ group, pair, setActive(visible, strength = 1, pulsePhase = 0) }` (sepanjang `+Y`, origin di ekor)
- `vfx.createImpactBurst(THREE, { colorHex, ringColorHex, ticks = 8, baseRadius = 0.55 })`
  - Return: `{ group, updateAtTime(t, events, camera) }` — tiap event `{ t, duration = 0.30, pos: [x,y,z], scale = 1.0 }`; panggil di `afterCamera(t, camera)`.

---

## 4. Katalog Valid `director.json` (Dicek Ketat oleh `validate.mjs`)

### A. Aset Karakter PNG (WAJIB eksis)
- **`characters.leo[].pose`** (`assets/leo/body/*.png`):
  `explaining`, `facepalm`, `holding_on`, `hop`, `idle`, `nerdy_hype`, `panic`, `peeking`, `pointing`, `thinking`
- **`characters.leo[].eye`** (`assets/leo/eyes/*.png`):
  `blink`, `neutral`, `squint`, `wide`
- **`characters.askerId`** *(opsional, default `"asker_base"`)*: memilih folder karakter Asker di `assets/<askerId>/` (mis. `"asker_base"`, `"asker_female"`, `"asker_male2"`).
- **`characters.asker[].pose`** (`assets/<askerId>/body/*.png`):
  `aha`, `confused`, `hop`, `idle`, `skeptical`, `surprised`
- **Mode karakter:**
  - Leo: `normal` (pakai `anchor`, `worldHeight`), `dive_in` (pakai `fromAnchor`, `toAnchor`, `hopArcHeight`, `fromWorldHeight`, `toScreenHeightPct`), `miniature` (pakai `anchor`, `screenHeightPct: 0.16–0.20`).
  - Asker: `normal` (pakai `anchor`, `worldHeight`), `peek_in` (pakai `corner: "top_right" | "top_left"`, tanpa `anchor`).

### B. `theme` Preset (`engine/themes.js`)
| `theme` | Nuansa | Default `background.style` | Cocok Untuk |
| :--- | :--- | :--- | :--- |
| `editorial_cream` | Terang hangat minimalis | `radial_studio` | Mekanisme rumah tangga / desain bersih |
| `drafting_paper` | Kertas teknik klasik | `drafting_grid` | Mekanisme presisi, pena, jam, kunci |
| `blueprint_dark` | Gelap biru cetak biru | `blueprint_grid` | Mesin kompleks, hidrolik, sistem tekanan |
| `workshop_slate` | Gelap bengkel industri | `dot_matrix` | Otomotif, perkakas, kunci torsi, ratchet |
| `ceramic_studio` | Terang sejuk bersih | `tile_grid` | Plumbing, katup air, fluida, kamar mandi |
| `outdoor_sage` | Terang hangat outdoor | `diagonal_stripes` | Sepeda, pengait kargo, alat lapangan |

- **`background.style` valid:** `solid`, `radial_studio`, `drafting_grid`, `dot_matrix`, `blueprint_grid`, `tile_grid`, `diagonal_stripes`
- **`background` opsional:** `patternOpacity`, `patternScale`, `spotStrength`, `spotColor`, `horizonShade`, `vignette`, `grain`, `parallax`, `frame` (`true`/`false`, bingkai teknis sudut & skala tepi)
- **`staging` opsional (`engine/staging.js`):** otomatis membangun panggung 3D & properti latar belakang `-Z` sesuai topik/tema episode (`{ enabled: true, preset: "auto", props: true }`).
  - **`staging.preset` valid:** `auto` *(deteksi topik/tema)*, `none`, `gas_station`, `workshop_bench`, `drafting_desk`, `blueprint_rig`, `ceramic_plumbing`, `outdoor_cargo`

### C. Audio, BGM Remix & SFX (`scripts/generate_audio.py` & `scripts/mix_audio.mjs`)
- **`audioTheme` valid:** `default_marimba`, `playful_pluck`, `workshop_perc`, `blueprint_pulse`
- **`bgm`** *(opsional — default prosedural; otomatis terdeteksi jika ada `bgm.{mp3,wav,m4a,flac,ogg}` atau `custom_bgm.*` di folder episode)*:
  - Bisa string path (`"bgm": "bgm.mp3"`) atau objek `{ mode: "auto" | "custom" | "procedural" | "blend", file?, startOffsetSec?, loop?, targetLufs?: -24, volumeDb?: 0, voDuckDb?: -10, presenceCarveDb?: -4.5, fadeInSec?, fadeOutSec?, respectSilenceDrops?: true, blendScoreGain?: 0.3 }`
  - Pre-normalisasi ke `targetLufs` (`-24 LUFS` saat ada VO), EQ carve vokal `2.2 kHz`, *sidechain ducking* di bawah VO + SFX, `silenceDrops`, dan mastering akhir `-14.0 LUFS`.
  - CLI override cepat: `npm run mix -- --project=<SLUG> --bgm=<file> --bgm-mode=blend --bgm-db=-2`
- **`audioStates[].state`:** `fault` | `neutral` | `solved`
- **`sfx[].type` / `hookSfx.type` built-in synth:**
  `leak_hiss_snap`, `hook_snap`, `jam_click`, `click_snap`, `ratchet_slide`, `spring_twang`, `air_hiss`, `heavy_clunk`, `cut_swish`, `pop_shrink`, `lock_chime`, `solved_chime`, `dye_ping`, `card_pop`, `card_stamp`, `card_legend`, `step_tick` *(tipe lain jatuh ke bunyi metallic tick)*

### D. Kamera, Section Cuts & Gauges
- **`cameraKeys[].ease` valid:** `smooth`, `linear`, `punch_in`, `punch_out`, `snap`, `cut`, `hold`
  - Opsional: `followAnchor` + `targetOffset: [x, y, z]` untuk kamera mengikuti anchor bergerak.
- **`sectionCuts[].mode`:**
  - `"plane"`: `{ start, end, rampSec, mode: "plane", normal: [0,0,1], offsetOpen, offsetClosed }`
  - `"wedge"`: `{ start, end, rampSec, mode: "wedge", axisOrigin: [x,y,z], wedgeCenterDeg, wedgeSpanDeg }`
- **`gauges[]`:**
  - `type`: `dial` | `bar` | `counter`
  - `corner`: `top_right` | `top_left` | `bottom_right` | `bottom_left`
  - `metricKey`: wajib diisi angka di `scene.js` -> `metrics.live[metricKey]`
- **`topCards[]`** *(opsional — mengisi ruang kosong atas saat shot lebar / dialog pembuka, otomatis menghilang saat `hookBeat` / `comparisons` / `peek_in` aktif, dan otomatis memicu SFX di `generate_audio.py`)*:
  - `variant`: `question` *(auto `card_pop`)* | `fact` *(auto `card_stamp`)* | `legend` *(auto baca `systems`, auto `card_legend`)* | `steps` *(pakai `steps: [...]` + `activeStep` atau `stepTimes: [...]`, auto `step_tick`)*
  - `icon`: `question` | `sensor` | `no_spark` | `slice` | `pressure` | `gear` | `lock` | `check`
  - Field: `{ start, end, variant, icon, eyebrow, title, subtitle?, pills?, steps?, activeStep?, stepTimes?, system?, topPx?, allowWithPeek?, sfx?: string | false, sfxGain?, sfxFile?, sfxPan? }`
- **`realClips[]`** *(opsional — overlay footage real-life `.mp4`/`.mov`/`.webm`/`.png`/`.jpg` dengan frame cache FFmpeg deterministik 24 fps di `engine/realClips.js`)*:
  - `layout`: `"card"` *(kartu berbingkai tinta `#25282D` di zona atas-tengah `topPx: 254`, `heightPx: 504`, `hookHeadline` otomatis merapat ke atas)* | `"split_top"` *(panel penuh paruh atas `heightPx: 748`, garis pemisah tinta + auto-geser/sembunyikan HUD atas; naikkan `cameraKeys[].target.y` agar 3D cutaway + Leo turun rapi di bawah panel)*
  - Field: `{ id, layout, file: "clips/nama.mp4", start, end, clipStart?, playbackRate?, loop?, enterSec?, exitSec?, fit?: "cover"|"contain", objectPosition?, topPx?, heightPx?, borderWidth?, badge?, caption?, seamLabel?, tone?: "fault"|"neutral"|"solved", showTimecode?, zoom?, placeholder? }`
