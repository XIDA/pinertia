// The files of the brand: all of them come from the logo and the icon, and docs/brand.md names each one.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import sharp from 'sharp'
import { BRIGHT, brandFiles, CORAL, forDark, INK, PAPER } from '../build/brand.ts'
import { documentPages } from '../build/guide.ts'
import { SHARE } from '../site.ts'

const ROOT = join(import.meta.dirname, '../..')
const read = (name: string): string => readFileSync(join(ROOT, name), 'utf8')
const files = await brandFiles(ROOT)
const page = read('docs/brand.md')

test('the logo for a dark background is the other one in other colors', () => assert.equal(read('docs/logo-dark.svg'), forDark(read('docs/logo-light.svg'))))

test('the page of the brand offers each file, and no other one', () => {
  const named = new Set([...page.matchAll(/https:\/\/xida\.github\.io\/pinertia\/brand\/([\w.-]+)/g)].map(([, name]) => name))
  assert.deepEqual([...named].sort(), [...files.keys()].sort())
  for (const color of [INK, PAPER, CORAL, BRIGHT]) assert.ok(page.includes(`\`${color}\``), color)
})

test('each picture has the size that its name says, and lets the page through only where it should', async () => {
  for (const [name, data] of files) {
    if (typeof data === 'string') {
      // Only our own strokes and colors: no font, no file, and no script.
      assert.doesNotMatch(data, /<text|<image|<script|href|url\(|@import/, name)
      continue
    }
    if (name.endsWith('.ico')) continue
    const { width, height, hasAlpha } = await sharp(data).metadata()
    const [, size] = /-(\d+)\.png$/.exec(name) ?? []
    if (size) assert.deepEqual([width, height], [Number(size), Number(size)], name)
    assert.equal(hasAlpha, name !== 'apple-touch-icon.png', name)
  }
})

test('the .ico holds three pictures that are PNG files', () => {
  const ico = files.get('favicon.ico') as Buffer
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)], [0, 1, 3])
  for (const [i, size] of [16, 32, 48].entries()) {
    const entry = 6 + 16 * i
    const [length, at] = [ico.readUInt32LE(entry + 8), ico.readUInt32LE(entry + 12)]
    assert.equal(ico[entry], size)
    assert.ok(ico.subarray(at, at + length).equals(files.get(`favicon-${size}.png`) as Buffer))
  }
})

test('the shared picture is as GitHub asks for it: 1280 x 640, nothing shines through, and below 1 MB', async () => {
  const data = readFileSync(join(ROOT, 'website/public/share.png'))
  const { width, height, hasAlpha } = await sharp(data).metadata()
  assert.deepEqual({ width, height, hasAlpha }, { ...SHARE, hasAlpha: false })
  assert.ok(data.length < 1_000_000, `${data.length} bytes`)
})

test('on the site, the page of the brand follows the button for light and dark, and its code keeps whole addresses', () => {
  const { body } = documentPages(ROOT).find(({ path }) => path === 'brand')!
  const [words, code] = [body.replace(/^```[^]*?^```|`[^`\n]+`/gm, ''), [...body.matchAll(/^```[^]*?^```/gm)].join('\n')]
  assert.doesNotMatch(words, /<picture|<source|https:\/\/xida\.github\.io/)
  assert.match(words, /<img class="dark:sl-hidden" src="\/pinertia\/brand\/logo-light\.svg"/)
  assert.match(words, /<img class="light:sl-hidden" src="\/pinertia\/brand\/logo-dark\.svg"/)
  assert.equal(code.match(/https:\/\/xida\.github\.io\/pinertia\//g)?.length, 3)
})

test('on the site, a link to a file of the brand saves it, and says its name', () => {
  const { body } = documentPages(ROOT).find(({ path }) => path === 'brand')!
  // Code stays as somebody copies it.
  const links = [...body.replace(/^```[^]*?^```/gm, '').matchAll(/(?:\]\(|<a href=")([^")]+\/(?:brand\/|share\.)[^")]*)([^>]*)/g)]
  assert.ok(links.length > 20)
  for (const [, address, rest] of links) assert.match(rest!, new RegExp(`^" download aria-label="[^"]+: ${address!.split('/').at(-1)}"$`), address)
})
