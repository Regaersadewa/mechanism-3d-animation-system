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

# Smart per-type default durations so long-form mechanical/thermal SFX never get chopped to 0.35s
DEFAULT_SFX_DURATIONS = {
    "metal_screech": 1.45,
    "rail_grind": 1.45,
    "brake_roar": 2.20,
    "freefall_rush": 1.10,
    "whoosh_drop": 1.10,
    "governor_whir": 1.20,
    "air_hiss": 1.15,
    "nitrogen_blast": 1.85,
    "heat_sizzle": 1.40,
    "pressure_creak": 1.10,
    "cable_snap": 0.62,
    "elevator_ding_snap": 0.78,
    "tv_off_zap": 0.46,
    "lock_chime": 0.72,
    "solved_chime": 0.72,
    "heavy_clunk": 0.48,
    "cut_swish": 0.44,
    "ratchet_slide": 0.42,
    "alarm_beep": 0.42,
}

# Export lengths for assets/sfx_custom/*.wav library (sustained textures exported long so durationSec trims cleanly)
EXPORT_LIBRARY_SPECS = {
    "elevator_ding": 0.75,
    "cable_snap": 0.70,
    "elevator_ding_snap": 0.85,
    "freefall_rush": 2.20,
    "metal_screech": 2.60,
    "brake_roar": 4.50,
    "heat_sizzle": 3.40,
    "pressure_creak": 3.00,
    "nitrogen_blast": 3.60,
    "tv_off_zap": 0.48,
    "alarm_beep": 0.46,
    "governor_whir": 2.00,
    "leak_hiss_snap": 0.45,
    "click_snap": 0.28,
    "ratchet_slide": 0.45,
    "spring_twang": 0.48,
    "air_hiss": 2.20,
    "heavy_clunk": 0.52,
    "cut_swish": 0.48,
    "pop_shrink": 0.36,
    "lock_chime": 0.78,
    "solved_chime": 0.88,
    "dye_ping": 0.45,
    "card_pop": 0.24,
    "card_stamp": 0.26,
    "card_legend": 0.34,
    "step_tick": 0.14,
}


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


def trim_with_fade(sig: np.ndarray, max_dur_sec: float | None, fade_sec: float = 0.06) -> np.ndarray:
    if max_dur_sec is None or max_dur_sec <= 0.0:
        return sig
    max_n = max(64, int(round(max_dur_sec * SR)))
    if len(sig) <= max_n:
        return sig
    out = sig[:max_n].copy()
    fn = min(int(round(fade_sec * SR)), max_n // 3)
    if fn > 8:
        ramp = np.linspace(1.0, 0.0, fn, dtype=np.float32)
        if out.ndim == 2:
            out[-fn:] *= ramp[:, None]
        else:
            out[-fn:] *= ramp
    return out


def mix_into(buf: np.ndarray, sig: np.ndarray, start_sec: float, gain: float = 1.0, pan: float = 0.0):
    i0 = int(round(start_sec * SR))
    if i0 >= len(buf) or len(sig) == 0:
        return
    if i0 < 0:
        sig = sig[-i0:]
        i0 = 0
    n = min(len(sig), len(buf) - i0)
    if n <= 0:
        return
    p = max(-1.0, min(1.0, float(pan)))
    gl = gain * math.cos((p + 1.0) * math.pi * 0.25)
    gr = gain * math.sin((p + 1.0) * math.pi * 0.25)
    seg = sig[:n]
    if seg.ndim == 2 and seg.shape[1] >= 2:
        # Preserve stereo image while honoring pan balance
        buf[i0 : i0 + n, 0] += seg[:, 0] * gl * 1.4142
        buf[i0 : i0 + n, 1] += seg[:, 1] * gr * 1.4142
    else:
        buf[i0 : i0 + n, 0] += seg * gl
        buf[i0 : i0 + n, 1] += seg * gr


def one_pole_lowpass(x: np.ndarray, alpha: float) -> np.ndarray:
    n = len(x)
    if n == 0:
        return x.astype(np.float32)
    a = max(1e-4, min(0.9999, float(alpha)))
    k_len = min(n, max(16, int(math.ceil(math.log(1e-4) / math.log(1.0 - a)))))
    k = np.arange(k_len, dtype=np.float32)
    kernel = a * ((1.0 - a) ** k)
    return np.convolve(x, kernel, mode="full")[:n].astype(np.float32)


def synth_sfx(sfx_type: str, dur: float = 0.35, rng=None) -> np.ndarray:
    if rng is None:
        rng = np.random.default_rng(42)
    n = max(128, int(round(dur * SR)))
    t = np.arange(n, dtype=np.float32) / SR
    soft_drive = 1.35

    if sfx_type in ("elevator_ding", "bell_ding"):
        # Unmistakable bright brass elevator arrival bell ("DING!") with metallic inharmonic partials
        f0 = 1567.98  # G6 classic crisp elevator chime
        mallet = (np.sin(2 * np.pi * 4200.0 * t) + 0.6 * np.sin(2 * np.pi * 6800.0 * t)) * np.exp(-t * 165.0) * 0.55
        p1 = np.sin(2 * np.pi * f0 * t) * np.exp(-t * 5.2) * 0.95
        p2 = np.sin(2 * np.pi * (f0 * 2.002) * t) * np.exp(-t * 8.4) * 0.42
        p3 = np.sin(2 * np.pi * (f0 * 2.756) * t) * np.exp(-t * 13.5) * 0.24
        p4 = np.sin(2 * np.pi * (f0 * 4.07) * t) * np.exp(-t * 24.0) * 0.14
        # Slight warm shimmer beating
        shimmer = np.sin(2 * np.pi * (f0 + 3.2) * t) * np.exp(-t * 6.0) * 0.22
        sig = mallet + p1 + p2 + p3 + p4 + shimmer
        soft_drive = 1.25
    elif sfx_type == "cable_snap":
        # Massive cinematic high-tension steel cable whip-snap + recoil zing + spark crackle + sub shockwave!
        noise = rng.normal(0, 1, n).astype(np.float32)
        hp = np.diff(noise, prepend=0.0)
        # 1) Instant supersonic whip crack transient
        crack = hp * np.exp(-t * 52.0) * 1.15 + np.sin(2 * np.pi * (3100.0 * np.exp(-t * 75.0) + 420.0) * t) * np.exp(-t * 65.0) * 0.95
        # 2) Twin high-tension steel wire recoil whip-zings
        f_zing1 = 2600.0 * np.exp(-t * 9.5) + 340.0
        f_zing2 = 1850.0 * np.exp(-t * 12.0) + 210.0
        zing = (
            np.sin(2 * np.pi * np.cumsum(f_zing1) / SR) * np.exp(-t * 6.8) * 0.62
            + np.sin(2 * np.pi * np.cumsum(f_zing2) / SR) * np.exp(-t * 7.8) * 0.48
        )
        # 3) Deep sub-bass kinetic shockwave thump (125 Hz -> 36 Hz)
        f_sub = 36.0 + 95.0 * np.exp(-t * 28.0)
        sub = np.sin(2 * np.pi * np.cumsum(f_sub) / SR) * np.exp(-t * 11.5) * 0.95
        # 4) Electric spark crackle sputter in tail (0.04s -> 0.45s)
        crackle_gate = (rng.random(n) > 0.965).astype(np.float32)
        crackle = hp * crackle_gate * np.exp(-np.maximum(0.0, t - 0.03) * 6.5) * 0.90
        sig = crack + zing + sub + crackle
        soft_drive = 1.95
    elif sfx_type == "elevator_ding_snap":
        # Dramatic combo hook: crisp elevator "DING!" at t=0.00s abruptly ambushed by violent cable SNAP!
        split_sec = min(0.24, dur * 0.36)
        ding = synth_sfx("elevator_ding", max(0.32, split_sec + 0.14), rng)
        snap = synth_sfx("cable_snap", max(0.45, dur - split_sec), rng)
        sig = np.zeros(n, dtype=np.float32)
        n_ding = min(len(ding), n)
        # Choke bell tail sharply right as the cable snaps for maximum shock contrast
        choke = np.ones(n_ding, dtype=np.float32)
        cut_i = min(n_ding, int(round(split_sec * SR)))
        if cut_i < n_ding:
            rem = n_ding - cut_i
            choke[cut_i:] = np.exp(-np.arange(rem, dtype=np.float32) / SR * 45.0)
        sig[:n_ding] += ding[:n_ding] * choke * 0.85
        i_snap = int(round(split_sec * SR))
        if i_snap < n:
            m = min(len(snap), n - i_snap)
            sig[i_snap : i_snap + m] += snap[:m] * 1.15
        soft_drive = 1.55
    elif sfx_type in ("freefall_rush", "whoosh_drop"):
        # Dramatic downward gravity air-rush + low hoistway sub rumble
        noise = rng.normal(0, 1, n).astype(np.float32)
        # 1-pole low-pass filtered wind rush
        lp = one_pole_lowpass(noise, 0.09)
        u = np.clip(t / max(0.08, dur), 0.0, 1.0)
        env = np.sin(np.pi * u) ** 0.72 * (0.55 + 0.45 * u)
        # Pitch-dropping hollow shaft wind tone
        f_drop = 280.0 * np.exp(-u * 1.45) + 58.0
        rumble = np.sin(2 * np.pi * np.cumsum(f_drop) / SR) * 0.55
        air_hi = np.diff(noise, prepend=0.0) * 0.16 * (u ** 0.8)
        sig = (lp * 2.4 + rumble + air_hi) * env
        soft_drive = 1.55
    elif sfx_type in ("metal_screech", "rail_grind"):
        # High-energy progressive steel-on-steel rail wedge braking screech decelerating to dead lock!
        u = np.clip(t / max(0.10, dur), 0.0, 1.0)
        decel = (1.0 - u) ** 0.65
        env = np.minimum(1.0, t / 0.035) * ((1.0 - u) ** 0.85)
        f1 = 780.0 + 1650.0 * decel + 90.0 * np.sin(2 * np.pi * 24.0 * t)
        f2 = 1240.0 + 2350.0 * decel
        f3 = 310.0 + 480.0 * decel
        ring = (
            np.sin(2 * np.pi * np.cumsum(f1) / SR) * 0.55
            + np.sin(2 * np.pi * np.cumsum(f2) / SR) * 0.34
            + np.sin(2 * np.pi * np.cumsum(f3) / SR) * 0.45
        )
        noise = rng.normal(0, 1, n).astype(np.float32)
        grit = np.diff(noise, prepend=0.0) * (0.48 + 0.32 * np.sin(2 * np.pi * 38.0 * t))
        # Subtle clamping thud at entry
        entry_thud = np.sin(2 * np.pi * (140.0 * np.exp(-t * 30.0) + 48.0) * t) * np.exp(-t * 18.0) * 0.85
        sig = (ring + grit) * env + entry_thud
        soft_drive = 1.85
    elif sfx_type == "alarm_beep":
        # Urgent crisp industrial double overspeed warning beep
        sig = np.zeros(n, dtype=np.float32)
        for idx in range(2):
            start = idx * 0.145
            dt = t - start
            mask = ((dt >= 0.0) & (dt <= 0.105)).astype(np.float32)
            local_env = np.minimum(1.0, np.maximum(0.0, dt) / 0.008) * np.minimum(1.0, np.maximum(0.0, 0.105 - dt) / 0.015)
            tone = (
                np.sin(2 * np.pi * 1760.0 * np.maximum(0.0, dt)) * 0.72
                + np.sin(2 * np.pi * 2637.0 * np.maximum(0.0, dt)) * 0.35
                + np.sin(2 * np.pi * 880.0 * np.maximum(0.0, dt)) * 0.25
            )
            sig += tone * local_env * mask
        soft_drive = 1.40
    elif sfx_type == "governor_whir":
        # Accelerating metallic flywheel spin-up with crisp mechanical pulse ticks
        u = np.clip(t / max(0.10, dur), 0.0, 1.0)
        env = np.sin(np.pi * u) ** 0.65
        f_whir = 140.0 + 480.0 * (u ** 1.5)
        hum = (np.sin(2 * np.pi * np.cumsum(f_whir) / SR) * 0.55 + np.sin(2 * np.pi * np.cumsum(f_whir * 2.02) / SR) * 0.28)
        # Accelerating spoke-tick pulse train
        tick_rate = 6.0 + 22.0 * (u ** 1.4)
        pulse = (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(tick_rate) / SR)) ** 8.0
        noise = rng.normal(0, 1, n).astype(np.float32)
        tick_metal = (np.sin(2 * np.pi * 1950.0 * t) * 0.45 + np.diff(noise, prepend=0.0) * 0.28) * pulse
        sig = (hum + tick_metal) * env
        soft_drive = 1.45
    elif sfx_type in ("leak_hiss_snap", "hook_snap", "jam_click"):
        # Instant t=0.0s punchy metallic snap + tight pressurized air hiss + sub kick (zero leading silence)
        snap = np.sin(2 * np.pi * (1850 * np.exp(-t * 48) + 290) * t) * np.exp(-t * 48)
        sub = np.sin(2 * np.pi * (115.0 * np.exp(-t * 32.0) + 46.0) * t) * np.exp(-t * 18.0) * 0.72
        noise = rng.normal(0, 1, n).astype(np.float32)
        hp = np.concatenate([[0.0], np.diff(noise)])
        hiss = hp * np.exp(-t * 10.5) * 0.52
        sig = snap * 0.95 + sub + hiss
        soft_drive = 1.75
    elif sfx_type == "click_snap":
        # Realistic double-transient ballpoint pen click (plastic detent + spring seat)
        c1 = (np.sin(2 * np.pi * 2450 * t) + 0.65 * np.sin(2 * np.pi * 4100 * t)) * np.exp(-t * 95.0)
        t2 = np.maximum(0.0, t - 0.032)
        m2 = (t >= 0.032).astype(np.float32)
        c2 = (np.sin(2 * np.pi * 1920 * t2) + 0.55 * np.sin(2 * np.pi * 3350 * t2)) * np.exp(-t2 * 80.0) * m2
        noise = rng.normal(0, 1, n).astype(np.float32)
        burst = np.diff(noise, prepend=0.0) * (np.exp(-t * 110.0) * 0.48 + np.exp(-t2 * 95.0) * m2 * 0.40)
        sig = c1 * 0.75 + c2 * 0.92 + burst
        soft_drive = 1.50
    elif sfx_type == "ratchet_slide":
        # Crisp multi-tooth steel mechanical ratchet burst with metallic ring
        sig = np.zeros(n, dtype=np.float32)
        clicks = 6
        spacing = max(0.022, min(0.048, dur / (clicks + 1)))
        noise = rng.normal(0, 1, n).astype(np.float32)
        hp = np.diff(noise, prepend=0.0)
        for idx in range(clicks):
            dt = np.maximum(0.0, t - idx * spacing)
            mask = (t >= idx * spacing).astype(np.float32)
            f0 = 1520.0 + idx * 165.0
            sig += (
                np.sin(2 * np.pi * f0 * dt)
                + 0.55 * np.sin(2 * np.pi * (f0 * 1.92) * dt)
                + 0.35 * hp * np.exp(-dt * 120.0)
            ) * np.exp(-dt * 92.0) * mask * (0.85 / clicks)
        soft_drive = 1.65
    elif sfx_type == "spring_twang":
        # Compact helical spring tension release
        f_sweep = 260.0 + 210.0 * np.exp(-t * 13.0)
        sig = (np.sin(2 * np.pi * f_sweep * t) + 0.42 * np.sin(2 * np.pi * f_sweep * 2.12 * t)) * np.exp(-t * 8.5)
        soft_drive = 1.50
    elif sfx_type == "air_hiss":
        # Rich pressurized pneumatic hiss: mid-body filtered air rush + high-freq nozzle sibilance
        noise = rng.normal(0, 1, n).astype(np.float32)
        lp = one_pole_lowpass(noise, 0.22)
        bp = noise - lp * 0.45
        hp = np.diff(noise, prepend=0.0)
        u = np.clip(t / max(0.06, dur), 0.0, 1.0)
        env = np.minimum(1.0, t / 0.025) * ((1.0 - u) ** 0.55)
        nozzle_whistle = np.sin(2 * np.pi * (2450.0 - 520.0 * u) * t) * 0.14
        sig = (bp * 0.72 + hp * 0.58 + nozzle_whistle) * env
        soft_drive = 1.65
    elif sfx_type == "nitrogen_blast":
        # Explosive 380 PSI blowout: sharp core-pop + chesty sub kick + roaring pressurized gas jet!
        u = np.clip(t / max(0.12, dur), 0.0, 1.0)
        noise = rng.normal(0, 1, n).astype(np.float32)
        hp = np.diff(noise, prepend=0.0)
        # 1-pole low-pass for chesty jet body
        lp = one_pole_lowpass(noise, 0.14)
        # Instant blowout POP! transient + sub shockwave
        pop_snap = np.sin(2 * np.pi * (1680.0 * np.exp(-t * 58.0) + 190.0) * t) * np.exp(-t * 36.0) * 1.15
        sub_kick = np.sin(2 * np.pi * (135.0 * np.exp(-t * 28.0) + 42.0) * t) * np.exp(-t * 12.0) * 1.05
        # Sustained high-velocity gas roar tapering as tire pressure drops
        jet_env = np.minimum(1.0, t / 0.020) * ((1.0 - u) ** 0.72)
        jet_body = (lp * 1.85 + noise * 0.55 + hp * 0.62) * jet_env
        # Pitch-falling pneumatic vent whistle (2900 Hz -> 900 Hz as pressure falls)
        f_whistle = 900.0 + 2100.0 * ((1.0 - u) ** 1.25)
        whistle = np.sin(2 * np.pi * np.cumsum(f_whistle) / SR) * 0.22 * jet_env
        sig = pop_snap + sub_kick + jet_body + whistle
        soft_drive = 1.95
    elif sfx_type == "brake_roar":
        # Heavy high-speed RTO carbon brake deceleration roar + shudder + metallic ring
        u = np.clip(t / max(0.15, dur), 0.0, 1.0)
        decel = (1.0 - u) ** 0.78
        env = np.minimum(1.0, t / 0.06) * ((1.0 - u) ** 0.45)
        noise = rng.normal(0, 1, n).astype(np.float32)
        lp = one_pole_lowpass(noise, 0.10)
        hp = np.diff(noise, prepend=0.0)
        # Shudder modulation slowing down as wheel stops
        shudder_hz = 6.0 + 28.0 * decel
        shudder = 0.68 + 0.32 * np.sin(2 * np.pi * np.cumsum(shudder_hz) / SR)
        f_rumble = 54.0 + 130.0 * decel
        rumble = np.sin(2 * np.pi * np.cumsum(f_rumble) / SR) * 0.85
        f_squeal = 620.0 + 1480.0 * decel + 60.0 * np.sin(2 * np.pi * 19.0 * t)
        squeal = (np.sin(2 * np.pi * np.cumsum(f_squeal) / SR) * 0.34 + np.sin(2 * np.pi * np.cumsum(f_squeal * 1.52) / SR) * 0.22)
        sig = (lp * 2.1 + rumble + squeal + hp * 0.34) * shudder * env
        soft_drive = 1.85
    elif sfx_type == "heat_sizzle":
        # Intense radiant metal heat soak & thermal crackle/sizzle
        u = np.clip(t / max(0.10, dur), 0.0, 1.0)
        env = np.sin(np.pi * u) ** 0.65
        noise = rng.normal(0, 1, n).astype(np.float32)
        hp = np.diff(noise, prepend=0.0)
        crackle_gate = (rng.random(n) > 0.945).astype(np.float32)
        crackle = hp * crackle_gate * 1.45
        # Warm low thermal shimmer hum
        hum = (np.sin(2 * np.pi * 145.0 * t) * 0.35 + np.sin(2 * np.pi * 293.0 * t) * 0.20) * (0.7 + 0.3 * np.sin(2 * np.pi * 7.0 * t))
        sig = (hp * 0.42 + crackle + hum) * env
        soft_drive = 1.60
    elif sfx_type == "pressure_creak":
        # Strained alloy/structural groaning creak under rising gas pressure
        u = np.clip(t / max(0.10, dur), 0.0, 1.0)
        env = np.sin(np.pi * u) ** 0.72
        # Rising pitch tension with stick-slip flutter
        f_base = 170.0 + 260.0 * (u ** 1.35) + 28.0 * np.sin(2 * np.pi * (14.0 + 18.0 * u) * t)
        stick_slip = (0.55 + 0.45 * np.sin(2 * np.pi * (9.0 + 16.0 * u) * t)) ** 2.0
        body = (
            np.sin(2 * np.pi * np.cumsum(f_base) / SR) * 0.68
            + np.sin(2 * np.pi * np.cumsum(f_base * 2.38) / SR) * 0.42
            + np.sin(2 * np.pi * np.cumsum(f_base * 4.12) / SR) * 0.24
        )
        sig = body * stick_slip * env
        soft_drive = 1.75
    elif sfx_type == "tv_off_zap":
        # Classic CRT TV power-cut: relay click -> collapsing flyback whine -> center phosphor pop!
        u = np.clip(t / max(0.10, dur), 0.0, 1.0)
        noise = rng.normal(0, 1, n).astype(np.float32)
        hp = np.diff(noise, prepend=0.0)
        # 1) Power switch relay snap at t=0
        relay = (np.sin(2 * np.pi * 1850.0 * t) + hp * 0.85) * np.exp(-t * 95.0) * 0.90
        # 2) Descending CRT flyback coil collapse (7600 Hz -> 240 Hz)
        f_fly = 240.0 + 7400.0 * np.exp(-u * 6.2)
        fly_env = np.minimum(1.0, t / 0.015) * np.exp(-u * 3.1)
        flyback = np.sin(2 * np.pi * np.cumsum(f_fly) / SR) * fly_env * 0.72
        # 3) Final phosphor dot twinkle-pop around u=0.68
        t_pop = np.maximum(0.0, t - dur * 0.64)
        m_pop = (t >= dur * 0.64).astype(np.float32)
        pop = (np.sin(2 * np.pi * 1420.0 * t_pop) * 0.55 + np.sin(2 * np.pi * 92.0 * t_pop) * 0.65) * np.exp(-t_pop * 42.0) * m_pop
        sig = relay + flyback + pop + hp * np.exp(-u * 5.0) * 0.24
        soft_drive = 1.65
    elif sfx_type == "heavy_clunk":
        # Heavy industrial steel-on-steel slam: deep chesty sub-thump + anvil metallic clank + rattle tail!
        f_sub = 44.0 + 138.0 * np.exp(-t * 32.0)
        thump = np.sin(2 * np.pi * np.cumsum(f_sub) / SR) * np.exp(-t * 14.5) * 1.15
        clink = (
            np.sin(2 * np.pi * 1340.0 * t) * 0.55
            + np.sin(2 * np.pi * 2410.0 * t) * 0.38
            + np.sin(2 * np.pi * 620.0 * t) * 0.45
        ) * np.exp(-t * 44.0)
        noise = rng.normal(0, 1, n).astype(np.float32)
        impact_burst = np.diff(noise, prepend=0.0) * np.exp(-t * 70.0) * 0.65
        sig = thump + clink + impact_burst
        soft_drive = 1.85
    elif sfx_type == "cut_swish":
        # Dramatic cinematic slicing whoosh + crisp metallic blade shimmer for cutaway open
        noise = rng.normal(0, 1, n).astype(np.float32)
        u = np.clip(t / max(0.05, dur), 0, 1)
        env = np.sin(np.pi * u) ** 1.15
        f_sw = 340.0 + 1320.0 * (u ** 0.85)
        sweep = np.sin(2 * np.pi * np.cumsum(f_sw) / SR) * 0.36
        blade = np.sin(2 * np.pi * 2850.0 * t) * np.exp(-np.abs(u - 0.45) * 10.0) * 0.24
        sig = (np.diff(noise, prepend=0.0) * 0.55 + sweep + blade) * env
        soft_drive = 1.55
    elif sfx_type == "pop_shrink":
        # Energetic elastic cartoon-tech zip-pop for Leo Dive-In
        f = 680.0 * np.exp(-t * 9.5) + 195.0
        env = np.exp(-t * 13.5)
        body = np.sin(2 * np.pi * np.cumsum(f) / SR) * env * 0.85
        pop = np.sin(2 * np.pi * 1120.0 * t) * np.exp(-t * 75.0) * 0.42
        sig = body + pop
        soft_drive = 1.45
    elif sfx_type in ("lock_chime", "solved_chime", "dye_ping"):
        freqs = [523.25, 659.25, 783.99, 1046.5] if sfx_type != "dye_ping" else [587.33, 880.0]
        sig = np.zeros(n, dtype=np.float32)
        for idx, f in enumerate(freqs):
            delay = idx * 0.036
            dt = np.maximum(0.0, t - delay)
            mask = (t >= delay).astype(np.float32)
            sig += (np.sin(2 * np.pi * f * dt) + 0.30 * np.sin(2 * np.pi * (f * 2.0) * dt)) * np.exp(-dt * 6.8) * mask * (0.62 / len(freqs))
        if sfx_type != "dye_ping":
            # Crisp mechanical detent click underneath triumphant lock chord
            sig += np.sin(2 * np.pi * 180.0 * t) * np.exp(-t * 32.0) * 0.38
        soft_drive = 1.35
    elif sfx_type == "card_pop":
        # Crisp upward resonant UI pop for question / hypothesis topCard
        f = 420.0 + 380.0 * (1.0 - np.exp(-t * 28.0))
        body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 20.0) * 0.82
        click = np.sin(2 * np.pi * 2200.0 * t) * np.exp(-t * 110.0) * 0.42
        sig = body + click
        soft_drive = 1.40
    elif sfx_type == "card_stamp":
        # Tactile mechanical stamp + metallic detent for fact / debunk topCard
        thump = np.sin(2 * np.pi * (210.0 * np.exp(-t * 32.0) + 88.0) * t) * np.exp(-t * 22.0) * 0.92
        detent = (np.sin(2 * np.pi * 1850.0 * t) + 0.45 * np.sin(2 * np.pi * 3200.0 * t)) * np.exp(-t * 80.0) * 0.48
        sig = thump + detent
        soft_drive = 1.60
    elif sfx_type == "card_legend":
        # Soft airy shimmer + clean two-note mechanical chime for cutaway color legend
        sig = np.zeros(n, dtype=np.float32)
        for idx, f in enumerate([523.25, 659.25]):
            delay = idx * 0.038
            dt = np.maximum(0.0, t - delay)
            mask = (t >= delay).astype(np.float32)
            sig += (np.sin(2 * np.pi * f * dt) + 0.25 * np.sin(2 * np.pi * f * 2.0 * dt)) * np.exp(-dt * 11.0) * mask * 0.48
        noise = rng.normal(0, 1, n).astype(np.float32)
        air = np.diff(noise, prepend=0.0) * np.sin(np.pi * np.clip(t / max(0.05, dur), 0, 1)) * 0.16
        sig += air
        soft_drive = 1.30
    elif sfx_type == "step_tick":
        # Precision micro-ratchet UI tick for step progression topCards
        sig = (np.sin(2 * np.pi * 1520.0 * t) + 0.55 * np.sin(2 * np.pi * 3040.0 * t)) * np.exp(-t * 95.0)
        soft_drive = 1.45
    else:
        # Crisp mechanical metallic tick fallback
        sig = (np.sin(2 * np.pi * 1200 * t) + 0.5 * np.sin(2 * np.pi * 2700 * t)) * np.exp(-t * 60.0)

    peak = float(np.max(np.abs(sig))) + 1e-6
    normed = sig / peak
    # Warm analog-style soft saturation boosts perceived punch & clarity on phone speakers without clipping
    shaped = np.tanh(normed * soft_drive) / math.tanh(soft_drive)
    return (shaped * 0.94).astype(np.float32)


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
            # Neutral dissection bed: engaging subtle rhythmic pulse + warm octave sub + soft micro-ticks
            step_n = int(prof["step_sec"] * 2.0 * SR)
            pulse = 0.65 + 0.35 * np.sin(2 * np.pi * (1.0 / (prof["step_sec"] * 2.0)) * t)
            pad = (
                np.sin(2 * np.pi * prof["neutral_hz"] * t) * 0.055
                + np.sin(2 * np.pi * (prof["neutral_hz"] * 0.5) * t) * 0.048
            ) * pulse
            groove_l = np.zeros(n, dtype=np.float32)
            groove_r = np.zeros(n, dtype=np.float32)
            notes = prof["solved_notes"]
            for idx, pos in enumerate(range(0, n, max(1, step_n))):
                freq = notes[idx % 3] * 0.5
                dn = min(int(0.28 * SR), n - pos)
                dt = np.arange(dn, dtype=np.float32) / SR
                pl = np.sin(2 * np.pi * freq * dt) * np.exp(-dt * (prof["decay"] * 1.15)) * 0.075
                pan = -0.22 if idx % 2 == 0 else 0.22
                groove_l[pos : pos + dn] += pl * (1.0 - pan * 0.5)
                groove_r[pos : pos + dn] += pl * (1.0 + pan * 0.5)
            buf[i0:i1, 0] += (pad + groove_l) * env
            buf[i0:i1, 1] += (pad + groove_r) * env

    # NOTE: silenceDrops[] automation is applied once inside scripts/mix_audio.mjs
    # (for procedural, custom, and blend BGM beds uniformly) so procedural stems
    # are never double-attenuated and bgm.respectSilenceDrops=false works reliably.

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


def export_sfx_library(overwrite: bool = False):
    lib_dir = ROOT / "assets" / "sfx_custom"
    lib_dir.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(1337)
    written = 0
    skipped = 0
    for stype, dur in EXPORT_LIBRARY_SPECS.items():
        out_path = lib_dir / f"{stype}.wav"
        if out_path.exists() and not overwrite:
            skipped += 1
            continue
        mono = synth_sfx(stype, dur, rng)
        stereo = np.stack([mono, mono], axis=1)
        write_wav_stereo(out_path, stereo)
        written += 1

    readme_path = lib_dir / "README.txt"
    if not readme_path.exists() or overwrite:
        readme_path.write_text(
            "Global Custom SFX Library (assets/sfx_custom/)\n"
            "==============================================\n"
            "- Every .wav file here is auto-loaded by scripts/generate_audio.py whenever\n"
            "  director.json triggers an sfx[].type or hookSfx.type with the same name.\n"
            "- Replace any .wav file here with your own foley recording (48kHz stereo or mono WAV)\n"
            "  to customize that sound globally across all episodes.\n"
            "- To override an effect for ONE episode only, drop <type>.wav into:\n"
            "    projects/<SLUG>/assets/sfx/<type>.wav\n"
            "- To replace the ENTIRE SFX timeline with a DAW-edited track for one episode, drop:\n"
            "    projects/<SLUG>/sfx.wav\n"
            "  (auto-detected by scripts/mix_audio.mjs with automatic VO-ducking & -14 LUFS).\n",
            encoding="utf-8",
        )
    print(f"OK: Exported {written} WAV preset(s) to {lib_dir} (skipped {skipped} existing)")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", required=False)
    parser.add_argument("--export-library", action="store_true", help="Export all built-in SFX synths to assets/sfx_custom/*.wav")
    parser.add_argument("--overwrite", action="store_true", help="Overwrite existing files when using --export-library")
    parser.add_argument("--skip-sfx", action="store_true", help="Skip generating stems/sfx.wav")
    parser.add_argument("--skip-score", action="store_true", help="Skip generating stems/score.wav")
    args = parser.parse_args()

    if args.export_library:
        export_sfx_library(overwrite=args.overwrite)
        if not args.project:
            return

    if not args.project:
        raise SystemExit("Missing required --project=<SLUG> (or pass --export-library)")

    proj_dir = ROOT / "projects" / args.project
    bp_build = proj_dir / ".build" / "blueprint.json"
    bp_path = bp_build if bp_build.exists() else (proj_dir / "blueprint.json")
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
            for cand in [proj_dir / "input" / f_rel, proj_dir / f_rel, proj_dir / "assets" / "sfx" / f_rel]:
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

    out_dir = proj_dir / "out"
    stems_dir = out_dir / "stems"
    generated_parts = []

    if not args.skip_sfx:
        # 1. Instant t=0.0s Hook SFX
        hook = bp.get("hookSfx", {})
        if hook.get("enabled", True):
            htype = hook.get("type", "leak_hiss_snap")
            hdur_explicit = float(hook["durationSec"]) if hook.get("durationSec") is not None else None
            custom = resolve_sfx_file(hook, htype)
            if custom is not None:
                sig = trim_with_fade(custom, hdur_explicit)
            else:
                hdur = hdur_explicit if hdur_explicit is not None else DEFAULT_SFX_DURATIONS.get(htype, 0.35)
                sig = synth_sfx(htype, hdur, rng)
            mix_into(sfx_buf, sig, float(hook.get("time", 0.0)), float(hook.get("gain", 0.92)), float(hook.get("pan", 0.0)))

        # 2. Scheduled SFX cues (supports per-cue custom WAV in projects/<SLUG>/assets/sfx/ or assets/sfx_custom/ + smart trim!)
        for cue in bp.get("sfx", []):
            stype = cue.get("type", "tick")
            cdur_explicit = float(cue["durationSec"]) if cue.get("durationSec") is not None else None
            custom = resolve_sfx_file(cue, stype)
            if custom is not None:
                sig = trim_with_fade(custom, cdur_explicit)
            else:
                cdur = cdur_explicit if cdur_explicit is not None else DEFAULT_SFX_DURATIONS.get(stype, 0.35)
                sig = synth_sfx(stype, cdur, rng)
            mix_into(sfx_buf, sig, float(cue.get("t", 0.0)), float(cue.get("gain", 0.7)), float(cue.get("pan", 0.0)))

        # 3. Subtle pitched chime on spherical dye events (skips if disabled or colliding with manual SFX)
        manual_sfx_times = [float(c.get("t", -99.0)) for c in bp.get("sfx", [])]
        for d in bp.get("dyeEvents", []):
            d_sfx = d.get("sfx")
            if d_sfx is False or (isinstance(d_sfx, str) and d_sfx.strip().lower() == "none"):
                continue
            d_start = float(d.get("start", 0.0))
            if any(abs(mt - d_start) <= 0.15 for mt in manual_sfx_times):
                continue
            custom = resolve_sfx_file({}, "dye_ping")
            sig = trim_with_fade(custom, 0.45) if custom is not None else synth_sfx("dye_ping", 0.45, rng)
            mix_into(sfx_buf, sig, d_start, 0.35, 0.0)

        # 4. Automatic UI/mechanical SFX for time-windowed topCards[] (respects collision guard & per-card overrides)
        hook_beat = bp.get("hookBeat", {})
        hook_on = bool(hook_beat.get("enabled", False))
        hook_s = float(hook_beat.get("start", 0.0))
        hook_e = float(hook_beat.get("end", 2.6))
        comps_list = bp.get("comparisons", [])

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
            if hook_on and hook_s <= t_start <= hook_e:
                continue
            if any(float(cp.get("start", -1.0)) <= t_start <= float(cp.get("end", -1.0)) for cp in comps_list):
                continue

            variant = str(tc.get("variant") or "fact").strip().lower()
            def_type, def_gain, def_dur = variant_defaults.get(variant, ("card_stamp", 0.44, 0.22))
            stype = sfx_opt if isinstance(sfx_opt, str) and sfx_opt.strip() else def_type
            gain = float(tc.get("sfxGain", def_gain))
            if any(abs(mt - t_start) <= 0.12 for mt in manual_sfx_times):
                gain *= 0.60

            custom = resolve_sfx_file({"file": tc.get("sfxFile")}, stype)
            sig = trim_with_fade(custom, def_dur) if custom is not None else synth_sfx(stype, def_dur, rng)
            mix_into(sfx_buf, sig, t_start, gain, float(tc.get("sfxPan", 0.0)))

            if variant == "steps" and isinstance(tc.get("stepTimes"), list):
                for st_val in tc["stepTimes"]:
                    st = float(st_val)
                    if (t_start + 0.08) < st < (t_end - 0.05):
                        custom_tick = resolve_sfx_file({}, "step_tick")
                        tick_sig = trim_with_fade(custom_tick, 0.14) if custom_tick is not None else synth_sfx("step_tick", 0.11, rng)
                        mix_into(sfx_buf, tick_sig, st, gain * 0.85, 0.0)

        # 5. Automatic CRT TV-off zap SFX for realClips[] with exitStyle="tv_off" (skips if exitSfx=false or colliding)
        for rc in bp.get("realClips", []):
            if rc.get("exitStyle") != "tv_off":
                continue
            if rc.get("exitSfx") is False:
                continue
            rc_end = float(rc.get("end", 0.0))
            exit_sec = float(rc.get("exitSec", 0.48))
            zap_t = max(0.0, rc_end - exit_sec * 0.72)
            if any(abs(mt - zap_t) <= 0.14 for mt in manual_sfx_times):
                continue
            custom_zap = resolve_sfx_file({"file": rc.get("exitSfxFile")}, "tv_off_zap")
            zap_dur = max(0.36, exit_sec)
            zap_sig = trim_with_fade(custom_zap, zap_dur) if custom_zap is not None else synth_sfx("tv_off_zap", zap_dur, rng)
            mix_into(sfx_buf, zap_sig, zap_t, float(rc.get("exitSfxGain", 0.78)), 0.0)

        write_wav_stereo(stems_dir / "sfx.wav", sfx_buf)
        generated_parts.append("sfx.wav")

    if not args.skip_score:
        score_buf = build_score(bp, duration, rng)
        write_wav_stereo(stems_dir / "score.wav", score_buf)
        generated_parts.append("score.wav")

    srt_path = out_dir / "subtitles.srt"
    if not srt_path.exists() or not (args.skip_sfx and args.skip_score):
        export_srt(bp, srt_path)
        generated_parts.append("subtitles.srt")

    label = ", ".join(generated_parts) if generated_parts else "none (skipped)"
    print(f"OK: Generated ({label}) in {out_dir}")


if __name__ == "__main__":
    main()