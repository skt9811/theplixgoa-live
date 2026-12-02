// Builds play-store-icon-512.png and every Android launcher icon from one
// artwork file (resources/icon-source.jpg, 1600x1600), so the launcher icon
// always matches the Play Store icon. Run from packages/guest-app:
//   npm run icons:launcher
//
// Adaptive icons are a 108dp canvas of which the launcher shows the middle
// 72dp. So the whole artwork maps to those 72dp, and its edges are mirrored
// into the 18dp around it (seen only during launcher animations). The white
// card is then 36dp wide: well inside the 66dp safe zone.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const res = path.join(root, "android/app/src/main/res");
const source = path.join(root, "resources/icon-source.jpg");
const SIZE = 1600;
const PAD = SIZE / 4; // 18dp when SIZE is 72dp
const CARD = { x: 400, y: 400, w: 800, h: 800, r: 168 };
// Area holding the card and its whole shadow; plain cream otherwise.
const BOX = { x: 330, y: 340, w: 940, h: 960, r: 260 };

const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${body}</svg>`);
const rect = (b, extra = "") => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${b.r}" ${extra}/>`;
const alphaOf = (body) => sharp(svg(body)).ensureAlpha().extractChannel(3).raw().toBuffer();

const art = await sharp(source).resize(SIZE, SIZE).removeAlpha().raw().toBuffer();
const px = (x, y) => [0, 1, 2].map((c) => art[(y * SIZE + x) * 3 + c]);
const cream = [px(800, 320), px(320, 800), px(1285, 800), px(800, 1310)].reduce((a, p) => a.map((v, i) => v + p[i] / 4), [0, 0, 0]);

const card = await alphaOf(rect(CARD));
const box = await alphaOf(`<filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="10"/></filter>${rect(BOX, 'filter="url(#b)"')}`);

const bg = Buffer.alloc(SIZE * SIZE * 3);
const fg = Buffer.alloc(SIZE * SIZE * 4);
for (let i = 0; i < SIZE * SIZE; i++) {
  const b = box[i] / 255;
  const k = card[i] / 255;
  const p = [art[i * 3], art[i * 3 + 1], art[i * 3 + 2]];
  for (let c = 0; c < 3; c++) bg[i * 3 + c] = Math.round(p[c] * (1 - b) + cream[c] * b);
  // Shadow: how much darker than cream, as black with that opacity.
  const dark = 1 - (p[0] + p[1] + p[2]) / (cream[0] + cream[1] + cream[2]);
  const shadow = k === 0 && b > 0 ? Math.max(0, Math.min(1, dark - 0.004)) * b : 0;
  const a = k + (1 - k) * shadow;
  for (let c = 0; c < 3; c++) fg[i * 4 + c] = k > 0 ? (k === 1 ? p[c] : 255) : 0;
  fg[i * 4 + 3] = Math.round(a * 255);
}
const pad = { top: PAD, bottom: PAD, left: PAD, right: PAD };
const bgCanvas = await sharp(bg, { raw: { width: SIZE, height: SIZE, channels: 3 } }).extend({ ...pad, extendWith: "mirror" }).png().toBuffer();
const fgCanvas = await sharp(fg, { raw: { width: SIZE, height: SIZE, channels: 4 } }).extend({ ...pad, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();

// Play wants a 32-bit PNG: RGBA with every pixel fully opaque.
const store = path.join(root, "play-store-icon-512.png");
await sharp(source).resize(512, 512).ensureAlpha(1).png({ palette: false }).toFile(store);

// Legacy icon px, adaptive layer px (108dp), per density.
const DENSITIES = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] };
for (const [density, [icon, layer]] of Object.entries(DENSITIES)) {
  const dir = path.join(res, `mipmap-${density}`);
  const out = (name) => path.join(dir, `${name}.png`);
  const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${icon}" height="${icon}"><circle cx="${icon / 2}" cy="${icon / 2}" r="${icon / 2}"/></svg>`);
  await sharp(store).resize(icon, icon).png().toFile(out("ic_launcher"));
  await sharp(store).resize(icon, icon).composite([{ input: circle, blend: "dest-in" }]).png().toFile(out("ic_launcher_round"));
  await sharp(bgCanvas).resize(layer, layer).png().toFile(out("ic_launcher_background"));
  await sharp(fgCanvas).resize(layer, layer).png().toFile(out("ic_launcher_foreground"));
}
for (const name of ["ic_launcher", "ic_launcher_round"]) {
  fs.writeFileSync(
    path.join(res, "mipmap-anydpi-v26", `${name}.xml`),
    `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`,
  );
}
console.log("Wrote play-store-icon-512.png and launcher icons for", Object.keys(DENSITIES).join(", "));
