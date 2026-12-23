# scripts/transcribe.py
# [DEPRECATED — LEGACY] Replaced by scripts/prep.py (npm run prep), which aligns speakers
# from script.txt and generates blueprint.auto.json, timeline.txt, timestamps.json & vo_envelope.json.
# Kept only for backward compatibility; prefer: npm run prep -- --project=01-nama-topik

import argparse
import json
import wave
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent


def read_wav_mono(wav_path: Path):
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)

    if sw == 2:
        data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    elif sw == 4:
        data = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2147483648.0
    else:
        raise ValueError(f"Unsupported WAV sample width: {sw * 8}-bit")

    if nch > 1:
        data = data.reshape(-1, nch).mean(axis=1)
    return data, sr


def compute_envelope_24fps(samples: np.ndarray, sr: int, fps: int = 24):
    if len(samples) == 0:
        return []
    frame_len = max(1, int(round(sr / fps)))
    n_frames = int(np.ceil(len(samples) / frame_len))
    rms_list = []

    for i in range(n_frames):
        seg = samples[i * frame_len : (i + 1) * frame_len]
        rms = float(np.sqrt(np.mean(seg * seg))) if len(seg) > 0 else 0.0
        rms_list.append(rms)

    arr = np.array(rms_list, dtype=np.float32)
    # Normalize against 96th percentile so isolated loud plosives don't crush normal speech
    ref = float(np.percentile(arr, 96)) if np.max(arr) > 1e-5 else 1.0
    ref = max(ref, 1e-4)

    out = []
    for idx, val in enumerate(arr):
        norm = min(1.0, float(val / ref))
        if norm < 0.08:
            mouth = 0
            bounce = 0.0
        elif norm < 0.32:
            mouth = 1
            bounce = round(norm * 0.65, 3)
        elif norm < 0.65:
            # Alternate small/round_o subtly on mid-level syllables
            mouth = 2 if (idx % 3 == 0) else 1
            bounce = round(norm * 0.85, 3)
        else:
            mouth = 3
            bounce = round(min(1.0, norm), 3)
        out.append({"mouth": mouth, "bounce": bounce})
    return out


def transcribe_file(audio_path: Path, model_size: str, device: str, speaker: str):
    from faster_whisper import WhisperModel

    compute_type = "float16" if device == "cuda" else "int8"
    model = WhisperModel(model_size, device=device, compute_type=compute_type)
    segments, info = model.transcribe(str(audio_path), word_timestamps=True, vad_filter=True)

    words = []
    for seg in segments:
        if not seg.words:
            continue
        for w in seg.words:
            txt = w.word.strip()
            if not txt:
                continue
            words.append({
                "w": txt,
                "s": round(float(w.start), 3),
                "e": round(float(w.end), 3),
                "speaker": speaker
            })
    return words, round(float(info.duration), 3)


def main():
    print("[DEPRECATED] scripts/transcribe.py sudah digantikan oleh scripts/prep.py (gunakan: npm run prep -- --project=<SLUG>).")
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", required=True, help="Project folder name under projects/")
    parser.add_argument("--model", default="base", help="Whisper model: tiny, base, small, medium")
    parser.add_argument("--device", default="cpu", help="cpu or cuda")
    parser.add_argument("--fps", type=int, default=24)
    args = parser.parse_args()

    proj_dir = ROOT / "projects" / args.project
    if not proj_dir.exists():
        raise SystemExit(f"Project folder not found: {proj_dir}")

    leo_wav = proj_dir / "audio_leo.wav"
    asker_wav = proj_dir / "audio_asker.wav"
    main_wav = proj_dir / "audio.wav"

    all_words = []
    duration = 0.0
    envelope = {"fps": args.fps, "leo": [], "asker": []}

    if leo_wav.exists() or asker_wav.exists():
        # Dual-stem mode: cleanest separation for Leo & Asker lip-sync
        if leo_wav.exists():
            print(f"[transcribe] Processing {leo_wav.name} (speaker=leo)...")
            w_leo, d_leo = transcribe_file(leo_wav, args.model, args.device, "leo")
            all_words.extend(w_leo)
            duration = max(duration, d_leo)
            samples, sr = read_wav_mono(leo_wav)
            envelope["leo"] = compute_envelope_24fps(samples, sr, args.fps)

        if asker_wav.exists():
            print(f"[transcribe] Processing {asker_wav.name} (speaker=asker)...")
            w_ask, d_ask = transcribe_file(asker_wav, args.model, args.device, "asker")
            all_words.extend(w_ask)
            duration = max(duration, d_ask)
            samples, sr = read_wav_mono(asker_wav)
            envelope["asker"] = compute_envelope_24fps(samples, sr, args.fps)

        all_words.sort(key=lambda x: x["s"])
    elif main_wav.exists():
        # Single-track mode: defaults speaker to leo (can be tagged per line in blueprint.json)
        print(f"[transcribe] Processing {main_wav.name}...")
        all_words, duration = transcribe_file(main_wav, args.model, args.device, "leo")
        samples, sr = read_wav_mono(main_wav)
        env = compute_envelope_24fps(samples, sr, args.fps)
        envelope["leo"] = env
        envelope["asker"] = env
    else:
        raise SystemExit(f"No audio.wav (or audio_leo.wav / audio_asker.wav) found in {proj_dir}")

    ts_out = proj_dir / "timestamps.json"
    env_out = proj_dir / "vo_envelope.json"

    ts_payload = {
        "project": args.project,
        "duration": duration,
        "wordCount": len(all_words),
        "words": all_words
    }
    ts_out.write_text(json.dumps(ts_payload, indent=2), encoding="utf-8")
    env_out.write_text(json.dumps(envelope), encoding="utf-8")

    print(f"OK: Saved {ts_out} ({len(all_words)} words, {duration}s)")
    print(f"OK: Saved {env_out} ({len(envelope['leo'])} frames @ {args.fps} fps)")


if __name__ == "__main__":
    main()