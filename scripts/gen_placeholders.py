# scripts/gen_placeholders.py
# Generate Tier-0 512x768 transparent PNG placeholders for Leo & Asker
# Mandatory foot pivot: feet touch Y = 720, centered at X = 256.

import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
W, H = 512, 768

INK = (37, 40, 45, 255)         # #25282D
SKIN = (240, 216, 192, 255)     # #F0D8C0
LEO_VEST = (216, 201, 176, 255) # #D8C9B0
LEO_PANTS = (61, 69, 82, 255)   # #3D4552
GOGGLES = (204, 169, 92, 255)   # #CCA95C
ASKER_TOP = (121, 146, 176, 255)# #7992B0
ASKER_PANTS = (72, 78, 88, 255) # #484E58
WHITE_SOFT = (241, 239, 234, 255)

LEO_POSES = [
    "idle", "pointing", "explaining", "nerdy_hype", "panic",
    "peeking", "holding_on", "thinking", "facepalm", "hop"
]
LEO_EYES = ["neutral", "blink", "wide", "squint"]
MOUTHS = ["closed", "small", "round_o", "wide_a"]
ASKER_POSES = ["idle", "hop", "confused", "surprised", "skeptical", "aha"]


def load_font(size):
    for name in ["arialbd.ttf", "DejaVuSans-Bold.ttf", "segoeui.ttf"]:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def draw_body(char_name: str, pose: str) -> Image.Image:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    is_leo = char_name == "leo"
    top_col = LEO_VEST if is_leo else ASKER_TOP
    pants_col = LEO_PANTS if is_leo else ASKER_PANTS
    lw = 9

    # Legs (feet touch Y = 720, except mid-air hop tucked slightly)
    foot_y = 690 if pose == "hop" else 720
    if pose == "peeking":
        # Only upper torso + head visible
        pass
    elif pose == "holding_on":
        # Slightly bent knees gripping dynamic component
        d.rounded_rectangle([186, 515, 244, foot_y], radius=18, fill=pants_col, outline=INK, width=lw)
        d.rounded_rectangle([268, 515, 326, foot_y], radius=18, fill=pants_col, outline=INK, width=lw)
    else:
        d.rounded_rectangle([190, 520, 246, foot_y], radius=18, fill=pants_col, outline=INK, width=lw)
        d.rounded_rectangle([266, 520, 322, foot_y], radius=18, fill=pants_col, outline=INK, width=lw)

    # Torso
    torso_bottom = 490 if pose == "peeking" else 545
    d.rounded_rectangle([158, 300, 354, torso_bottom], radius=34, fill=top_col, outline=INK, width=lw)

    # Arms / Pose-distinct silhouettes
    if pose == "pointing":
        # Right arm extended out holding mini caliper pointer
        d.line([346, 350, 454, 292], fill=INK, width=26)
        d.line([346, 350, 454, 292], fill=top_col, width=12)
        d.ellipse([442, 276, 474, 308], fill=SKIN, outline=INK, width=7)
        # Left arm relaxed
        d.rounded_rectangle([118, 328, 162, 470], radius=18, fill=top_col, outline=INK, width=lw)
    elif pose in ("explaining", "nerdy_hype", "aha"):
        # Both arms raised open
        d.line([164, 355, 86, 285], fill=INK, width=26)
        d.line([164, 355, 86, 285], fill=top_col, width=12)
        d.ellipse([68, 268, 102, 302], fill=SKIN, outline=INK, width=7)

        d.line([348, 355, 426, 285], fill=INK, width=26)
        d.line([348, 355, 426, 285], fill=top_col, width=12)
        d.ellipse([410, 268, 444, 302], fill=SKIN, outline=INK, width=7)
    elif pose in ("panic", "surprised", "hop"):
        # Arms flung high
        d.line([164, 345, 96, 220], fill=INK, width=24)
        d.line([164, 345, 96, 220], fill=top_col, width=10)
        d.line([348, 345, 416, 220], fill=INK, width=24)
        d.line([348, 345, 416, 220], fill=top_col, width=10)
    elif pose == "holding_on":
        # Hands reaching downward gripping rim/piston
        d.rounded_rectangle([118, 340, 162, 540], radius=18, fill=top_col, outline=INK, width=lw)
        d.rounded_rectangle([350, 340, 394, 540], radius=18, fill=top_col, outline=INK, width=lw)
    else:
        # Neutral relaxed arms
        d.rounded_rectangle([118, 328, 162, 480], radius=18, fill=top_col, outline=INK, width=lw)
        d.rounded_rectangle([350, 328, 394, 480], radius=18, fill=top_col, outline=INK, width=lw)

    # Head (centered at X=256, Y=198 — matches eye & mouth overlay coordinates)
    d.ellipse([164, 106, 348, 290], fill=SKIN, outline=INK, width=lw)

    # Signature props
    if is_leo:
        # Safety goggles resting on forehead
        d.rounded_rectangle([176, 114, 336, 156], radius=16, fill=GOGGLES, outline=INK, width=7)
        d.ellipse([190, 120, 246, 150], fill=WHITE_SOFT, outline=INK, width=5)
        d.ellipse([266, 120, 322, 150], fill=WHITE_SOFT, outline=INK, width=5)
    else:
        # Simple modular cap silhouette for Asker
        d.pieslice([162, 92, 350, 220], start=180, end=360, fill=ASKER_PANTS, outline=INK, width=lw)
        d.rectangle([156, 146, 366, 162], fill=ASKER_PANTS, outline=INK, width=6)

        # Draw Asker eyes directly on body (Asker swaps mouth layer only)
        if pose == "surprised":
            d.ellipse([212, 182, 240, 210], fill=WHITE_SOFT, outline=INK, width=5)
            d.ellipse([272, 182, 300, 210], fill=WHITE_SOFT, outline=INK, width=5)
            d.ellipse([221, 191, 231, 201], fill=INK)
            d.ellipse([281, 191, 291, 201], fill=INK)
        elif pose == "skeptical":
            d.line([210, 186, 242, 192], fill=INK, width=7)
            d.line([270, 192, 302, 184], fill=INK, width=7)
            d.ellipse([220, 196, 234, 210], fill=INK)
            d.ellipse([278, 196, 292, 210], fill=INK)
        else:
            d.ellipse([218, 190, 236, 208], fill=INK)
            d.ellipse([276, 190, 294, 208], fill=INK)

    # Clear text badge on torso for quick visual verification
    font_big = load_font(34)
    font_sm = load_font(22)
    label_top = "LEO" if is_leo else "ASKER"
    d.text((256, 376), label_top, fill=INK, font=font_big, anchor="mm")
    d.text((256, 422), pose.upper(), fill=INK, font=font_sm, anchor="mm")

    return img


def draw_leo_eye(eye: str) -> Image.Image:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if eye == "blink":
        d.line([210, 198, 242, 198], fill=INK, width=8)
        d.line([270, 198, 302, 198], fill=INK, width=8)
    elif eye == "wide":
        d.ellipse([208, 180, 244, 216], fill=WHITE_SOFT, outline=INK, width=6)
        d.ellipse([268, 180, 304, 216], fill=WHITE_SOFT, outline=INK, width=6)
        d.ellipse([220, 192, 232, 204], fill=INK)
        d.ellipse([280, 192, 292, 204], fill=INK)
    elif eye == "squint":
        d.line([210, 190, 242, 202], fill=INK, width=7)
        d.line([270, 202, 302, 190], fill=INK, width=7)
        d.ellipse([220, 198, 232, 208], fill=INK)
        d.ellipse([280, 198, 292, 208], fill=INK)
    else:  # neutral
        d.ellipse([216, 188, 236, 208], fill=INK)
        d.ellipse([276, 188, 296, 208], fill=INK)
    return img


def draw_mouth(mouth: str) -> Image.Image:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if mouth == "closed":
        d.line([236, 246, 276, 246], fill=INK, width=8)
    elif mouth == "small":
        d.rounded_rectangle([238, 238, 274, 256], radius=8, fill=INK)
    elif mouth == "round_o":
        d.ellipse([240, 232, 272, 264], fill=INK)
    elif mouth == "wide_a":
        d.rounded_rectangle([226, 232, 286, 266], radius=12, fill=INK)
        d.rectangle([236, 234, 276, 242], fill=WHITE_SOFT)
    return img


def save_guarded(img: Image.Image, path: Path, force: bool) -> bool:
    if path.exists() and not force:
        return False
    img.save(path)
    return True


def main():
    parser = argparse.ArgumentParser(description="Generate Tier-0 PNG placeholders (skips existing files unless --force)")
    parser.add_argument("--force", action="store_true", help="Overwrite existing PNG sprites in assets/")
    args = parser.parse_args()

    leo_body_dir = ROOT / "assets" / "leo" / "body"
    leo_eyes_dir = ROOT / "assets" / "leo" / "eyes"
    leo_mouth_dir = ROOT / "assets" / "leo" / "mouth"
    asker_body_dir = ROOT / "assets" / "asker_base" / "body"
    asker_mouth_dir = ROOT / "assets" / "asker_base" / "mouth"

    for p in [leo_body_dir, leo_eyes_dir, leo_mouth_dir, asker_body_dir, asker_mouth_dir]:
        p.mkdir(parents=True, exist_ok=True)

    written = 0
    skipped = 0

    def emit(img: Image.Image, target: Path):
        nonlocal written, skipped
        if save_guarded(img, target, args.force):
            written += 1
        else:
            skipped += 1

    for pose in LEO_POSES:
        emit(draw_body("leo", pose), leo_body_dir / f"{pose}.png")
    for eye in LEO_EYES:
        emit(draw_leo_eye(eye), leo_eyes_dir / f"{eye}.png")
    for m in MOUTHS:
        emit(draw_mouth(m), leo_mouth_dir / f"{m}.png")
        emit(draw_mouth(m), asker_mouth_dir / f"{m}.png")
    for pose in ASKER_POSES:
        emit(draw_body("asker", pose), asker_body_dir / f"{pose}.png")

    print(f"OK: Placeholders selesai (ditulis={written}, dilewati={skipped} karena sudah ada; pakai --force untuk menimpa).")


if __name__ == "__main__":
    main()