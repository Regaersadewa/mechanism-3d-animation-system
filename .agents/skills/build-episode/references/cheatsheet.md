# Episode Authoring Cheatsheet (`D:\animation-mechanism`)

Referensi ringkas ini diekstrak langsung dari `engine/`, `scripts/`, dan `assets/`. Gunakan file ini agar tidak perlu membaca `engine/` atau `blueprint.auto.json` saat membangun episode.

---

## 1. Kontrak `scene.js` & `createCelMaterial`

```js
export function createScene({ THREE, blueprint, theme, gears, vfx, math, addMesh, createCelMaterial }) {
  const GEOM = { /* single source of truth untuk semua dimensi & koordinat */ };
  const cuttablePairs = [];
  const flowStreams = [];
  const dynamicAnchors = {
    floor_left: new THREE.Vector3(),
    floor_right: new THREE.Vector3(),
    cutaway_rim: new THREE.Vector3()
  };
  const metrics = { baseY: 0, live: {} };

  function makeMat(opts) {
    const pair = createCelMaterial(opts);
    if (pair.isCuttable) cuttablePairs.push(pair);
    return pair;
  }

  const pair = makeMat({
    baseHex: '#C2C7CE',         // warna real-life awal (hindari #000/#FFF)
    targetHex: theme.palette.transmission, // warna tujuan saat dyeEvents aktif
    system: 'transmission',     // 'neutral' | 'energy' | 'transmission' | 'control' | 'accent'
    finish: 'metal',            // 'matte' | 'metal' | 'metallic' | 'glossy' | 'ceramic'
    isCuttable: true,           // true -> DoubleSide, otomatis push ke cuttablePairs lewat makeMat
    isFlow: false,              // true -> shader aliran ber-chevron (push ke flowStreams HANYA jika pakai auto clockPhase)
    flowFreq: 6.0,              // frekuensi band aliran bila isFlow: true
    hatchSpacing: 0.085,        // kerapatan arsir cutaway
    rimStrength: 0.16           // opsional, default ikut theme.lighting.rimStrength
  });

  const mesh = new THREE.Mesh(geom, pair.mat);
  mesh.userData.ndMat = pair.ndMat; // mat.userData.ndMat sudah diset, aman diset di mesh juga

  return {
    root,           // THREE.Group utama
    cuttablePairs,  // [{ mat, ndMat }] khusus bagian yang teriris sectionCuts
    flowStreams,    // [{ mesh, mat, speedScale, manual? }] — gunakan manual: true / speedScale: 0 bila uFlowPhase diatur di update()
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

### ⚠️ Anti Z-Fighting Cutaway (Wajib)
- **Casing bundar/silinder/kerucut dengan `sectionCuts` (`mode: "plane"`, `offsetOpen > 0`):** **GUNAKAN 1 mesh berongga utuh 360°** (`gears.cylinderBore` atau helper kerucut/lathe berongga tertutup tanpa *end-cap* di `z = 0`) dengan `isCuttable: true`. Shader cutaway otomatis mempertahankan sisi `-Z` dan mengarsir ketebalan dinding dengan mulus.
- **JANGAN** menumpuk 2 `arcRing` tertutup (`0..PI` `isCuttable: false` + `PI..2*PI` `isCuttable: true`) yang *end-cap*-nya bertemu *coplanar* tepat di `z = 0` saat `offsetOpen > 0` — sisi belakang *end-cap* depan (arsir) dan sisi depan *end-cap* belakang (solid) akan saling **Z-fighting / berkedip**.
- Beri **celah mikro `>= 0.003`** (radial & vertikal) antar komponen casing yang bertumpuk/bersarang (mis. `nose` → `midBand` → `barrel` → `topRim`, *grip rings* di luar `barrelROut + 0.004`, dan sirip/track dalam di `barrelRIn - 0.004`).

---

## 2. Helper `engine/gears.js` (Passed via `ctx.gears`)

Semua helper sudah memakai `bevelEnabled: false`, normal menghadap luar, dan dinding tertutup `>= 0.06`:

- `gears.slab(THREE, shape, thickness, { centerZ = true, curveSegments = 24, rotateX = 0 })` -> `ExtrudeGeometry`
- `gears.windows(THREE, shape, n, rIn, rOut, spokeW = 0.14)` -> melubangi `shape` dengan `n` jendela jari-jari
- `gears.involute(THREE, z, m, { alphaDeg = 20, thickness = 0.22, rBore = 0.12, spokes = 0, spokeW = 0.14, rotateX = 0 })` -> roda gigi involute (`rp = m * z * 0.5`)
- `gears.clubWheel(THREE, z, rTip, rRoot, { thickness = 0.16, rBore = 0.1, rakeRad = 0.22, rotateX = 0 })` -> roda ratchet / escapement
- `gears.hull(THREE, [{ x, y, r }, { x, y, r }])` -> `THREE.Shape` link / batang penghubung 2 lingkaran
- `gears.arcRing(THREE, rIn, rOut, height, aStart, aEnd, segs = 32, { centerY = true })` -> dinding busur vertikal (sumbu Y), tebal otomatis `>= 0.06` *(⚠️ jangan pasangkan `0..PI` solid & `PI..2*PI` cuttable di `z = 0` jika `sectionCuts.offsetOpen > 0`; pakai `gears.cylinderBore` 360° `isCuttable: true` untuk casing bundar)*
- `gears.cylinderBore(THREE, rOut, rIn, height, segs = 40, { centerY = true })` -> silinder berlubang vertikal 360° (sumbu Y), tebal otomatis `>= 0.06` *(✅ rekomendasi utama untuk casing bundar cutaway bebas Z-fighting)*
- `gears.spiralStrip(THREE, turns, rIn, rOut, width = 0.08, height = 0.14, segsPerTurn = 36)` -> pegas spiral pipih
- `gears.teardropGeometry(THREE, radius = 0.09, length = 0.28, radialSegments = 16)` -> `LatheGeometry` tetesan fluida (ujung tumpul di `+Y`, ekor di `-Y`)
- `gears.coilSpring(THREE, { radius, wireRadius, height, turns, tubularSegs?, radialSegs = 10, centerY = true })` -> `TubeGeometry` pegas heliks dengan ujung datar
- `gears.hexBolt(THREE, pair, { headRadius, headHeight, shaftRadius, shaftLength, washerRadius = 0, washerHeight = 0.03, axis = 'z' })` -> `THREE.Group` baut heksagonal + washer + `userData.ndMat`
- `gears.cutawayShellPair(THREE, { rOut, rIn, height, splitAngleRad = 0, segs = 36, centerY = true, axis = 'y'|'z', splitZ = 0 })` -> `{ frontGeom, backGeom }` (`+Z` cuttable vs `-Z` solid) *(⚠️ untuk `axis: 'y'` + `mode: 'plane'` `offsetOpen > 0`, end-cap di `z = 0` bisa Z-fighting bila `front` & `back` sama-sama dirender di bidang `z = 0`; preferensikan `gears.cylinderBore` 360° `isCuttable: true`, atau pastikan `offsetOpen <= 0` / geser bidang potong agar tidak coplanar)*

### Helper Konteks `scene.js` Tambahan
- `math.clamp(v, lo, hi)`, `math.lerp(a, b, u)`, `math.smoothstep(e0, e1, x)`
- `addMesh(parent, geom, pair, pos?, rot?, name?)` -> membuat `THREE.Mesh` dengan `userData.ndMat` otomatis dan langsung menambahkan ke `parent`

---

## 3. Helper `engine/vfx.js` (Passed via `ctx.vfx`)

- `vfx.createTorqueArrow(THREE, createCelMaterial, { radius, startAngle, sweepAngle, bandWidth, bandHeight, headWidth, headLength, segments, colorHex, system, finish })`
  - Return: `{ group, mesh, pair, setActive(visible, revealU = 1, pulsePhase = 0) }` (bidang XZ mengelilingi sumbu Y)
- `vfx.createForceArrow(THREE, createCelMaterial, { length, shaftRadius, headLength, headRadius, colorHex, system, finish })`
  - Return: `{ group, pair, setActive(visible, strength = 1, pulsePhase = 0) }` (sepanjang `+Y`, origin di ekor)
- `vfx.createImpactBurst(THREE, { colorHex, ringColorHex, ticks = 8, baseRadius = 0.55 })`
  - Return: `{ group, updateAtTime(t, events, camera) }` — tiap event `{ t, duration = 0.30, pos: [x,y,z], scale = 1.0 }`; panggil di `afterCamera(t, camera)`.
- `vfx.createSparkStream(THREE, { count = 24, colorHex, coreHex, speed = 3.2, spread = 0.58, gravity = 3.4, streakLen = 0.34, streakWidth = 0.036, life = 0.46, seed = 42 })`
  - Return: `{ group, update(t, intensity, dir = [1, 0.25, 0.2]) }` — percikan api/gesekan deterministik (`skipNormalDepth: true`) untuk pengereman, gesekan logam, atau benturan.
- `vfx.createPulseRings(THREE, { count = 3, colorHex, innerRadius = 0.65, outerRadius = 1.65, ringThickness = 0.06, speed = 0.78, plane = 'xy', maxOpacity = 0.72 })`
  - Return: `{ group, update(t, intensity, colorHexOverride?) }` — cincin gelombang panas/tekanan/stres melingkar yang menyebar keluar.
- `vfx.createGasBurst(THREE, createCelMaterial, { count = 14, colorHex, coreHex, system = 'control', length = 1.35, radius = 0.14, speed = 2.6, spread = 0.26, seed = 99 })`
  - Return: `{ group, corePair, update(t, intensity) }` — semburan jet uap/gas bertekanan di sepanjang `+Y` (origin di mulut nozel).
- `vfx.evalTremor(t, intensity, freq = 44)` -> `{ x, y, z }` micro-tremor deterministik untuk komponen bertekanan/stres tinggi.

---

## 4. Katalog Valid `director.json` (Dicek Ketat oleh `validate.mjs`)

### A. Aset Karakter PNG (WAJIB eksis)
- **`characters.leo[].pose`** (`assets/leo/body/*.png`):
  `explaining`, `facepalm`, `holding_on`, `hop`, `idle`, `nerdy_hype`, `panic`, `peeking`, `pointing`, `thinking`
- **`characters.leo[].eye`** (`assets/leo/eyes/*.png`):
  `blink`, `neutral`, `squint`, `wide`
- **`characters.askerId`** *(opsional, default `"asker_base"`)*: memilih folder karakter Asker di `assets/<askerId>/` (`"asker_base"`, `"asker_female"`, `"asker_male2"`). Opsional: `characters.askerHueDeg` (rotasi hue derajat pada sprite Asker).
- **`characters.asker[].pose`** (`assets/<askerId>/body/*.png`):
  `aha`, `confused`, `hop`, `idle`, `skeptical`, `surprised`
- **Mode karakter:**
  - Leo: `normal` (`anchor`, `worldHeight`), `dive_in` (`fromAnchor`, `toAnchor`, `hopArcHeight`, `fromWorldHeight`, `toScreenHeightPct`), `miniature` (`anchor`, `screenHeightPct: 0.16–0.20`), `drop_in` (`anchor`, `dropDurSec`, `dropHeight`), `peek_out` (`anchor`, `peekDurSec`, `slideFromOffset`). Opsional: `offset: [dx, dy, dz]`, `hopFromPrevSec`, `hopArcHeight`, `attach: "static_perch" | "dynamic_ride"`.
  - Asker: `normal` (`anchor`, `worldHeight`), `drop_in`, `peek_out`, `peek_in` (`corner: "top_right" | "top_left"`, tanpa `anchor`).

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
  - Bisa string path (`"bgm": "bgm.mp3"`) atau objek `{ mode: "auto" | "custom" | "procedural" | "blend", file?, startOffsetSec?, loop?, targetLufs?: -24, volumeDb?: 0, voDuckDb?: -10, sfxVoDuckDb?: -6.5, sfxPresenceCarveDb?: -3.5, presenceCarveDb?: -4.5, fadeInSec?, fadeOutSec?, respectSilenceDrops?: true, blendScoreGain?: 0.3, sfxGain?: 0.9–1.1 }`
  - Pre-normalisasi ke `targetLufs` (`-24 LUFS` saat ada VO), EQ carve vokal (`2.2 kHz` pada BGM & `2.4 kHz` pada SFX), *sidechain ducking* 3-tier (VO selalu dominan di `-15.5 LUFS`, SFX otomatis duck `-6.5 dB` saat VO bicara dan kembali penuh di jeda, BGM duck `-10 dB`), `silenceDrops`, dan mastering akhir `-14.0 LUFS`.
  - CLI override cepat: `npm run mix -- --project=<SLUG> --bgm=<file> --bgm-mode=blend --bgm-db=-2`
- **`audioStates[].state`:** `fault` | `neutral` | `solved`
- **Kustomisasi SFX Berbasis File `.wav` (2 Mode Didukung Global):**
  1. **Per-efek `.wav` (otomatis terdeteksi oleh `generate_audio.py`, tetap ikut timestamp & `durationSec` di `director.json`):**
     - Global semua episode: timpa file di `assets/sfx_custom/<tipe>.wav` (ekspor ulang preset kapan saja via `.venv\Scripts\python.exe scripts\generate_audio.py --export-library`).
     - Khusus 1 episode: taruh `projects/<SLUG>/assets/sfx/<tipe>.wav` (atau set `"file": "nama.wav"` pada item `sfx[]`). File `.wav` lebih panjang dari `durationSec` akan otomatis di-trim halus (`fade-out 60ms`).
  2. **Full-track `projects/<SLUG>/sfx.wav` (seperti `audio.wav` & `bgm.mp3`, otomatis terdeteksi oleh `mix_audio.mjs`):**
     - Taruh `projects/<SLUG>/sfx.wav` (misal hasil edit di DAW dari `out/stems/sfx.wav`) → langsung dipakai dengan *VO-ducking*, *EQ carve*, dan mastering `-14 LUFS`. Opsional di `director.json`: `"sfxTrack": { "mode": "auto"|"custom"|"procedural"|"blend", "file"?, "volumeDb"?, "blendStemGain"? }` atau CLI `--sfx=<file> --sfx-mode=blend`.
- **`sfx[].type` / `hookSfx.type` built-in synth (berlapis + saturasi hangat + `DEFAULT_SFX_DURATIONS` otomatis bila `durationSec` tidak diisi):**
  `elevator_ding` (`bell_ding`), `cable_snap`, `elevator_ding_snap`, `freefall_rush` (`whoosh_drop`), `metal_screech` (`rail_grind`), `brake_roar`, `heat_sizzle`, `pressure_creak`, `nitrogen_blast`, `tv_off_zap`, `alarm_beep`, `governor_whir`, `leak_hiss_snap`, `hook_snap`, `jam_click`, `click_snap`, `ratchet_slide`, `spring_twang`, `air_hiss`, `heavy_clunk`, `cut_swish`, `pop_shrink`, `lock_chime`, `solved_chime`, `dye_ping`, `card_pop`, `card_stamp`, `card_legend`, `step_tick` *(otomatis dipicu: `dye_ping` di `dyeEvents[].start`, UI SFX di `topCards[]`, dan `tv_off_zap` di `realClips[]` dengan `exitStyle: "tv_off"`)*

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
- **`realClips[]`** *(opsional — overlay footage real-life atau klip PBR 3D `.mp4`/`.mov`/`.webm`/`.png`/`.jpg` dengan frame cache FFmpeg deterministik 24 fps di `engine/realClips.js`)*:
  - **Aturan 1 vs 2 klip:**
    - **1 klip (`hook_*` `card`):** mekanisme kompak/genggam yang efek luarnya sudah terjawab di hook, siluet vertikal tinggi, atau jendela klimaks bersih `< 4.5s` / rapat dengan `peek_in`.
    - **2 klip (`hook_*` `card` + `proof_*` `split_top`):** wajib memenuhi **semua 3 syarat**: (1) ada fenomena makro dunia nyata baru di klimaks, (2) cutaway 3D tetap muat lega di paruh bawah (`~620–680px`), dan (3) tersedia jendela klimaks `>= 4.5s` bebas `peek_in`.
  - `layout`: `"card"` *(kartu berbingkai tinta `#25282D` yang **default global berada di tengah layar vertikal** `centerY: true` dan **otomatis memilih horizontal/vertikal** lewat `orientation: "auto" | "horizontal" | "vertical"`: horizontal `944×540` di `topPx: 690`; vertikal **fleksibel** mengikuti rasio asli media atau `aspectRatio` dalam batas default `maxWidthPx: 840 × maxHeightPx: 940` — mendukung `widthPx`, `heightPx`, `aspectRatio`, `minWidthPx`, `minHeightPx`, `scale`, dan `verticalOffsetPx`; `hookHeadline` otomatis merapat di atas kartu)* | `"split_top"` *(panel penuh paruh atas `heightPx: 748`, garis pemisah tinta + auto-geser/sembunyikan HUD atas; naikkan `cameraKeys[].target.y` agar 3D cutaway + Leo turun rapi di bawah panel)*
  - `exitStyle`: `"default"` | `"tv_off"` *(animasi keluar CRT: flicker → kolaps garis fosfor horizontal → titik tengah padam)*
  - Field: `{ id, layout, orientation?: "auto"|"horizontal"|"vertical", file: "clips/nama.mp4", start, end, clipStart?, playbackRate?, loop?, enterSec?, exitSec?, exitStyle?, fit?: "cover"|"contain", objectPosition?, centerY?, verticalOffsetPx?, aspectRatio?: "auto"|"9:16"|"3:4"|"4:5"|"2:3"|number, widthPx?, heightPx?, maxWidthPx?, maxHeightPx?, minWidthPx?, minHeightPx?, scale?, topPx?, sideMarginPx?, borderWidth?, badge?, caption?, seamLabel?, tone?: "fault"|"neutral"|"solved", showTimecode?, zoom?, placeholder? }`
- **`postProcess`** *(opsional — dipakai single-pass oleh `render.mjs`, `work.mjs`, dan Dev HUD preview)*:
  - `speedPreset`: `"none"` (1.00×) | `"snappy"` (1.08×) | `"reels"` (1.15×) | `"fast"` (1.20×) | `"turbo"` (1.25×) | `"shorts"` (auto-fit `≤ 58.5s`)
  - Field lain: `speed?: number` (0.5–2.5), `targetSec?: number`, `fps?: number`, `replace?: boolean`

---

## 5. Kontrak Opsional `projects/<SLUG>/clips.js` (`engine/clipRunner.js` PBR Stage)

Untuk menghasilkan klip ilustratif PBR 3D (tanpa artefak AI) bagi `realClips[]`, ekspor `createClips({ THREE, pbr, metadataOnly })` lalu render via `npm run render-clip -- --project=<SLUG>`:

- **Metadata wajib saat `metadataOnly === true`:** kembalikan map `{ [clipId]: { width, height, fps, duration, fileName, exposure?, build({ THREE, pbr, width, height, envMap }) } }`.
- **`build(...)` mengembalikan:** `{ scene, camera, update(t, camera, width, height) }`. Return opsional dari `update()` mendukung optical overlay: `{ flare?: { x, y, radius, intensity, color? }, strobe?: number }`.
- **Helper `pbr` bawaan (`engine/clipRunner.js`):**
  - `pbr.seededRand(seed)` — PRNG deterministik
  - `pbr.createBrushedMetalMaps({ base, streak, dark, seed, vertical })` -> `{ map, bumpMap, roughnessMap }`
  - `pbr.createConcreteMaps({ base, seed })` -> `{ map, bumpMap }`
  - `pbr.createWireRopeMaps({ seed })` -> `{ map, bumpMap }`
  - `pbr.createKnurledMetalMaps({ base, hi, dark })` -> `{ map, bumpMap }`
  - `pbr.createHazardStripeTexture({ label })` -> `CanvasTexture`
  - `pbr.createCastIronMaps({ base, stencil, accentBar, seed })` -> `{ map, bumpMap }`
  - `pbr.setupLighting(scene, 'workshop' | 'hoistway' | 'tarmac' | 'studio', opts?)` -> `{ hemi, key, fill, rim, accent }`
  - `pbr.createStandardMaterials({ seedOffset, castStencil, castAccent, hazardLabel })` -> `{ chrome, darkSteel, castIron, knurled, brass, concrete, hazard, redTool }`
  - `pbr.addHexBolt(parent, mat, x, y, z, r = 0.085, depth = 0.06, rotX = PI/2)` -> `THREE.Group`
  - `pbr.createSparks({ count, seed, color, streakLen, gravity })` -> `{ group, update(t, burstStartSec, intensity, origin) }`
  - `pbr.projectToScreen(vec3, camera, w, h)` -> `{ x, y }`

---

## 6. Perintah Produktivitas Cepat (Scaffold, Cleanup & Safe-Zone)
- `npm run scaffold -- <SLUG> [--dry-run] [--force] [--theme=<preset>]` — buat starter `director.json` sinkron otomatis dari `.build/blueprint.auto.json` & `.build/timeline.txt` (termasuk `asker[] peek_in`, `speedPreset`, `silenceDrops`, `gridAuditTimes`).
- `npm run clean -- <SLUG | --all> [--dry-run] [--keep-cache]` — bersihkan `out/stems/*.wav`, `out/.clip_cache/`, dan `*_preview.mp4`.
- **Safe-Zone Preview:** tekan **`S`** atau tombol **`Safe-Zone (S)`** saat `npm run preview` untuk menampilkan batas tombol kanan YouTube Shorts (`x>890`, `y: 920–1620`) dan bawah (`y>1520`); otomatis tersembunyi saat `?render=1`.
- **Parallel Render:** `npm run render-one -- <SLUG> --workers=2` (default `2` untuk produksi non-fast; pakai `--workers=1` jika VRAM ketat).
