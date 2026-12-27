// What DESIGN.md names is still there: files, colors, the headings of the stations, and the texts that are fixed.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import en from '../src/locales/en.json' with { type: 'json' }
import { SPEEDS, THICK } from '../src/table/thin.ts'
import { english } from './english.ts'

const HERE = join(import.meta.dirname, '..')
const read = (name: string): string => readFileSync(join(HERE, name), 'utf8')
const [design, page] = [read('DESIGN.md'), read('src/components/Home.astro')]
/** The colors of a style, light and dark. */
const colorsOf = (name: string): readonly [light: Map<string, string>, dark: Map<string, string>] => {
  const [light, dark] = read(name).split(":root[data-theme='dark']") as [string, string]
  const all = (style: string) => new Map([...style.matchAll(/^ {2}(--[\w-]+): (#\w+);$/gm)].map(([, one, color]) => [one!, color!]))
  return [all(light), all(dark)]
}
const home = colorsOf('src/styles/home.css')
/** How well one color can be read on another one, as WCAG 2 calculates it: 1 is not at all, and 21 is black on white. */
function contrast(one: string, other: string): number {
  const light = (color: string): number => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [a, b] = [light(one), light(other)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

test('each file and link that the design names is there', () => {
  const files = [...design.matchAll(/`([\w.-]+\/[\w./-]+(?:\.\w+|\/))`/g)].map(([, name]) => name!)
  assert.ok(files.length > 15)
  for (const name of files) assert.ok(existsSync(join(HERE, name)) || existsSync(join(HERE, '..', name)), name)
  const headings = [...design.matchAll(/^#+ (.+)$/gm)].map(([, title]) => title!.toLowerCase().replaceAll(' ', '-'))
  for (const [, link] of design.matchAll(/\]\(([^)]+)\)/g)) assert.ok(link!.startsWith('#') ? headings.includes(link!.slice(1)) : existsSync(join(HERE, link!)), link)
})

test('the colors of the design are those of the page, and words can be read', () => {
  const rows = [...design.matchAll(/^\| `(--[\w-]+)` \| `(#\w+)` \| `(#\w+)` \| (.*) \|$/gm)]
  assert.ok(rows.length > 5)
  for (const [, name, ...colors] of rows) assert.deepEqual([home[0].get(name!), home[1].get(name!)], colors.slice(0, 2), name)
  for (const [, name, light, , words] of rows) {
    const [, said] = /([\d.]+) to 1/.exec(words!) ?? []
    if (said) assert.equal(contrast(light!, home[0].get('--paper')!).toFixed(1), said, name)
  }
  for (const colors of home) {
    for (const name of ['--ink', '--press', '--soft']) assert.ok(contrast(colors.get(name)!, colors.get('--paper')!) >= 4.5, name)
    assert.ok(contrast(colors.get('--on-press')!, colors.get('--press')!) >= 4.5, '--on-press')
  }
})

test('a button keeps its size when its words change, because the next press is at the same place, or right beside it', () => {
  const texts = { 'shot-go': ['shot.roll', 'shot.flip'], 'tape-go': ['tape.play', 'tape.stop', 'tape.again'], 'balls-go': ['balls.add', 'balls.again'], 'balls-pile': ['balls.pile', 'balls.kick'] }
  for (const [id, all] of Object.entries(texts)) assert.ok(page.includes(`id="${id}" data-widest={\`${all.map((name) => `\${t('table.${name}')}`).join('\\n')}\`}`), id)
  assert.match(read('src/styles/home.css'), /\.button\[data-widest\]::after \{ content: attr\(data-widest\);[^}]*white-space: pre-line;/)
})

test('what waits for a script is not there without one, whatever its own style says', () =>
  assert.match(read('src/styles/home.css'), /^\[hidden\] \{ display: none !important; \}$/m))

test('the accent is the same everywhere', () => {
  const docs = colorsOf('src/styles/docs.css')
  const [coral, press] = ['--coral', '--press'].map((name) => home.map((colors) => colors.get(name)!)) as [string[], string[]]
  assert.deepEqual(docs.map((colors) => colors.get('--sl-color-accent')), press)
  for (const [i, name] of ['../docs/logo-light.svg', '../docs/logo-dark.svg'].entries()) {
    const used = [...new Set(read(name).match(/#\w{6}/g))].sort()
    assert.deepEqual(used, [coral[i], home[i]!.get('--ink')].sort(), name)
  }
  assert.ok(read('public/favicon.svg').includes(coral[0]!), 'public/favicon.svg')
  for (const [name, color] of [['--coral', coral[0]], ['--ink', home[0].get('--ink')]]) assert.ok(page.includes(`.replaceAll('${color}', 'var(${name})')`), `the logo on the homepage keeps its own ${name}`)
})

test('the stations of the design are those of the page, in the same order', () => {
  const [overview, ...stations] = [...page.matchAll(/<h2[^>]*>\{t\('(\w+\.(?:header|title))'/g)].map(([, name]) =>
    english.t(name as 'wall.title', { thick: THICK, speed: SPEEDS.most }).replaceAll('\u00a0', ' '),
  )
  assert.ok(design.includes(`"${overview}"`) && design.includes(`"${en.features.title}"`))
  const rows = design.split('\n## The stations\n')[1]!.trim().split('\n\n')[0]!.split('\n').slice(2).map((row) => row.split('|')[1]!.trim())
  assert.deepEqual(rows, stations.slice(0, rows.length))
  assert.deepEqual(stations.slice(rows.length), ['Is it for your game?', 'Get it'])
})

test('the slogan and the description are in the English texts, word for word', () => {
  const [, slogan] = /the slogan "([^"]+)"/.exec(design)!
  assert.equal(en.hero.slogan, slogan)
  const { description } = JSON.parse(read('../package.json')) as { description: string }
  const [what, how] = description.split(/(?<=\.) /) as [string, string]
  assert.equal(`${en.hero.line.replace(/<[^>]+>/g, '')}.`, what)
  assert.ok(en.hero.why.startsWith(how))
  assert.equal(en.page.title, `Pinertia: ${what.slice(0, -1)}`)
  assert.equal(en.page.description, description)
})

test('pause takes nothing out of the page but its own sign, so nothing jumps when one presses it', () => {
  const rules = [...read('src/styles/home.css').matchAll(/^\s*([^{}\n]*\[data-(?:still|stands)\][^{}\n]*)\{([^{}]*)\}/gm)]
  assert.ok(rules.length > 1)
  for (const [, which, what] of rules)
    for (const one of which!.split(', ').filter((one) => /\[data-(?:still|stands)\]/.test(one)))
      if (!/^(?::root:not\(\[data-stands\]\) \.play|\[data-stands\] \.pause)$/.test(one.trim())) assert.match(what!, /^ opacity: [\d.]+; $/, one)
})
