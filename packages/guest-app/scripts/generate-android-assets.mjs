// Regenerates the Android splash images from the site's own PWA artwork
// (../../../public/icon-512.png). Launcher icons: generate-launcher-icons.mjs.
// Run from packages/guest-app:
//   npm run splash
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const res = path.resolve(here, "../android/app/src/main/res");
const iconPng = path.resolve(here, "../../../public/icon-512.png");
const BG = "#0F172A";

// Splash: solid brand navy with the logo centred, at each file's own size.
let splashes = 0;
for (const dir of fs.readdirSync(res).filter((d) => d.startsWith("drawable"))) {
  const file = path.join(res, dir, "splash.png");
  if (!fs.existsSync(file)) continue;
  const { width, height } = await sharp(file).metadata();
  const side = Math.round(Math.min(width, height) * 0.4);
  const logo = await sharp(iconPng).resize(side, side).png().toBuffer();
  const out = await sharp({ create: { width, height, channels: 4, background: BG } }).composite([{ input: logo, gravity: "center" }]).png().toBuffer();
  fs.writeFileSync(file, out);
  splashes++;
}
console.log(`Regenerated ${splashes} splash variants.`);
