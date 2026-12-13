// Run with node scripts/export-brand.mjs from the repository root.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import sharp from "sharp"

const web = "public/branding"
const app = "application/assets/brand"
const res = "application/android/app/src/main/res"
mkdirSync(app, { recursive: true })
const artwork = file => readFileSync(file, "utf8").split(/<svg[^>]*>|<\/svg>/)[1]
const mark = artwork("public/logo.svg")
const type = artwork(web + "/wordmark.svg")
const svg = (content, width = 100) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 100">${content}</svg>`
const render = (source, width) => sharp(Buffer.from(source), { density: 360 }).resize(width)
const png = (file, source, size) => render(source, size).png().toFile(file + ".png")

for (const theme of ["light", "dark"]) {
  let logo = svg(mark + '<g transform="translate(104 13) scale(.74)">' + type + '</g>', 340)
  if (theme === "dark") logo = logo.replace("#252050", "#FFFFFF").replace("#5742D6", "#B8ACFF").replace("#5542D7", "#9585FF")
    .replace("#917FFF", "#C5BCFF").replace("#5341D6", "#8974FF")
  const file = web + "/logo-full-" + theme
  writeFileSync(file + ".svg", logo)
  await png(file, logo, 1360)
  if (theme === "light") {
    await png(web + "/logo-full", logo, 1360)
    await render(logo, 1360).webp({ lossless: true }).toFile(web + "/logo-full.webp")
  } else {
    await png(app + "/wordmark", logo, 680)
  }
}

const square = (scale, background = "") => svg(background +
  `<g transform="translate(${50 - scale * 50} ${50 - scale * 50}) scale(${scale})">${mark}</g>`)
const tile = radius => `<rect width="100" height="100" rx="${radius}" fill="#F8F7FF"/>`
await png(web + "/logo-mark", svg(mark), 1024)
for (const size of [16, 32, 64, 128, 180, 192, 512]) {
  const source = size <= 64 ? svg(mark) : square(.76, tile(0))
  await png(web + "/icon-" + size, source, size)
  if (size <= 32) await png(web + "/favicon-" + size, source, size)
}
await png("public/favicon", svg(mark), 32)
await png("public/apple-touch-icon", square(.76, tile(0)), 180)
await png(app + "/icon", square(.76, tile(0)), 1024)
// Allow space for circular masks and parallax on the Android foreground layer.
await png(app + "/adaptive", square(.52), 1080)
await png(app + "/splash", square(.38), 1152)
for (const [density, factor] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const base = res + "/mipmap-" + density + "/ic_launcher"
  const webp = (suffix, source, dp) => render(source, dp * factor).webp({ lossless: true }).toFile(base + suffix + ".webp")
  await webp("", square(.74, tile(22)), 48)
  await webp("_round", square(.73, tile(50)), 48)
  await webp("_foreground", square(.52), 108)
  await png(res + "/drawable-" + density + "/splashscreen_logo", square(.38), 288 * factor)
}
