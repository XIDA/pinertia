// Makes the files of the brand from the logo and the icon: SVG for light and dark backgrounds, and pictures in the sizes that others ask for. Run by build/pages.ts, and nothing of it is committed.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

/** The four colors of the brand. docs/brand.md names them, too. */
export const [INK, PAPER, CORAL, BRIGHT] = ['#17202b', '#f1f4f8', '#e2492f', '#ff6b4a'] as const

/** A drawing for a light background, as one for a dark one. */
export const forDark = (svg: string): string => svg.replaceAll(INK, PAPER).replaceAll(CORAL, BRIGHT)

/** The logo without its swoosh, for small sizes, where the swoosh is only a hint. Nothing stands above the P then, so the picture is lower. */
export const wordOf = (logo: string): string =>
  logo.replace(/viewBox="0 0 (\d+) 104"/, (_, wide: string) => `viewBox="0 28 ${wide} 72"`).replace(/\n\s*<path fill="#e2492f"[^>]*\/>/, '')

/** The icon in the colors for a light background, without the rule that changes them. */
export const plainIcon = (icon: string): string =>
  icon.replace(/\s*<style>.*?<\/style>/, '').replace('<path ', `<path stroke="${INK}" `).replace('<circle ', `<circle fill="${CORAL}" `)

/** The icon on ink, with so much of that around it, and round corners of this radius. Some systems cut off a tenth at each side. */
export function onInk(icon: string, corner: number, room = 10): string {
  const size = 64 + 2 * room
  return forDark(icon).replace('viewBox="0 0 64 64">', `viewBox="${-room} ${-room} ${size} ${size}">\n  <rect x="${-room}" y="${-room}" width="${size}" height="${size}" rx="${corner}" fill="${INK}" />`)
}

/** "Made with" in strokes like those of the logo, so the badge needs no font: 322 units long, on the same line at y = 90, and the dot of its i at x = 251. */
const MADE_WITH =
  'M0 90V40L22 72L44 40V90M86 90V58M86 74A14.5 16 0 1 0 57 74A14.5 16 0 1 0 86 74M128 90V38M128 74A14.5 16 0 1 0 99 74A14.5 16 0 1 0 128 74M141 74H171A15 16 0 1 0 166.5 86M198 58L208 90L218 62L228 90L238 58M251 90V58M273 44V80A10 10 0 0 0 283 90M264 58H283M296 90V38M296 71A13 13 0 0 1 322 71V90'

/** The badge for a game: "Made with", and the name with the ball in its P. It has its own background, so it reads on any other one. */
export function badgeOf(logo: string, isDark: boolean): string {
  const inside = /<\/title>([^]*)<\/svg>/.exec(wordOf(logo))![1]!.trim()
  const small = `<g transform="translate(14 10) scale(0.2)"><path d="${MADE_WITH}" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" /><circle cx="251" cy="40" r="5.5" fill="${INK}" /></g>`
  const words = `${small}\n  <g transform="translate(85.85 -2.6) scale(0.34)">\n  ${inside}\n  </g>`
  const [back, edge] = isDark ? [INK, '#5b6a7d'] : [PAPER, '#c4cdd8']
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 204 40" width="204" height="40" role="img" aria-label="Made with Pinertia">
  <title>Made with Pinertia</title>
  <rect x="0.5" y="0.5" width="203" height="39" rx="6" fill="${back}" stroke="${edge}" />
  ${isDark ? forDark(words) : words}
</svg>
`
}

const pictureOf = (svg: string, width: number, isFull = false): Promise<Buffer> => {
  const [, wide] = /viewBox="\S+ \S+ (\S+)/.exec(svg)!
  // A drawing with its own size is drawn at that size first, so it gets as many dots as the picture needs.
  const [, own = wide] = / width="(\d+)" height/.exec(svg.slice(0, svg.indexOf('>'))) ?? []
  const drawn = sharp(Buffer.from(svg), { density: (72 * width) / Number(own) }).resize({ width })
  return (isFull ? drawn.flatten({ background: INK }) : drawn).png({ compressionLevel: 9 }).toBuffer()
}

/** Several pictures as one .ico: a head of 6 bytes, 16 bytes about each picture, and then the PNG files themselves. */
export function icoOf(pictures: readonly { readonly size: number; readonly data: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * pictures.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pictures.length, 4)
  let at = head.length
  for (const [i, { size, data }] of pictures.entries()) {
    const entry = 6 + 16 * i
    head.writeUInt8(size, entry)
    head.writeUInt8(size, entry + 1)
    head.writeUInt16LE(1, entry + 4)
    head.writeUInt16LE(32, entry + 6)
    head.writeUInt32LE(data.length, entry + 8)
    head.writeUInt32LE(at, entry + 12)
    at += data.length
  }
  return Buffer.concat([head, ...pictures.map(({ data }) => data)])
}

/** Each file by its name in /brand/. `light` and `dark` in a name say for which background it is. */
export async function brandFiles(root: string): Promise<Map<string, string | Buffer>> {
  const [logo, favicon] = ['docs/logo-light.svg', 'website/public/favicon.svg'].map((name) => readFileSync(join(root, name), 'utf8')) as [string, string]
  const icon = plainIcon(favicon)
  const tile = onInk(icon, 18)
  // Only the SVG can follow light and dark. These have their own background, or nobody would see the P in a dark tab. It has nearly no room around the icon, which is small enough.
  const inTabs = onInk(icon, 14, 2)
  const small = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await pictureOf(inTabs, size) })))
  const files = new Map<string, string | Buffer>([
    ['icon.svg', tile],
    ['favicon.svg', favicon],
    ['favicon.ico', icoOf(small)],
    // For the home screen of a phone. The system rounds the corners itself, and shows black where a picture lets something through.
    ['icon-180.png', await pictureOf(onInk(icon, 0), 180, true)],
    ...small.map(({ size, data }) => [`favicon-${size}.png`, data] as const),
  ])
  for (const size of [1024, 512, 192]) files.set(`icon-${size}.png`, await pictureOf(tile, size))
  const both = [['logo', logo, forDark(logo), 1260], ['word', wordOf(logo), forDark(wordOf(logo)), 1260], ['icon', icon, forDark(icon), 512], ['made-with', badgeOf(logo, false), badgeOf(logo, true), 816]] as const
  for (const [name, light, dark, width] of both)
    for (const [back, svg] of [['light', light], ['dark', dark]] as const) files.set(`${name}-${back}.svg`, svg).set(`${name}-${back}.png`, await pictureOf(svg, width))
  return files
}
