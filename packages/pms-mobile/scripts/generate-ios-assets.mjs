// Regenerates the iOS app icon set and launch-screen image from the PMS brand
// artwork (../../public/pms-icon.svg), the same source the Android icons use.
// Touches ios/ only. Run from packages/pms-mobile:
//   npm run icons:ios
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.resolve(here, "../ios/App/App/Assets.xcassets");
const BG = "#0E231D";

// iOS masks the icon itself, so the artwork must be a full opaque square:
// pms-icon.svg's rounded outer frame becomes a plain square background here.
const svg = fs
  .readFileSync(path.resolve(here, "../../../public/pms-icon.svg"), "utf8")
  .replace(/<rect width="512" height="512" rx="112"/g, '<rect width="512" height="512"');

// The "P" + keyhole on its own, for the launch screen (same paths as the icon).
const emblemSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#F3DE9A"/><stop offset="0.35" stop-color="#D4AF37"/><stop offset="0.65" stop-color="#E6C766"/><stop offset="1" stop-color="#A88427"/>
  </linearGradient></defs>
  <path d="M188 398V114H292a82 82 0 0 1 0 164H188" fill="none" stroke="url(#g)" stroke-width="46" stroke-linejoin="round"/>
  <path d="M282 168a24 24 0 1 1 0 48 24 24 0 0 1 0-48Zm-10 40h20l12 46h-44Z" fill="url(#g)"/>
  <circle cx="282" cy="192" r="10" fill="${BG}"/><path d="M277 200h10l6 28h-22Z" fill="${BG}"/>
</svg>`;

// [idiom, size in points, scale]
const SLOTS = [
  ["iphone", 20, 2], ["iphone", 20, 3],
  ["iphone", 29, 2], ["iphone", 29, 3],
  ["iphone", 40, 2], ["iphone", 40, 3],
  ["iphone", 60, 2], ["iphone", 60, 3],
  ["ipad", 20, 1], ["ipad", 20, 2],
  ["ipad", 29, 1], ["ipad", 29, 2],
  ["ipad", 40, 1], ["ipad", 40, 2],
  ["ipad", 76, 1], ["ipad", 76, 2],
  ["ipad", 83.5, 2],
  ["ios-marketing", 1024, 1],
];

const iconDir = path.join(assets, "AppIcon.appiconset");
fs.rmSync(iconDir, { recursive: true, force: true });
fs.mkdirSync(iconDir, { recursive: true });

const rendered = new Map();
const images = [];
for (const [idiom, pt, scale] of SLOTS) {
  const px = Math.round(pt * scale);
  const filename = `AppIcon-${px}.png`;
  if (!rendered.has(px)) {
    // No alpha channel at all: App Store Connect rejects a 1024 icon that has one.
    await sharp(Buffer.from(svg), { density: Math.max(72, Math.ceil((px / 512) * 72 * 2)) })
      .resize(px, px)
      .flatten({ background: BG })
      .removeAlpha()
      .png()
      .toFile(path.join(iconDir, filename));
    rendered.set(px, filename);
  }
  images.push({ filename, idiom, scale: `${scale}x`, size: `${pt}x${pt}` });
}
fs.writeFileSync(path.join(iconDir, "Contents.json"), JSON.stringify({ images, info: { author: "xcode", version: 1 } }, null, 2) + "\n");

// Launch screen: solid #0E231D with the emblem centred. LaunchScreen.storyboard
// shows it aspect-fill on the same colour, so there is no white frame.
const splashDir = path.join(assets, "Splash.imageset");
fs.rmSync(splashDir, { recursive: true, force: true });
fs.mkdirSync(splashDir, { recursive: true });
const SIDE = 2732;
const emblemPx = Math.round(SIDE * 0.16);
const emblem = await sharp(Buffer.from(emblemSvg), { density: 600 }).resize(emblemPx, emblemPx).png().toBuffer();
await sharp({ create: { width: SIDE, height: SIDE, channels: 3, background: BG } })
  .composite([{ input: emblem, gravity: "center" }])
  .png()
  .toFile(path.join(splashDir, "splash-2732x2732.png"));
fs.writeFileSync(
  path.join(splashDir, "Contents.json"),
  JSON.stringify({ images: [{ idiom: "universal", filename: "splash-2732x2732.png", scale: "1x" }, { idiom: "universal", scale: "2x" }, { idiom: "universal", scale: "3x" }], info: { author: "xcode", version: 1 } }, null, 2) + "\n",
);

console.log(`iOS: ${rendered.size} icon sizes for ${SLOTS.length} slots, launch image ${SIDE}x${SIDE}`);
