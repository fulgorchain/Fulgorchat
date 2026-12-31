// generate-store-assets.mjs — build all store icons/splash from public/logo-mark.png.
// Dark navy background sampled from the logo corners: #060C18. Gold sampled from
// the bolt for the feature-graphic text. Run: node scripts/generate-store-assets.mjs
// Outputs (binary — staged for upload via the GitHub web UI, NOT pushed by push-files):
//   android/app/src/main/res/mipmap-*/ic_launcher*.png (replaces Capacitor defaults)
//   android/app/src/main/res/drawable*/splash.png (replaces Capacitor defaults)
//   ios/App/App/Assets.xcassets/AppIcon.appiconset/*.png + Contents.json
//   ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732*.png
//   store-assets/ (Play icon, feature graphic — for Play Console)
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const LOGO = join(ROOT, "public", "logo-mark.png");
const BG = [6, 12, 24]; // #060C18 — logo corner colour
const GOLD = [232, 193, 90]; // bolt gold

const py = (code) => execFileSync("python3", ["-c", code], { encoding: "utf8" });

const script = `
from PIL import Image, ImageDraw, ImageFont
import os, json

LOGO = "${LOGO.replace(/\\/g, "\\\\")}"
BG = tuple(${JSON.stringify(BG)})
GOLD = tuple(${JSON.stringify(GOLD)})
logo = Image.open(LOGO).convert("RGB")

def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, "PNG")
    print("wrote", path, img.size)

# ---------- Android launcher icons ----------
dens = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
fg = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
for d, size in dens.items():
    base = f"android/app/src/main/res/mipmap-{d}"
    # legacy icon: full logo
    save(logo.resize((size, size), Image.LANCZOS), f"{base}/ic_launcher.png")
    # round icon: circular crop of the logo
    circ = logo.resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size, size), fill=255)
    circ.putalpha(mask)
    save(circ, f"{base}/ic_launcher_round.png")
    # adaptive foreground: logo at 66% (safe zone) on transparency
    fsize = fg[d]
    fgimg = Image.new("RGBA", (fsize, fsize), (0, 0, 0, 0))
    inner = int(fsize * 0.66)
    fgimg.paste(logo.resize((inner, inner), Image.LANCZOS).convert("RGBA"), ((fsize - inner) // 2, (fsize - inner) // 2))
    save(fgimg, f"{base}/ic_launcher_foreground.png")

# ---------- Splash (dark bg + centred logo) ----------
def splash(w, h, path, ratio=0.5):
    img = Image.new("RGB", (w, h), BG)
    s = int(min(w, h) * ratio)
    img.paste(logo.resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2))
    save(img, path)

port = {"mdpi": (320, 480), "hdpi": (480, 800), "xhdpi": (720, 1280), "xxhdpi": (960, 1600), "xxxhdpi": (1280, 1920)}
land = {"mdpi": (480, 320), "hdpi": (800, 480), "xhdpi": (1280, 720), "xxhdpi": (1600, 960), "xxxhdpi": (1920, 1280)}
for d, (w, h) in port.items():
    splash(w, h, f"android/app/src/main/res/drawable-port-{d}/splash.png")
for d, (w, h) in land.items():
    splash(w, h, f"android/app/src/main/res/drawable-land-{d}/splash.png")
splash(480, 320, "android/app/src/main/res/drawable/splash.png")

# ---------- iOS AppIcon ----------
appicon = "ios/App/App/Assets.xcassets/AppIcon.appiconset"
icons = [
    ("20x20", "1x", 20), ("20x20", "2x", 40), ("20x20", "3x", 60),
    ("29x29", "1x", 29), ("29x29", "2x", 58), ("29x29", "3x", 87),
    ("40x40", "1x", 40), ("40x40", "2x", 80), ("40x40", "3x", 120),
    ("60x60", "2x", 120), ("60x60", "3x", 180),
    ("1024x1024", "1x", 1024),
]
entries = []
for size, scale, px in icons:
    name = f"AppIcon-{px}.png" if px != 1024 else "AppIcon-1024.png"
    save(logo.resize((px, px), Image.LANCZOS), f"{appicon}/{name}")
    entries.append({"size": size, "idiom": "iphone" if size != "1024x1024" else "ios-marketing", "filename": name, "scale": scale})
contents = {"images": entries, "info": {"version": 1, "author": "xcode"}}
with open(f"{appicon}/Contents.json", "w") as f:
    json.dump(contents, f, indent=2)
print("wrote", f"{appicon}/Contents.json")

# ---------- iOS splash (2732x2732, logo centred) ----------
for name in ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]:
    splash(2732, 2732, f"ios/App/App/Assets.xcassets/Splash.imageset/{name}", ratio=0.44)

# ---------- Store assets (Play Console) ----------
os.makedirs("store-assets", exist_ok=True)
save(logo, "store-assets/play-icon-512.png")
# feature graphic 1024x500: logo left, name + tagline in gold/light
W, H = 1024, 500
fg_img = Image.new("RGB", (W, H), BG)
fg_img.paste(logo.resize((380, 380), Image.LANCZOS), (60, 60))
d = ImageDraw.Draw(fg_img)
bold = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 64)
reg = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 30)
d.text((480, 180), "FulgorChat", fill=GOLD, font=bold)
d.text((480, 280), "Messaggi e portafoglio Fulgor", fill=(200, 205, 215), font=reg)
save(fg_img, "store-assets/feature-graphic-1024x500.png")
print("done")
`;

py(script);
