# scripts/prep.py
# All-in-one batch VO preprocessor:
#   1) Auto-scans projects/ for new audio (WAV/MP3/M4A/FLAC/OGG or dual-stem)
#   2) Transcribes via faster-whisper (CUDA auto with clean CPU fallback, loaded once per batch)
#   3) Aligns single-file 2-speaker audio against [LEO | ...] / [ASKER | ...] script.txt
#      (or uses exact segments.json if exported by custom TTS app)
#   4) Generates strictly speaker-gated 24 fps vo_envelope.json, timestamps.json,
#      blueprint.auto.json (locked duration + clean chunked subtitles), timeline.txt,
#      and an empty song-credit.txt placeholder (if not already present).
#
# Usage:
#   npm run prep                                (auto-scan all pending projects)
#   npm run prep -- --project=01-gas-pump       (process single project)
#   npm run prep -- --force                     (re-run even if up to date)
#   npm run prep -- --model=small --cpu         (override whisper model / force CPU)

import argparse
import difflib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent.parent
PROJECTS_DIR = ROOT / "projects"
AUDIO_EXTS = {".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aac"}
FPS = 24


# ---------------------------------------------------------------------------
# 1. Script Parser (Supports [NAME | direction], [pause Xs], inline <tags>)
# ---------------------------------------------------------------------------
def normalize_speaker(raw_name: str) -> str:
    up = raw_name.strip().upper()
    if up in {"LEO", "HOST", "NARRATOR", "ENGINEER"}:
        return "leo"
    if up in {"ASKER", "USER", "PENANYA", "GUEST", "QUESTIONER"}:
        return "asker"
    # Any non-Leo secondary speaker defaults to asker
    return "asker"


def clean_token(word: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", word.lower())


def parse_tts_script(script_path: Path):
    """
    Returns list of expected spoken words:
      [{"word": "Whoa!", "norm": "whoa", "speaker": "asker", "turn_id": 0, "sentence_end": True}, ...]
    Strips [NAME | ...], [pause ...s], and inline <yawn>/<chuckle> tags cleanly.
    """
    if not script_path.exists():
        return []

    text = script_path.read_text(encoding="utf-8", errors="replace")
    current_speaker = "leo"
    turn_id = 0
    tokens = []

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        # Skip header/divider lines such as "=== PROJECT: slug ==="
        if re.match(r"^={2,}", line):
            continue

        # [pause 0.5s]
        if re.match(r"^\[pause\s+[\d.]+\s*s?\]$", line, flags=re.IGNORECASE):
            continue

        # [LEO | warm curious pace] or legacy [LEO]
        spk_m = re.match(r"^\[([^\]|]+?)(?:\s*\|[^\]]*)?\]$", line)
        if spk_m:
            new_spk = normalize_speaker(spk_m.group(1))
            if tokens and new_spk != current_speaker:
                turn_id += 1
            current_speaker = new_spk
            continue

        # Dialogue line: strip inline <yawn>/<chuckle> and inline [pause Xs]
        cleaned = re.sub(r"<[^>]+>", " ", line)
        cleaned = re.sub(r"\[pause\s+[\d.]+\s*s?\]", " ", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        if not cleaned:
            continue

        for raw_w in cleaned.split(" "):
            norm = clean_token(raw_w)
            if not norm:
                continue
            sent_end = bool(re.search(r"[.!?\"'\u201d]+$", raw_w))
            tokens.append(
                {
                    "word": raw_w,
                    "norm": norm,
                    "speaker": current_speaker,
                    "turn_id": turn_id,
                    "sentence_end": sent_end,
                }
            )

    return tokens


# ---------------------------------------------------------------------------
# 2. Audio Discovery & FFmpeg Normalization
# ---------------------------------------------------------------------------
def resolve_existing(preferred: Path, fallback: Path) -> Path:
    if preferred.exists():
        return preferred
    if fallback.exists():
        return fallback
    return preferred


def is_non_vo_stem(stem: str) -> bool:
    low = stem.lower()
    return (
        low == "bgm"
        or low.startswith(("bgm_", "bgm-", "custom_bgm"))
        or low == "sfx"
        or low.startswith(("sfx_", "sfx-", "custom_sfx"))
    )


def find_project_audio(proj_dir: Path):
    """
    Detects either (searching input/ first, then legacy project root):
      - dual stems: audio_leo.* + audio_asker.*
      - single merged file: audio.wav / audio.mp3 / audio.m4a / ... (or any non-BGM/non-SFX audio file)
    """
    search_dirs = [proj_dir / "input", proj_dir]
    for sdir in search_dirs:
        if not sdir.exists():
            continue
        leo_path = None
        asker_path = None
        for ext in AUDIO_EXTS:
            p = sdir / f"audio_leo{ext}"
            if p.exists():
                leo_path = p
                break
        for ext in AUDIO_EXTS:
            p = sdir / f"audio_asker{ext}"
            if p.exists():
                asker_path = p
                break

        if leo_path and asker_path:
            return {"mode": "dual", "leo": leo_path, "asker": asker_path}

        for ext in [".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aac"]:
            p = sdir / f"audio{ext}"
            if p.exists():
                return {"mode": "single", "file": p}

        candidates = [
            p
            for p in sorted(sdir.iterdir())
            if p.is_file()
            and p.suffix.lower() in AUDIO_EXTS
            and not is_non_vo_stem(p.stem)
        ]
        if candidates:
            return {"mode": "single", "file": candidates[0]}

    return None


def ffmpeg_to_pcm16_wav(src: Path, dst: Path, sample_rate: int = 48000, channels: int = 2):
    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(src),
        "-ar",
        str(sample_rate),
        "-ac",
        str(channels),
        "-c:a",
        "pcm_s16le",
        str(dst),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg konversi gagal untuk {src.name}: {res.stderr.strip()}")


def read_wav_mono_float(wav_path: Path):
    """Reads a PCM16 WAV file into mono float32 array in [-1, 1] and returns (samples, sr, duration)."""
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)

    if sw != 2:
        raise RuntimeError(f"Expected 16-bit PCM WAV, got {sw * 8}-bit")

    arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    if nch > 1:
        arr = arr.reshape(-1, nch).mean(axis=1)
    duration = len(arr) / float(sr) if sr > 0 else 0.0
    return arr, sr, duration


def ensure_canonical_audio_wav(src: Path, proj_dir: Path) -> Path:
    """
    Ensures projects/<slug>/input/audio.wav exists as standard 48kHz stereo PCM16 WAV
    so mix_audio.mjs and browser dev preview always work seamlessly.
    """
    input_dir = proj_dir / "input"
    input_dir.mkdir(parents=True, exist_ok=True)
    canonical = input_dir / "audio.wav"
    needs_convert = False

    if src.resolve() != canonical.resolve():
        needs_convert = True
    else:
        # Verify existing audio.wav is readable PCM16 (not 32-bit float WAV)
        try:
            with wave.open(str(canonical), "rb") as wf:
                if wf.getsampwidth() != 2:
                    needs_convert = True
        except Exception:
            needs_convert = True

    if needs_convert:
        tmp_out = input_dir / "_audio_pcm16_tmp.wav"
        ffmpeg_to_pcm16_wav(src, tmp_out, sample_rate=48000, channels=2)
        os.replace(tmp_out, canonical)

    return canonical


# ---------------------------------------------------------------------------
# 3. Whisper Loader (CUDA-first with Automatic Safe Fallback to CPU int8)
# ---------------------------------------------------------------------------
class WhisperRunner:
    def __init__(self, model_size: str = "base", force_cpu: bool = False, language: str = "en"):
        self.model_size = model_size
        self.force_cpu = force_cpu
        self.language = None if (not language or language.lower() == "auto") else language
        self.model = None
        self.device = None

    def _load(self, use_cpu: bool):
        if use_cpu:
            print(f"[prep] Memuat faster-whisper ({self.model_size}) pada CPU (int8)...")
            self.model = WhisperModel(self.model_size, device="cpu", compute_type="int8")
            self.device = "cpu"
        else:
            print(f"[prep] Memuat faster-whisper ({self.model_size}) pada CUDA (float16)...")
            self.model = WhisperModel(self.model_size, device="cuda", compute_type="float16")
            self.device = "cuda"

    def transcribe_words(self, wav_16k: Path, initial_prompt: str = None):
        if self.model is None:
            if self.force_cpu:
                self._load(use_cpu=True)
            else:
                try:
                    self._load(use_cpu=False)
                except Exception as exc:
                    print(f"[prep] CUDA tidak tersedia ({exc}); beralih ke CPU int8.")
                    self._load(use_cpu=True)

        audio_f32, sr, _ = read_wav_mono_float(wav_16k)
        if sr != 16000:
            raise RuntimeError(f"Expected 16000Hz WAV for Whisper, got {sr}Hz")

        def _run():
            segments, _info = self.model.transcribe(
                audio_f32,
                language=self.language,
                word_timestamps=True,
                vad_filter=False,
                condition_on_previous_text=True,
                initial_prompt=initial_prompt or None,
            )
            words = []
            for seg in segments:
                for w in seg.words or []:
                    txt = (w.word or "").strip()
                    if not txt:
                        continue
                    words.append(
                        {
                            "word": txt,
                            "start": round(float(w.start), 3),
                            "end": round(float(w.end), 3),
                        }
                    )
            return words

        try:
            return _run()
        except Exception as exc:
            if self.device == "cuda":
                print(f"[prep] Transkripsi CUDA gagal ({exc}); ulang otomatis dengan CPU int8...")
                self._load(use_cpu=True)
                return _run()
            raise


# ---------------------------------------------------------------------------
# 4. Speaker Alignment (segments.json OR script.txt SequenceMatcher)
# ---------------------------------------------------------------------------
def load_segments_json(proj_dir: Path):
    seg_path = resolve_existing(proj_dir / "input" / "segments.json", proj_dir / "segments.json")
    if not seg_path.exists():
        return None
    try:
        data = json.loads(seg_path.read_text(encoding="utf-8"))
        if isinstance(data, list) and len(data) > 0:
            cleaned = []
            for item in data:
                cleaned.append(
                    {
                        "speaker": normalize_speaker(str(item.get("speaker", "leo"))),
                        "start": float(item["start"]),
                        "end": float(item["end"]),
                    }
                )
            return cleaned
    except Exception as exc:
        print(f"  [WARN] segments.json tidak valid ({exc}), lanjut ke alignment script.txt.")
    return None


def align_words_to_script(whisper_words, script_tokens, custom_segments=None):
    """
    Maps Whisper word timestamps to script.txt speakers + clean punctuation,
    filtering out stray non-word noises (<yawn>/<chuckle>) that don't belong in subtitles.
    """
    if not whisper_words:
        return []

    # Case A: Exact segments.json provided by custom TTS app
    if custom_segments:
        out = []
        for w in whisper_words:
            mid = 0.5 * (w["start"] + w["end"])
            spk = "leo"
            for seg in custom_segments:
                if seg["start"] - 0.08 <= mid <= seg["end"] + 0.08:
                    spk = seg["speaker"]
                    break
            out.append(
                {
                    "word": w["word"],
                    "start": w["start"],
                    "end": w["end"],
                    "speaker": spk,
                    "sentence_end": bool(re.search(r"[.!?\"'\u201d]+$", w["word"])),
                }
            )
        # If script.txt also exists, apply clean casing/punctuation from script via alignment
        if script_tokens:
            _apply_clean_script_text(out, script_tokens)
        return out

    # Case B: No script.txt -> fallback all leo
    if not script_tokens:
        return [
            {
                "word": w["word"],
                "start": w["start"],
                "end": w["end"],
                "speaker": "leo",
                "sentence_end": bool(re.search(r"[.!?\"'\u201d]+$", w["word"])),
            }
            for w in whisper_words
        ]

    # Case C: SequenceMatcher alignment between script_tokens and whisper_words
    s_norms = [t["norm"] for t in script_tokens]
    w_norms = [clean_token(w["word"]) for w in whisper_words]

    matcher = difflib.SequenceMatcher(None, s_norms, w_norms, autojunk=False)
    aligned = []
    matched_w_indices = set()

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for si, wi in zip(range(i1, i2), range(j1, j2)):
                matched_w_indices.add(wi)
                st = script_tokens[si]
                ww = whisper_words[wi]
                aligned.append(
                    {
                        "word": st["word"],
                        "start": ww["start"],
                        "end": ww["end"],
                        "speaker": st["speaker"],
                        "sentence_end": st["sentence_end"],
                    }
                )
        elif tag == "replace":
            # Map script span onto whisper span proportionally (preserves technical spellings!)
            n_s = i2 - i1
            n_w = j2 - j1
            span_start = whisper_words[j1]["start"]
            span_end = whisper_words[j2 - 1]["end"]
            span_dur = max(0.08, span_end - span_start)
            for k in range(n_s):
                st = script_tokens[i1 + k]
                ws = span_start + (k / n_s) * span_dur
                we = span_start + ((k + 1) / n_s) * span_dur
                aligned.append(
                    {
                        "word": st["word"],
                        "start": round(ws, 3),
                        "end": round(we, 3),
                        "speaker": st["speaker"],
                        "sentence_end": st["sentence_end"],
                    }
                )
        elif tag == "delete":
            # Words in script missed by Whisper (rare): place cleanly in available gap
            n_s = i2 - i1
            next_start = whisper_words[j1]["start"] if j1 < len(whisper_words) else None
            if aligned:
                prev_end = aligned[-1]["end"]
                if next_start is None or next_start <= prev_end + 0.04:
                    avail = 0.14 * n_s
                else:
                    avail = min(next_start - prev_end, 0.32 * n_s)
                span_start = prev_end
            else:
                # Missed before the very first Whisper word: count backwards from next_start
                anchor = next_start if next_start is not None else 0.0
                avail = min(anchor, 0.24 * n_s) if anchor > 0.05 else 0.18 * n_s
                span_start = max(0.0, anchor - avail)
            for k in range(n_s):
                st = script_tokens[i1 + k]
                ws = span_start + (k / n_s) * avail
                we = span_start + ((k + 1) / n_s) * avail
                aligned.append(
                    {
                        "word": st["word"],
                        "start": round(ws, 3),
                        "end": round(we, 3),
                        "speaker": st["speaker"],
                        "sentence_end": st["sentence_end"],
                    }
                )
        elif tag == "insert":
            # Keep real multi-word speech (e.g. TTS retake/repeated phrase) so subtitles never go blank;
            # only drop tiny isolated 1-word non-speech artifacts (< 0.40s).
            n_w = j2 - j1
            ins_start = whisper_words[j1]["start"]
            ins_end = whisper_words[j2 - 1]["end"]
            ins_dur = ins_end - ins_start
            if n_w >= 2 or ins_dur >= 0.40:
                spk = (
                    aligned[-1]["speaker"]
                    if aligned
                    else (script_tokens[i1]["speaker"] if i1 < len(script_tokens) else "leo")
                )
                for wi in range(j1, j2):
                    ww = whisper_words[wi]
                    aligned.append(
                        {
                            "word": ww["word"],
                            "start": ww["start"],
                            "end": ww["end"],
                            "speaker": spk,
                            "sentence_end": bool(re.search(r"[.!?\"'\u201d]+$", ww["word"])),
                        }
                    )

    # Guarantee strictly monotonic, non-overlapping word timestamps
    min_word_dur = 0.06
    for idx in range(len(aligned)):
        if idx > 0:
            prev = aligned[idx - 1]
            cur = aligned[idx]
            if cur["start"] < prev["end"]:
                # If cur starts clearly after prev.start, trim prev.end down to cur.start
                if cur["start"] >= prev["start"] + min_word_dur:
                    prev["end"] = round(cur["start"], 3)
                else:
                    cur["start"] = round(prev["end"], 3)
        if aligned[idx]["end"] < aligned[idx]["start"] + min_word_dur:
            aligned[idx]["end"] = round(aligned[idx]["start"] + min_word_dur, 3)

    return aligned


def _apply_clean_script_text(aligned_words, script_tokens):
    s_norms = [t["norm"] for t in script_tokens]
    w_norms = [clean_token(w["word"]) for w in aligned_words]
    matcher = difflib.SequenceMatcher(None, s_norms, w_norms, autojunk=False)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for si, wi in zip(range(i1, i2), range(j1, j2)):
                aligned_words[wi]["word"] = script_tokens[si]["word"]
                aligned_words[wi]["sentence_end"] = script_tokens[si]["sentence_end"]


# ---------------------------------------------------------------------------
# 5. 24 fps Speaker-Gated Envelope Extraction (Lip-Sync 0..3 + Talk Bounce)
# ---------------------------------------------------------------------------
def build_speaker_intervals(aligned_words, custom_segments=None, pad_sec: float = 0.12):
    """Builds merged [start, end] speaking intervals per speaker for strict envelope gating."""
    if custom_segments:
        intervals = {"leo": [], "asker": []}
        for seg in custom_segments:
            intervals[seg["speaker"]].append((max(0.0, seg["start"] - 0.04), seg["end"] + 0.04))
        return intervals

    intervals = {"leo": [], "asker": []}
    for w in aligned_words:
        spk = w["speaker"]
        s = max(0.0, w["start"] - pad_sec)
        e = w["end"] + pad_sec
        if intervals[spk] and s <= intervals[spk][-1][1] + 0.18:
            prev_s, prev_e = intervals[spk][-1]
            intervals[spk][-1] = (prev_s, max(prev_e, e))
        else:
            intervals[spk].append((s, e))
    return intervals


def is_in_intervals(t: float, ivs) -> bool:
    for s, e in ivs:
        if s <= t <= e:
            return True
    return False


def compute_envelope_array(samples: np.ndarray, sr: int, total_frames: int, active_intervals=None):
    hop = max(1, int(round(sr / float(FPS))))
    rms_vals = np.zeros(total_frames, dtype=np.float32)

    for f in range(total_frames):
        i0 = f * hop
        i1 = min(len(samples), i0 + hop)
        if i0 < len(samples) and i1 > i0:
            seg = samples[i0:i1]
            rms_vals[f] = float(np.sqrt(np.mean(seg * seg)))

    # Adaptive normalization (robust against quiet or loud TTS voices)
    nz = rms_vals[rms_vals > 0.002]
    floor_v = float(np.percentile(nz, 10)) if len(nz) > 10 else 0.008
    peak_v = float(np.percentile(nz, 95)) if len(nz) > 10 else 0.12
    denom = max(0.015, peak_v - floor_v)

    frames = []
    prev_bounce = 0.0
    for f in range(total_frames):
        t = f / float(FPS)
        r = float(rms_vals[f])

        if active_intervals is not None and not is_in_intervals(t, active_intervals):
            norm = 0.0
        else:
            norm = max(0.0, min(1.0, (r - floor_v * 0.7) / denom))

        # 4 mouth shapes: 0=closed, 1=small, 2=round_o, 3=wide_a
        if norm < 0.08:
            mouth = 0
        elif norm < 0.30:
            mouth = 1
        elif norm < 0.62:
            mouth = 2
        else:
            mouth = 3

        # Smooth snappy Talk Bounce (fast attack, smooth release)
        target_bounce = norm if mouth > 0 else 0.0
        alpha = 0.65 if target_bounce > prev_bounce else 0.35
        bounce = prev_bounce + alpha * (target_bounce - prev_bounce)
        prev_bounce = bounce

        frames.append(
            {
                "frame": f,
                "rms": round(r, 4),
                "mouth": mouth,
                "bounce": round(bounce, 3),
            }
        )
    return frames


# ---------------------------------------------------------------------------
# 6. Subtitle Chunking (3-5 words, never crosses speaker, respects pauses)
# ---------------------------------------------------------------------------
def build_subtitle_chunks(aligned_words, max_words: int = 4, max_chars: int = 26, pause_break: float = 0.34):
    if not aligned_words:
        return []

    chunks = []
    cur = []
    cur_chars = 0

    def flush():
        nonlocal cur, cur_chars
        if not cur:
            return
        chunks.append(
            {
                "speaker": cur[0]["speaker"],
                "start": round(cur[0]["start"], 3),
                "end": round(cur[-1]["end"] + 0.16, 3),
                "words": [
                    {"w": item["word"], "s": round(item["start"], 3), "e": round(item["end"], 3)}
                    for item in cur
                ],
            }
        )
        cur = []
        cur_chars = 0

    for w in aligned_words:
        if cur:
            prev = cur[-1]
            speaker_changed = w["speaker"] != prev["speaker"]
            long_gap = (w["start"] - prev["end"]) >= pause_break
            too_many_words = len(cur) >= max_words
            too_many_chars = (cur_chars + 1 + len(w["word"])) > max_chars and len(cur) >= 2
            prev_sent_end = prev.get("sentence_end", False)
            # Also break cleanly after commas when chunk already has >= 3 words
            prev_clause_end = prev["word"].endswith(",") and len(cur) >= 3

            if speaker_changed or long_gap or too_many_words or too_many_chars or prev_sent_end or prev_clause_end:
                flush()

        cur.append(w)
        cur_chars += (1 if cur_chars > 0 else 0) + len(w["word"])

    flush()

    # Strictly prevent chunk overlaps AND keep every word inside its chunk [start, end]
    for i in range(len(chunks) - 1):
        next_start = chunks[i + 1]["start"]
        max_end = round(max(chunks[i]["start"] + 0.06, next_start - 0.015), 3)
        if chunks[i]["end"] > max_end:
            chunks[i]["end"] = max_end
        # Ensure last word end never exceeds chunk end
        last_w = chunks[i]["words"][-1]
        if last_w["e"] > chunks[i]["end"]:
            last_w["e"] = round(max(last_w["s"] + 0.04, chunks[i]["end"]), 3)
            chunks[i]["end"] = last_w["e"]

    return chunks


# ---------------------------------------------------------------------------
# 7. Auto Generators: blueprint.auto.json & timeline.txt
# ---------------------------------------------------------------------------
def build_blueprint_auto(project_slug: str, locked_duration: float, subtitle_chunks):
    return {
        "$auto_note": "GENERATED BY scripts/prep.py — DO NOT EDIT MANUALLY. Edit director.json instead.",
        "title": project_slug,
        "duration": locked_duration,
        "fps": FPS,
        "width": 1080,
        "height": 1920,
        "trueCenter": True,
        "hasVoiceover": True,
        "paletteMode": "real_life",
        "palette": {
            "ground": "#F3F0EA",
            "neutral": "#D6D2CA",
            "ink": "#25282D",
            "energy": "#E6B94F",
            "transmission": "#79B09F",
            "control": "#8A97D4",
            "accent": "#E8472A",
            "materials": {
                "frameAlloy": "#C2C7CE",
                "darkSteel": "#545B66",
                "machinedSteel": "#8C949F",
                "keySteel": "#D5DCE4",
                "rubberTire": "#383D46",
                "brassHardware": "#CCA95C",
                "whiteCeramic": "#EEECE6",
            },
        },
        "camera": {
            "fov": 38,
            "near": 0.2,
            "far": 65.0,
            "verticalDistanceScale": 2.15,
        },
        "outline": {
            "ssScale": 2.0,
            "widthPx": 1.2,
            "darkenFactor": 0.52,
            "inkMix": 0.28,
            "depthThresholdUnits": 0.12,
            "depthRelScale": 0.015,
            "normalThreshold": 0.28,
        },
        "subtitles": subtitle_chunks,
        "subtitlesStyle": {
            "bottomPct": 25,
            "sideMarginPx": 64,
            "fontFamily": "Inter",
            "fontSizePx": 50,
            "minFontSizePx": 42,
            "fontWeight": 700,
            "lineHeight": 1.22,
            "strokePx": 7,
            "strokeColor": "#F3F0EA",
            "textColor": "#25282D",
            "activeColor": "#E8472A",
            "upcomingOpacity": 0.42,
            "gapY": 8,
            "gapX": 18,
            "letterSpacingEm": -0.015,
            "popDurationSec": 0.10,
            "popOvershootScale": 1.07,
            "activeScale": 1.04,
        },
    }


def build_timeline_txt(project_slug: str, audio_dur: float, locked_dur: float, aligned_words, subtitle_chunks):
    total_frames = int(round(locked_dur * FPS))
    lines = [
        f"PROJECT: {project_slug}",
        f"AUDIO_DURATION: {audio_dur:.2f}s | LOCKED_VIDEO_DURATION: {locked_dur:.2f}s ({total_frames} frames @ {FPS} fps)",
        "",
        "=== DIALOGUE TIMELINE (Use these exact seconds for director.json) ===",
    ]

    # Group consecutive chunks by speaker & sentence beats
    for ch in subtitle_chunks:
        text = " ".join(w["w"] for w in ch["words"])
        spk = ch["speaker"].upper().ljust(5)
        lines.append(f"[{ch['start']:5.2f}s - {ch['end']:5.2f}s] {spk} | {text}")

    # Detect natural pauses >= 0.40s for silenceDrops / Dive-In / Cutaway transitions
    pauses = []
    for i in range(len(aligned_words) - 1):
        gap = aligned_words[i + 1]["start"] - aligned_words[i]["end"]
        if gap >= 0.40:
            pauses.append((aligned_words[i]["end"], aligned_words[i + 1]["start"], gap))

    lines.append("")
    lines.append("=== DETECTED PAUSES (>= 0.40s — ideal for silenceDrops / Dive-In / Cutaway) ===")
    if pauses:
        for ps, pe, dur in pauses:
            lines.append(f"  {ps:5.2f}s -> {pe:5.2f}s  ({dur:.2f}s gap)")
    else:
        lines.append("  (none >= 0.40s)")

    # Suggest 9 balanced gridAuditTimes
    grid_pts = [round(0.25 + (locked_dur - 0.45) * (i / 8.0), 2) for i in range(9)]
    lines.append("")
    lines.append(f"SUGGESTED gridAuditTimes: {json.dumps(grid_pts)}")
    return "\n".join(lines) + "\n"


# ---------------------------------------------------------------------------
# 8. Per-Project Execution & Batch Auto-Discovery
# ---------------------------------------------------------------------------
def export_srt_chunks(subtitle_chunks, out_path: Path):
    def fmt(sec: float) -> str:
        ms = int(round(max(0.0, float(sec)) * 1000))
        h = ms // 3600000
        m = (ms % 3600000) // 60000
        s = (ms % 60000) // 1000
        rem = ms % 1000
        return f"{h:02d}:{m:02d}:{s:02d},{rem:03d}"

    lines = []
    for idx, chunk in enumerate(subtitle_chunks or [], start=1):
        text = " ".join(str(w.get("w", "")).strip() for w in chunk.get("words", [])).strip()
        if not text:
            continue
        lines.append(f"{idx}\n{fmt(chunk['start'])} --> {fmt(chunk['end'])}\n{text}\n")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines), encoding="utf-8")


def probe_bgm_credit(proj_dir: Path) -> str:
    bgm_names = [
        "bgm.wav", "bgm.mp3", "bgm.m4a", "bgm.flac", "bgm.ogg",
        "custom_bgm.wav", "custom_bgm.mp3", "custom_bgm.m4a", "custom_bgm.flac", "custom_bgm.ogg",
    ]
    bgm_path = None
    for sdir in [proj_dir / "input", proj_dir, proj_dir / "assets" / "bgm"]:
        if not sdir.exists():
            continue
        for name in bgm_names:
            cand = sdir / name
            if cand.exists() and cand.stat().st_size > 0:
                bgm_path = cand
                break
        if bgm_path is not None:
            break
    if bgm_path is None:
        return ""
    try:
        res = subprocess.run(
            ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", str(bgm_path)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if res.returncode != 0 or not res.stdout:
            return ""
        tags = json.loads(res.stdout).get("format", {}).get("tags", {}) or {}
        lower_tags = {str(k).lower(): str(v).strip() for k, v in tags.items()}
        comment = lower_tags.get("comment-eng") or lower_tags.get("comment") or ""
        if comment and ("song:" in comment.lower() or "music provided by" in comment.lower()):
            return comment.replace("\r\n", "\n").strip() + "\n"
        title = lower_tags.get("title", "")
        artist = lower_tags.get("artist", "")
        if artist and title:
            return f"Song: {title if artist.lower() in title.lower() else f'{artist} - {title}'}\n"
        if title:
            return f"Song: {title}\n"
    except Exception:
        return ""
    return ""


def find_node_bin() -> str | None:
    node = shutil.which("node")
    if node:
        return node
    appdata = os.environ.get("APPDATA")
    if appdata:
        fnm_root = Path(appdata) / "fnm" / "node-versions"
        if fnm_root.exists():
            matches = sorted(fnm_root.glob("*/installation/node.exe"), reverse=True)
            if matches:
                return str(matches[0])
    return None


def run_youtube_meta_hook(slug: str) -> bool:
    script = ROOT / "scripts" / "youtube_meta.mjs"
    if not script.exists():
        return False
    node_bin = find_node_bin()
    if not node_bin:
        return False
    try:
        res = subprocess.run(
            [node_bin, str(script), f"--project={slug}"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if res.stderr:
            print(res.stderr.strip())
        return res.returncode == 0
    except Exception as exc:
        print(f"  [WARN] youtube_meta hook gagal dijalankan: {exc}")
        return False


def process_project(proj_dir: Path, runner: WhisperRunner, tail_sec: float):
    slug = proj_dir.name
    audio_info = find_project_audio(proj_dir)
    if not audio_info:
        print(f"  [SKIP] {slug}: tidak ditemukan file audio.")
        return False

    script_path = resolve_existing(proj_dir / "input" / "script.txt", proj_dir / "script.txt")
    script_tokens = parse_tts_script(script_path)
    custom_segments = load_segments_json(proj_dir)
    # Do NOT pass opening dialogue as initial_prompt: Whisper treats initial_prompt as
    # prior context and skips/shifts timestamps on the first 15-20 seconds of audio.
    prompt_hint = None

    print(f"\n[prep] Memproses projects\\{slug} (mode={audio_info['mode']})...")

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)

        if audio_info["mode"] == "dual":
            leo_pcm = tmp_path / "leo_48k.wav"
            asker_pcm = tmp_path / "asker_48k.wav"
            leo_16k = tmp_path / "leo_16k.wav"
            asker_16k = tmp_path / "asker_16k.wav"

            ffmpeg_to_pcm16_wav(audio_info["leo"], leo_pcm, 48000, 1)
            ffmpeg_to_pcm16_wav(audio_info["asker"], asker_pcm, 48000, 1)
            ffmpeg_to_pcm16_wav(audio_info["leo"], leo_16k, 16000, 1)
            ffmpeg_to_pcm16_wav(audio_info["asker"], asker_16k, 16000, 1)

            leo_samp, sr_l, dur_l = read_wav_mono_float(leo_pcm)
            asker_samp, sr_a, dur_a = read_wav_mono_float(asker_pcm)
            audio_dur = max(dur_l, dur_a)

            w_leo = runner.transcribe_words(leo_16k, prompt_hint)
            w_asker = runner.transcribe_words(asker_16k, prompt_hint)
            aligned = []
            for w in w_leo:
                aligned.append({**w, "speaker": "leo", "sentence_end": bool(re.search(r"[.!?\"'\u201d]+$", w["word"]))})
            for w in w_asker:
                aligned.append({**w, "speaker": "asker", "sentence_end": bool(re.search(r"[.!?\"'\u201d]+$", w["word"]))})
            aligned.sort(key=lambda x: x["start"])

            locked_dur = round(math.ceil((audio_dur + tail_sec) * FPS) / float(FPS), 2)
            total_frames = int(round(locked_dur * FPS))
            env_leo = compute_envelope_array(leo_samp, sr_l, total_frames, active_intervals=None)
            env_asker = compute_envelope_array(asker_samp, sr_a, total_frames, active_intervals=None)

        else:
            canonical_wav = ensure_canonical_audio_wav(audio_info["file"], proj_dir)
            wav_16k = tmp_path / "single_16k.wav"
            ffmpeg_to_pcm16_wav(canonical_wav, wav_16k, 16000, 1)

            samples, sr, audio_dur = read_wav_mono_float(canonical_wav)
            raw_words = runner.transcribe_words(wav_16k, prompt_hint)
            aligned = align_words_to_script(raw_words, script_tokens, custom_segments=custom_segments)

            locked_dur = round(math.ceil((audio_dur + tail_sec) * FPS) / float(FPS), 2)
            total_frames = int(round(locked_dur * FPS))

            intervals = build_speaker_intervals(aligned, custom_segments=custom_segments)
            env_leo = compute_envelope_array(samples, sr, total_frames, active_intervals=intervals["leo"])
            env_asker = compute_envelope_array(samples, sr, total_frames, active_intervals=intervals["asker"])

    # Build outputs
    subtitle_chunks = build_subtitle_chunks(aligned)
    bp_auto = build_blueprint_auto(slug, locked_dur, subtitle_chunks)
    timeline_txt = build_timeline_txt(slug, audio_dur, locked_dur, aligned, subtitle_chunks)

    timestamps_payload = {
        "project": slug,
        "audioDuration": round(audio_dur, 3),
        "lockedDuration": locked_dur,
        "words": [
            {"word": w["word"], "start": w["start"], "end": w["end"], "speaker": w["speaker"]}
            for w in aligned
        ],
    }

    envelope_payload = {
        "fps": FPS,
        "duration": locked_dur,
        "leo": env_leo,
        "asker": env_asker,
    }

    build_dir = proj_dir / ".build"
    input_dir = proj_dir / "input"
    build_dir.mkdir(parents=True, exist_ok=True)
    input_dir.mkdir(parents=True, exist_ok=True)

    (build_dir / "timestamps.json").write_text(json.dumps(timestamps_payload, indent=2), encoding="utf-8")
    (build_dir / "vo_envelope.json").write_text(json.dumps(envelope_payload), encoding="utf-8")
    (build_dir / "blueprint.auto.json").write_text(json.dumps(bp_auto, indent=2), encoding="utf-8")
    (build_dir / "timeline.txt").write_text(timeline_txt, encoding="utf-8")
    export_srt_chunks(subtitle_chunks, proj_dir / "out" / "subtitles.srt")

    credit_candidates = [
        input_dir / "song-credit.txt",
        input_dir / "song_credit.txt",
        proj_dir / "song-credit.txt",
        proj_dir / "song_credit.txt",
    ]
    created_credit = False
    if not any(c.exists() for c in credit_candidates):
        probed_credit = probe_bgm_credit(proj_dir)
        (input_dir / "song-credit.txt").write_text(probed_credit, encoding="utf-8")
        created_credit = True

    meta_updated = run_youtube_meta_hook(slug)

    leo_words = sum(1 for w in aligned if w["speaker"] == "leo")
    asker_words = sum(1 for w in aligned if w["speaker"] == "asker")
    align_src = "segments.json" if custom_segments else ("script.txt" if script_tokens else "single-speaker")
    print(
        f"  [OK] Durasi audio={audio_dur:.2f}s -> locked={locked_dur:.2f}s | "
        f"Kata: {len(aligned)} (LEO={leo_words}, ASKER={asker_words}, via {align_src}) | "
        f"Chunks={len(subtitle_chunks)}"
    )
    outputs = [
        ".build/timestamps.json",
        ".build/vo_envelope.json",
        ".build/blueprint.auto.json",
        ".build/timeline.txt",
        "out/subtitles.srt",
    ]
    if created_credit:
        outputs.append("input/song-credit.txt")
    if meta_updated:
        outputs.append("out/youtube-metadata.txt")
    print(f"  [OK] Output: {', '.join(outputs)}")
    return True


def needs_prep(proj_dir: Path, force: bool) -> bool:
    if force:
        return True
    auto_bp = resolve_existing(proj_dir / ".build" / "blueprint.auto.json", proj_dir / "blueprint.auto.json")
    if not auto_bp.exists():
        return True
    out_mtime = auto_bp.stat().st_mtime
    audio_info = find_project_audio(proj_dir)
    if not audio_info:
        return False

    watched = []
    if audio_info["mode"] == "dual":
        watched.extend([audio_info["leo"], audio_info["asker"]])
    else:
        watched.append(audio_info["file"])
    for extra in ["script.txt", "segments.json"]:
        for sdir in [proj_dir / "input", proj_dir]:
            ep = sdir / extra
            if ep.exists():
                watched.append(ep)

    return any(p.stat().st_mtime > out_mtime for p in watched)


def main():
    parser = argparse.ArgumentParser(description="Batch VO prep -> timestamps, speaker-gated envelope, blueprint.auto.json, timeline.txt & song-credit.txt")
    parser.add_argument("--project", default=None, help="Process a specific project folder inside projects/")
    parser.add_argument("--force", action="store_true", help="Re-process even if blueprint.auto.json is up to date")
    parser.add_argument("--model", default="base", help="Whisper model size (tiny, base, small, medium)")
    parser.add_argument("--lang", default="en", help="Whisper language code (e.g. en, id, or auto for auto-detect)")
    parser.add_argument("--cpu", action="store_true", help="Force CPU int8 instead of trying CUDA")
    parser.add_argument("--tail", type=float, default=0.40, help="Breathing tail seconds added after audio end (default 0.40)")
    args = parser.parse_args()

    if args.project:
        target = PROJECTS_DIR / args.project
        if not target.exists():
            print(f"[prep] Folder proyek tidak ditemukan: {target}")
            sys.exit(1)
        targets = [target]
    else:
        if not PROJECTS_DIR.exists():
            print("[prep] Folder projects/ belum ada.")
            sys.exit(1)
        targets = []
        for p in sorted(PROJECTS_DIR.iterdir()):
            if not p.is_dir() or p.name.startswith("00-"):
                continue
            if find_project_audio(p) and needs_prep(p, args.force):
                targets.append(p)

    if not targets:
        print("[prep] Tidak ada proyek baru yang perlu diproses. (Pakai --force untuk memproses ulang, atau --project=<nama>).")
        sys.exit(0)

    runner = WhisperRunner(model_size=args.model, force_cpu=args.cpu, language=args.lang)
    ok_count = 0
    for proj_dir in targets:
        if process_project(proj_dir, runner, tail_sec=args.tail):
            ok_count += 1

    print(f"\n[prep] Selesai: {ok_count}/{len(targets)} proyek siap masuk Antigravity.")
    print("Langkah berikutnya di Antigravity: cukup ketik 'Bangun episode <SLUG>' (membaca timeline.txt, DIRECTOR_SCHEMA.json, dan cheatsheet.md -> bangun scene.js + director.json).")


if __name__ == "__main__":
    main()