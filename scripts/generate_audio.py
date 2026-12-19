# scripts/generate_audio.py
# Procedural stereo 48kHz audio stem generator (Hook SFX t=0.0s, fault vs solved score,
# silence drops, seamless loop tail fold) + SRT subtitle exporter.
# Usage: .venv\Scripts\python.exe scripts\generate_audio.py --project=00-sandbox-test

import argparse
import json
import math
import wave
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 48000


def write_wav_stereo(path: Path, stereo: np.ndarray):
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(stereo, -0.98, 0.98)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def read_wav_stereo_resample(path: Path) -> np.ndarray | None:
    if not path.exists():
        return None
    with wave.open(str(path), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())
    if sw == 2:
        data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    elif sw == 4:
        data = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2147483648.0
    else:
        return None
    if nch == 1:
        stereo = np.stack([data, data], axis=1)
    else:
        stereo = data.reshape(-1, nch)[:, :2]
    if sr != SR and len(stereo) > 1:
        n_new = int(round(len(stereo) * SR / sr))
        x_old = np.linspace(0, 1, len(stereo), endpoint=False)
        x_new = np.linspace(0, 1, n_new, endpoint=False)
        left = np.interp(x_new, x_old, stereo[:, 0])
        right = np.interp(x_new, x_old, stereo[:, 1])
        stereo = np.stack([left, right], axis=1).astype(np.float32)
    return stereo


def mix_into(buf: np.ndarray, sig_mono: np.ndarray, start_sec: float, gain: float = 1.0, pan: float = 0.0):
    i0 = int(round(start_sec * SR))
    if i0 >= len(buf) or len(sig_mono) == 0:
        return
    if i0 < 0:
        sig_mono = sig_mono[-i0:]
        i0 = 0
    n = min(len(sig_mono), len(buf) - i0)
    if n <= 0:
        return
    p = max(-1.0, min(1.0, float(pan)))
    gl = gain * math.cos((p + 1.0) * math.pi * 0.25)
    gr = gain * math.sin((p + 1.0) * math.pi * 0.25)
    seg = sig_mono[:n]
    buf[i0 : i0 + n, 0] += seg * gl
    buf[i0 : i0 + n, 1] += seg * gr


def synth_sfx(sfx_type: str, dur: float = 0.35, rng=None) -> np.ndarray:
    if rng is None:
        rng = np.random.default_rng(42)
    n = max(128, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float32) / SR

    if sfx_type in ("leak_hiss_snap", "hook_snap", "jam_click"):
        # Instant t=0.0s crisp metallic snap + tight filtered air hiss (zero leading silence)
        snap = np.sin(2 * np.pi * (1650 * np.exp(-t * 45) + 280) * t) * np.exp(-t * 55)
        noise = rng.normal(0, 1, n).astype(np.float32)
        hp = np.concatenate([[0.0], np.diff(noise)])
        hiss = hp * np.exp(-t * 11.0) * 0.42
        sig = snap * 0.85 + hiss
    elif sfx_type == "click_snap":
        # Realistic double-transient ballpoint pen click (plastic detent + spring seat)
        c1 = (np.sin(2 * np.pi * 2450 * t) + 0.65 * np.sin(2 * np.pi * 4100 * t)) * np.exp(-t * 95.0)
        t2 = np.maximum(0.0, t - 0.032)
        m2 = (t >= 0.032).astype(np.float32)
        c2 = (np.sin(2 * np.pi * 1920 * t2) + 0.55 * np.sin(2 * np.pi * 3350 * t2)) * np.exp(-t2 * 80.0) * m2
        noise = rng.normal(0, 1, n).astype(np.float32)
        burst = np.diff(noise, prepend=0.0) * (np.exp(-t * 110.0) * 0.45 + np.exp(-t2 * 95.0) * m2 * 0.35)
        sig = c1 * 0.72 + c2 * 0.88 + burst
    elif sfx_type == "ratchet_slide":
        # Tight multi-tooth mechanical ratchet burst
        sig = np.zeros(n, dtype=np.float32)
        clicks = 5
        spacing = max(0.022, min(0.048, dur / (clicks + 1)))
        for idx in range(clicks):
            dt = np.maximum(0.0, t - idx * spacing)
            mask = (t >= idx * spacing).astype(np.float32)
            f0 = 1550.0 + idx * 140.0
            sig += (np.sin(2 * np.pi * f0 * dt) + 0.45 * np.sin(2 * np.pi * (f0 * 1.9) * dt)) * np.exp(-dt * 105.0) * mask * (0.65 / clicks)
    elif sfx_type == "spring_twang":
        # Compact helical spring tension release
        f_sweep = 260.0 + 180.0 * np.exp(-t * 14.0)
        sig = (np.sin(2 * np.pi * f_sweep * t) + 0.35 * np.sin(2 * np.pi * f_sweep * 2.12 * t)) * np.exp(-t * 9.5)
    elif sfx_type == "air_hiss":
        noise = rng.normal(0, 1, n).astype(np.float32)
        hp = np.diff(noise, prepend=0.0)
        env = np.sin(np.pi * np.clip(t / max(0.05, dur), 0, 1)) ** 0.85
        sig = hp * env * 0.6
    elif sfx_type == "heavy_clunk":
        # Low-mid metallic latch slam (torque wrench / fuel valve shutoff)
        thump = np.sin(2 * np.pi * (165.0 * np.exp(-t * 28.0) + 65.0) * t) * np.exp(-t * 24.0)
        clink = np.sin(2 * np.pi * 1380.0 * t) * np.exp(-t * 72.0) * 0.45
        sig = thump * 0.9 + clink
    elif sfx_type == "cut_swish":
        noise = rng.normal(0, 1, n).astype(np.float32)
        env = np.sin(np.pi * np.clip(t / max(0.05, dur), 0, 1)) ** 1.4
        sweep = np.sin(2 * np.pi * (420 + 980 * (t / max(0.05, dur))) * t) * 0.22
        sig = (np.diff(noise, prepend=0.0) * 0.35 + sweep) * env
    elif sfx_type == "pop_shrink":
        # Playful downward-then-pop cartoon paper shrink for Leo Dive-In
        f = 520 * np.exp(-t * 8.0) + 190
        env = np.exp(-t * 16.0)
        sig = np.sin(2 * np.pi * np.cumsum(f) / SR) * env * 0.75
    elif sfx_type in ("lock_chime", "solved_chime", "dye_ping"):
        freqs = [523.25, 659.25, 783.99] if sfx_type != "dye_ping" else [587.33, 880.0]
        sig = np.zeros(n, dtype=np.float32)
        for idx, f in enumerate(freqs):
            delay = idx * 0.03
            dt = np.maximum(0.0, t - delay)
            mask = (t >= delay).astype(np.float32)
            sig += np.sin(2 * np.pi * f * dt) * np.exp(-dt * 8.5) * mask * (0.45 / len(freqs))
    elif sfx_type == "card_pop":
        # Crisp upward resonant UI pop for question / hypothesis topCard
        f = 420.0 + 340.0 * (1.0 - np.exp(-t * 28.0))
        body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 22.0) * 0.72
        click = np.sin(2 * np.pi * 2200.0 * t) * np.exp(-t * 120.0) * 0.35
        sig = body + click
    elif sfx_type == "card_stamp":
        # Tactile mechanical stamp + metallic detent for fact / debunk topCard
        thump = np.sin(2 * np.pi * (210.0 * np.exp(-t * 32.0) + 92.0) * t) * np.exp(-t * 26.0) * 0.80
        detent = (np.sin(2 * np.pi * 1850.0 * t) + 0.4 * np.sin(2 * np.pi * 3200.0 * t)) * np.exp(-t * 85.0) * 0.42
        sig = thump + detent
    elif sfx_type == "card_legend":
        # Soft airy shimmer + clean two-note mechanical chime for cutaway color legend
        sig = np.zeros(n, dtype=np.float32)
        for idx, f in enumerate([523.25, 659.25]):
            delay = idx * 0.038
            dt = np.maximum(0.0, t - delay)
            mask = (t >= delay).astype(np.float32)
            sig += (np.sin(2 * np.pi * f * dt) + 0.25 * np.sin(2 * np.pi * f * 2.0 * dt)) * np.exp(-dt * 12.0) * mask * 0.42
        noise = rng.normal(0, 1, n).astype(np.float32)
        air = np.diff(noise, prepend=0.0) * np.sin(np.pi * np.clip(t / max(0.05, dur), 0, 1)) * 0.14
        sig += air
    elif sfx_type == "step_tick":
        # Precision micro-ratchet UI tick for step progression topCards
        sig = (np.sin(2 * np.pi * 1520.0 * t) + 0.55 * np.sin(2 * np.pi * 3040.0 * t)) * np.exp(-t * 95.0)
    else:
        # Crisp mechanical metallic tick fallback
        sig = (np.sin(2 * np.pi * 1200 * t) + 0.5 * np.sin(2 * np.pi * 2700 * t)) * np.exp(-t * 60.0)

    peak = float(np.max(np.abs(sig))) + 1e-6
    return (sig / peak * 0.85).astype(np.float32)


def build_score(bp: dict, duration: float, rng) -> np.ndarray:
    total_n = int(round(duration * SR))
    buf = np.zeros((total_n, 2), dtype=np.float32)
    t_all = np.arange(total_n, dtype=np.float32) / SR
    audio_theme = str(bp.get("audioTheme") or "default_marimba").strip().lower()

    # Theme-specific musical scale & rhythm profiles so episodes don't sound identical
    theme_profiles = {
        "default_marimba": {
            "fault_hz": (110.0, 116.54),
            "neutral_hz": 146.83,
            "solved_notes": [261.63, 329.63, 392.00, 523.25, 392.00, 329.63],
            "step_sec": 0.28,
            "bass_hz": 130.81,
            "decay": 7.0,
            "harm2": 0.25,
        },
        "playful_pluck": {
            "fault_hz": (146.83, 155.56),
            "neutral_hz": 164.81,
            "solved_notes": [293.66, 369.99, 440.00, 587.33, 440.00, 493.88],
            "step_sec": 0.22,
            "bass_hz": 146.83,
            "decay": 11.5,
            "harm2": 0.40,
        },
        "workshop_perc": {
            "fault_hz": (98.0, 103.83),
            "neutral_hz": 130.81,
            "solved_notes": [196.00, 246.94, 293.66, 392.00, 329.63, 293.66],
            "step_sec": 0.25,
            "bass_hz": 98.00,
            "decay": 9.5,
            "harm2": 0.35,
        },
        "blueprint_pulse": {
            "fault_hz": (123.47, 130.81),
            "neutral_hz": 164.81,
            "solved_notes": [329.63, 392.00, 493.88, 659.25, 493.88, 392.00],
            "step_sec": 0.32,
            "bass_hz": 164.81,
            "decay": 6.0,
            "harm2": 0.18,
        },
    }
    prof = theme_profiles.get(audio_theme, theme_profiles["default_marimba"])

    # Layer subtle fault vs solved mood textures
    for st in bp.get("audioStates", []):
        s0 = max(0.0, float(st.get("start", 0.0)))
        s1 = min(duration, float(st.get("end", duration)))
        if s1 <= s0:
            continue
        i0 = int(round(s0 * SR))
        i1 = int(round(s1 * SR))
        t = t_all[i0:i1] - s0
        n = len(t)
        if n == 0:
            continue

        # Smooth crossfade envelope (no fade-in at t=0.0 so Hook Beat feels immediate)
        env = np.ones(n, dtype=np.float32)
        fade_n = min(int(0.18 * SR), n // 3)
        if s0 > 0.05 and fade_n > 0:
            env[:fade_n] = np.linspace(0.0, 1.0, fade_n)
        if fade_n > 0:
            env[-fade_n:] = np.linspace(1.0, 0.0, fade_n)

        state = st.get("state", "neutral")
        if state == "fault":
            f0, f1 = prof["fault_hz"]
            trem = 0.55 + 0.45 * np.sin(2 * np.pi * 6.5 * t)
            pad = (np.sin(2 * np.pi * f0 * t) * 0.55 + np.sin(2 * np.pi * f1 * t) * 0.28) * trem * 0.08
            tick_grid = np.zeros(n, dtype=np.float32)
            step = int(prof["step_sec"] * SR)
            tick_wave = synth_sfx("tick", 0.04, rng) * 0.11
            for pos in range(0, n, step):
                m = min(len(tick_wave), n - pos)
                tick_grid[pos : pos + m] += tick_wave[:m]
            seg = (pad + tick_grid) * env
            buf[i0:i1, 0] += seg
            buf[i0:i1, 1] += seg * 0.96
        elif state == "solved":
            notes = prof["solved_notes"]
            seg_l = np.zeros(n, dtype=np.float32)
            seg_r = np.zeros(n, dtype=np.float32)
            step_n = int(prof["step_sec"] * SR)
            for idx, pos in enumerate(range(0, n, step_n)):
                freq = notes[idx % len(notes)]
                dn = min(int(0.45 * SR), n - pos)
                dt = np.arange(dn, dtype=np.float32) / SR
                pl = (np.sin(2 * np.pi * freq * dt) + prof["harm2"] * np.sin(2 * np.pi * freq * 2 * dt)) * np.exp(-dt * prof["decay"]) * 0.14
                pan = -0.25 if idx % 2 == 0 else 0.25
                seg_l[pos : pos + dn] += pl * (1.0 - pan * 0.5)
                seg_r[pos : pos + dn] += pl * (1.0 + pan * 0.5)
            bass = np.sin(2 * np.pi * prof["bass_hz"] * t) * 0.055
            buf[i0:i1, 0] += (seg_l + bass) * env
            buf[i0:i1, 1] += (seg_r + bass) * env
        else:
            # Neutral dissection bed: minimal soft rhythmic pulse
            pulse = 0.75 + 0.25 * np.sin(2 * np.pi * (1.0 / (prof["step_sec"] * 2.0)) * t)
            pad = np.sin(2 * np.pi * prof["neutral_hz"] * t) * 0.042 * pulse * env
            buf[i0:i1, 0] += pad
            buf[i0:i1, 1] += pad

    # Apply intentional silence drops before climax fix
    for sd in bp.get("silenceDrops", []):
        s0 = max(0.0, float(sd.get("start", 0.0)))
        s1 = min(duration, float(sd.get("end", 0.0)))
        if s1 <= s0:
            continue
        floor_lin = 10.0 ** (float(sd.get("floorDb", -40.0)) / 20.0)
        i0 = int(round(s0 * SR))
        i1 = int(round(s1 * SR))
        n = i1 - i0
        ramp = min(int(0.08 * SR), n // 3)
        duck = np.full(n, floor_lin, dtype=np.float32)
        if ramp > 0:
            duck[:ramp] = np.linspace(1.0, floor_lin, ramp)
            duck[-ramp:] = np.linspace(floor_lin, 1.0, ramp)
        buf[i0:i1, 0] *= duck
        buf[i0:i1, 1] *= duck

    # Seamless loop tail fold: fold last ~0.08s smoothly into t=0.0s
    if bp.get("ending", {}).get("mode") == "seamless_loop":
        fold_sec = float(bp.get("ending", {}).get("loopTailFoldSec", 0.08))
        fold_n = min(int(round(fold_sec * SR)), total_n // 4)
        if fold_n > 16:
            fade = np.linspace(1.0, 0.0, fold_n, dtype=np.float32)[:, None]
            buf[:fold_n] += buf[-fold_n:] * fade * 0.5
            buf[-fold_n:] *= fade

    return buf


def export_srt(bp: dict, out_path: Path):
    def fmt(sec: float) -> str:
        ms = int(round(max(0.0, sec) * 1000))
        h = ms // 3600000
        m = (ms % 3600000) // 60000
        s = (ms % 60000) // 1000
        rem = ms % 1000
        return f"{h:02d}:{m:02d}:{s:02d},{rem:03d}"

    lines = []
    for idx, chunk in enumerate(bp.get("subtitles", []), start=1):
        text = " ".join(w.get("w", "") for w in chunk.get("words", [])).strip()
        if not text:
            continue
        lines.append(f"{idx}\n{fmt(chunk['start'])} --> {fmt(chunk['end'])}\n{text}\n")
    out_path.write_text("\n".join(lines), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", required=True)
    args = parser.parse_args()

    proj_dir = ROOT / "projects" / args.project
    bp_path = proj_dir / "blueprint.json"
    if not bp_path.exists():
        raise SystemExit(f"Missing blueprint.json: {bp_path}")

    bp = json.loads(bp_path.read_text(encoding="utf-8"))
    duration = float(bp.get("duration", 10.0))
    total_n = int(round(duration * SR))
    rng = np.random.default_rng(1337)

    sfx_buf = np.zeros((total_n, 2), dtype=np.float32)

    def resolve_sfx_file(cue_obj: dict, fallback_type: str):
        custom = None
        f_rel = cue_obj.get("file")
        if f_rel:
            for cand in [proj_dir / f_rel, proj_dir / "assets" / "sfx" / f_rel]:
                custom = read_wav_stereo_resample(cand)
                if custom is not None:
                    return custom
        if fallback_type:
            for cand in [
                proj_dir / "assets" / "sfx" / f"{fallback_type}.wav",
                ROOT / "assets" / "sfx_custom" / f"{fallback_type}.wav",
            ]:
                custom = read_wav_stereo_resample(cand)
                if custom is not None:
                    return custom
        return None

    # 1. Instant t=0.0s Hook SFX
    hook = bp.get("hookSfx", {})
    if hook.get("enabled", True):
        custom = resolve_sfx_file(hook, hook.get("type", ""))
        if custom is not None:
            sig = custom.mean(axis=1)
        else:
            sig = synth_sfx(hook.get("type", "leak_hiss_snap"), float(hook.get("durationSec", 0.32)), rng)
        mix_into(sfx_buf, sig, float(hook.get("time", 0.0)), float(hook.get("gain", 0.92)), float(hook.get("pan", 0.0)))

    # 2. Scheduled SFX cues (now supports per-cue custom "file" foley!)
    for cue in bp.get("sfx", []):
        stype = cue.get("type", "tick")
        custom = resolve_sfx_file(cue, stype)
        sig = custom.mean(axis=1) if custom is not None else synth_sfx(stype, float(cue.get("durationSec", 0.35)), rng)
        mix_into(sfx_buf, sig, float(cue.get("t", 0.0)), float(cue.get("gain", 0.7)), float(cue.get("pan", 0.0)))

    # 3. Subtle pitched chime on spherical dye events
    for d in bp.get("dyeEvents", []):
        sig = synth_sfx("dye_ping", 0.45, rng)
        mix_into(sfx_buf, sig, float(d.get("start", 0.0)), 0.35, 0.0)

    # 4. Automatic UI/mechanical SFX for time-windowed topCards[] (respects collision guard & per-card overrides)
    hook_beat = bp.get("hookBeat", {})
    hook_on = bool(hook_beat.get("enabled", False))
    hook_s = float(hook_beat.get("start", 0.0))
    hook_e = float(hook_beat.get("end", 2.6))
    comps_list = bp.get("comparisons", [])
    manual_sfx_times = [float(c.get("t", -99.0)) for c in bp.get("sfx", [])]

    variant_defaults = {
        "question": ("card_pop", 0.42, 0.20),
        "fact": ("card_stamp", 0.48, 0.24),
        "legend": ("card_legend", 0.40, 0.30),
        "steps": ("step_tick", 0.38, 0.12),
    }

    for tc in bp.get("topCards", []):
        sfx_opt = tc.get("sfx")
        if sfx_opt is False or (isinstance(sfx_opt, str) and sfx_opt.strip().lower() == "none"):
            continue
        t_start = float(tc.get("start", 0.0))
        t_end = float(tc.get("end", 0.0))
        if t_end <= t_start:
            continue
        # Skip if suppressed visually by active hookBeat or comparison readout
        if hook_on and hook_s <= t_start <= hook_e:
            continue
        if any(float(cp.get("start", -1.0)) <= t_start <= float(cp.get("end", -1.0)) for cp in comps_list):
            continue

        variant = str(tc.get("variant") or "fact").strip().lower()
        def_type, def_gain, def_dur = variant_defaults.get(variant, ("card_stamp", 0.44, 0.22))
        stype = sfx_opt if isinstance(sfx_opt, str) and sfx_opt.strip() else def_type
        gain = float(tc.get("sfxGain", def_gain))
        # Gently duck auto-card SFX if a manual mechanical SFX sits within +-0.12s
        if any(abs(mt - t_start) <= 0.12 for mt in manual_sfx_times):
            gain *= 0.60

        custom = resolve_sfx_file({"file": tc.get("sfxFile")}, stype)
        sig = custom.mean(axis=1) if custom is not None else synth_sfx(stype, def_dur, rng)
        mix_into(sfx_buf, sig, t_start, gain, float(tc.get("sfxPan", 0.0)))

        # Progressive step ticks for variant="steps" with stepTimes[]
        if variant == "steps" and isinstance(tc.get("stepTimes"), list):
            for st_val in tc["stepTimes"]:
                st = float(st_val)
                if (t_start + 0.08) < st < (t_end - 0.05):
                    tick_sig = synth_sfx("step_tick", 0.11, rng)
                    mix_into(sfx_buf, tick_sig, st, gain * 0.85, 0.0)

    score_buf = build_score(bp, duration, rng)

    out_dir = proj_dir / "out"
    stems_dir = out_dir / "stems"
    write_wav_stereo(stems_dir / "sfx.wav", sfx_buf)
    write_wav_stereo(stems_dir / "score.wav", score_buf)
    export_srt(bp, out_dir / "subtitles.srt")

    print(f"OK: Generated stems (sfx.wav, score.wav) + subtitles.srt in {out_dir}")


if __name__ == "__main__":
    main()