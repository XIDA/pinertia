// Everything that the documents say to a user is true: their code runs, and the API page has each public name once.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { ERROR_CODES } from '../src/base/errors.ts'
import { ROOT } from './files.ts'

/** Where `pinertia` is found: this package, or an empty project in which its packed file is installed. */
const PROJECT = process.env['PINERTIA_PROJECT'] ?? ROOT

const read = (name: string): string => readFileSync(join(ROOT, name), 'utf8')
const blocksOf = (text: string, language: string): string[] =>
  [...text.matchAll(new RegExp('^```' + language + '\\n([^]*?)^```', 'gm'))].map(([, code]) => code!)

/** Runs it as a module in the project and gives what it prints. */
const run = (code: string): string =>
  execFileSync(process.execPath, ['--input-type=module', '-'], { cwd: PROJECT, input: code, encoding: 'utf8' })

/** Just enough of a page to play 200 pictures of 1/60 s, with keys that go down and up, and stay down when the window loses the focus. It prints how many things were drawn, if a line ever went to where only a raised flipper is, and if it still does at the end. */
const PAGE = `{
let drawn = 0, isUp = false, wasUp = false, now = 0
// The keys that would scroll the page around the game.
const scrolls = new Set([' ', 'ArrowLeft', 'ArrowRight'])
const listeners = {}
const tell = (name, event) => { for (const listener of listeners[name] ?? []) listener(event) }
const draw = () => { drawn++ }
const lineTo = (x, y) => { isUp ||= y > 110 && y < 140 }
const pen = new Proxy({ lineTo, fill: draw }, { get: (own, name) => own[name] ?? (() => {}) })
globalThis.document = { querySelector: () => ({ getContext: () => pen, addEventListener() {} }) }
globalThis.innerWidth = globalThis.innerHeight = globalThis.devicePixelRatio = 1
// In place of Three.js: everything is there, and nothing happens but the count of the pictures.
globalThis.anything = new Proxy(function () {}, {
  get: (_, name) => (name === 'render' ? draw : name === 'children' ? [] : name === 'length' || name === Symbol.toPrimitive ? () => 1 : anything),
  set: () => true,
  apply: () => anything,
  construct: () => anything,
})
globalThis.addEventListener = (name, listener) => { (listeners[name] ??= []).push(listener) }
globalThis.performance = { now: () => now }
const frames = []
globalThis.requestAnimationFrame = (frame) => { frames.push(frame) }
setTimeout(() => {
  for (let i = 0; i < 200; i++) {
    for (const key of [' ', 'ArrowLeft', 'ArrowRight']) {
      let isPrevented = false
      if (i % 40 === 0) tell('keydown', { key, timeStamp: now + 3, preventDefault: () => { isPrevented = true } })
      if (isPrevented) scrolls.delete(key)
      if (i % 40 === 20 && i < 160) tell('keyup', { key, timeStamp: now + 3 })
    }
    if (i === 170) tell('blur', { timeStamp: now + 3 })
    if (i === 190) [wasUp, isUp] = [isUp, false]
    now += 1000 / 60
    frames.shift()(now)
  }
  console.log(drawn, wasUp, isUp, scrolls.size)
})
}`
/** The script of a page as one text, with something in place of Three.js. */
const scriptOf = (page: string, three: string): string =>
  /<script type="module">([^]*?)<\/script>/
    .exec(page)![1]!
    .replace("await import('three')", three)
    .replace("import { controls } from './controls.js'", () => read('examples/controls.js').replace('export ', ''))
function play(page: string, hasFlipper: boolean): void {
  const whole = scriptOf(page, 'anything')
  const [drawn, wasUp, isUp, scrolls] = run(PAGE + whole)
    .trim()
    .split(' ')
  if (hasFlipper) assert.equal(wasUp, 'true', 'the flipper went up')
  assert.equal(isUp, 'false', 'no flipper stays up when the window has lost the focus')
  assert.ok(Number(drawn) >= 200, `it drew ${drawn} times`)
  const used = ["' '", 'ArrowLeft', 'ArrowRight'].filter((key) => whole.includes(key)).length
  assert.equal(3 - Number(scrolls), used, 'each key that it uses is kept from scrolling the page')
}

test('the example at the start of the README runs and prints what stands there', () => {
  const readme = read('README.md')
  assert.equal(run(blocksOf(readme, 'js').join('\n')), blocksOf(readme, 'text')[0])
})

test('the page in the README plays', () => play(blocksOf(read('README.md'), 'html')[0]!, true))

test('the README names the packed file as it is', () => {
  const { version } = JSON.parse(read('package.json')) as { version: string }
  const names = read('README.md').match(/pinertia-\d[\w.-]*\.tgz/g)!
  assert.deepEqual([...new Set(names)], [`pinertia-${version}.tgz`])
})

test('all code of the guide is one program that runs', () => {
  const blocks = blocksOf(read('docs/guide.md'), 'js')
  assert.ok(blocks.length > 10)
  run(blocks.join('\n'))
})

test('the table of llms.txt runs', () => {
  const blocks = blocksOf(read('llms.txt'), 'js')
  assert.equal(blocks.length, 1)
  assert.match(run(blocks[0]!), /score: [1-9]/, 'the ball hits the bumper')
})

for (const name of readdirSync(join(ROOT, 'examples')).filter((one) => one !== 'controls.js'))
  test(`the example ${name} runs`, () => {
    if (name.endsWith('.html')) play(read(`examples/${name}`), name === 'flipper.html')
    else assert.match(run(read(`examples/${name}`)), /\S/)
  })

test('the keys and fingers of the examples hold a flipper until the last one lets go', async () => {
  const listeners: Record<string, (event: object) => void> = {}
  const listen = (name: string, listener: (event: object) => void): void => void (listeners[name] = listener)
  const said: string[] = []
  const page = globalThis as { addEventListener?: unknown }
  page.addEventListener = listen
  try {
    const { controls } = (await import(new URL('../examples/controls.js', import.meta.url).href)) as {
      controls: (canvas: object, keys: object, press: (id: string, on: boolean) => void) => void
    }
    const press = (id: string, on: boolean): void => void said.push(`${id} ${on ? 'up' : 'down'}`)
    controls({ addEventListener: listen, clientWidth: 100 }, { a: 'left' }, press)
  } finally {
    delete page.addEventListener
  }
  const after = (name: string, event: object = {}): string => {
    said.length = 0
    listeners[name]!({ preventDefault() {}, ...event })
    return said.join()
  }
  assert.equal(after('keydown', { key: 'a' }), 'left up')
  assert.equal(after('keydown', { key: 'a', repeat: true }), '')
  assert.equal(after('pointerdown', { pointerId: 1, offsetX: 10 }), 'left up')
  assert.equal(after('keyup', { key: 'a' }), '', 'the finger still holds it')
  assert.equal(after('pointerdown', { pointerId: 2, offsetX: 90 }), 'right up')
  assert.equal(after('pointercancel', { pointerId: 1 }), 'left down')
  assert.equal(after('keydown', { key: 'a' }), 'left up')
  assert.equal(after('blur'), 'right down,left down')
  assert.equal(after('keyup', { key: 'a' }), '')
  assert.equal(after('pointerup', { pointerId: 2 }), '')
})

test('the page in 3D says in words that it has no WebGL or no Three.js', () => {
  const saidWith = (three: string): string =>
    run(`globalThis.addEventListener = () => {}
    const page = { addEventListener() {} }
    globalThis.document = { querySelector: () => page }
    process.on('uncaughtException', ({ message }) => console.log(message, page.innerHTML))
    ${scriptOf(read('examples/table-three.html'), three)}`)
  const none = "{ WebGLRenderer: class { constructor() { throw new Error('no WebGL') } } }"
  assert.match(saidWith(none), /^no WebGL This page needs WebGL.*<a href="table.html">/)
  assert.match(saidWith("await Promise.reject(new Error('no net'))"), /^no net Three.js did not load.*<a href="table.html">/)
})

test('the two pictures of the table have the same table and game', () => {
  const gameOf = (name: string): string | undefined =>
    /\/\/ The table[^]*?(?=\/\/ The picture)/.exec(read(`examples/${name}`))?.[0]
  assert.ok(gameOf('table.html'))
  assert.equal(gameOf('table-three.html'), gameOf('table.html'), 'Fix: change both.')
})

test('no link inside of the repository leads nowhere', () => {
  const pages = ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md', 'AGENTS.md', 'docs/guide.md', 'docs/api.md']
  /** As GitHub names a heading. */
  const anchorsOf = (page: string): string[] =>
    [...read(page).matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
      title!
        .toLowerCase()
        .replace(/[^\w\- ]/g, '')
        .replaceAll(' ', '-'),
    )
  for (const page of pages)
    for (const [, link] of read(page).matchAll(/(?:\]\(|src(?:set)?=")(?!https?:)([^)"]+)[)"]/g)) {
      const [file, anchor] = link!.split('#') as [string, string?]
      const to = file ? join(dirname(page), file) : page
      assert.ok(existsSync(join(ROOT, to)), `${page} links to ${link}`)
      if (anchor) assert.ok(anchorsOf(to).includes(anchor), `${page} links to ${link}`)
    }
})

/** The rows of the first table after a heading: their names, without arguments. */
function rowsAfter(page: string, heading: string): string[] {
  const [, text] = page.split(`\n${heading}\n`)
  assert.ok(text, `Fix: add "${heading}".`)
  const part = text.split(/^#/m)[0]!
  return [...part.matchAll(/^\| `(\w[\w-]*\??)[^`]*` \|/gm)].map(([, name]) => name!)
}

test('the API page has each public name and each field once', () => {
  const page = read('docs/api.md')
  const [api, units, moment] = ['src/base/api.ts', 'src/base/units.ts', 'src/testing/inside-step.ts'].map(read) as [
    string,
    string,
    string,
  ]
  const wrong: string[] = []
  const compare = (heading: string, wanted: readonly string[]): void => {
    const rows = rowsAfter(page, heading)
    if (rows.toSorted().join() !== wanted.toSorted().join())
      wrong.push(`${heading}: it has ${rows.toSorted()}, and the code has ${wanted.toSorted()}`)
  }
  const interfaces = [...`${api}\n${moment}`.matchAll(/^export interface (\w+)[^{]*\{\n([^]*?)^\}/gm)]
  for (const [, name, body] of interfaces) {
    const fields = [...body!.matchAll(/^ {2}(?:readonly )?(\w+\??)[(:]/gm)].map(([, field]) => field!)
    compare(name === 'World' ? '## `World`' : `### \`${name}\``, fields)
  }
  for (const kind of ['Shape', 'Motion']) {
    const [, body] = new RegExp(`^export type ${kind} =\\n([^]*?)\\n\\n`, 'm').exec(api)!
    compare(`### \`${kind}\``, [...body!.matchAll(/is: '(\w+)'/g)].map(([, name]) => name!)) // prettier-ignore
  }
  compare('## Small types', [...units.matchAll(/^export type (\w+)/gm)].map(([, name]) => name!)) // prettier-ignore

  const entry = (name: string): string[] =>
    [...read(name).matchAll(/^export \{([^}]+)\}/gm)].flatMap(([, names]) =>
      names!.split(',').map((one) => one.replace(/\btype\b/, '').trim()),
    )
  compare('## `pinertia`', entry('src/index.ts'))
  compare(
    '## `pinertia/testing`',
    entry('src/testing.ts').filter((name) => !['MomentInStep', 'PlayingWorld'].includes(name)),
  )
  const calls = [...read('src/play.ts').matchAll(/^ {2}(?!constructor)(\w+)\(/gm)].map(([, name]) => name!)
  assert.ok(calls.length > 3)
  compare('### `Play`', calls)
  compare('## `pinertia/play`', ['Play', 'Quaternion'])
  const types = [...api.matchAll(/^export (?:type|interface) (\w+)/gm)].map(([, name]) => name!)
  for (const name of [...types, 'MomentInStep', 'PlayingWorld']) {
    const headings = page.match(new RegExp(`^##+ \`${name}\`$`, 'gm'))
    if (headings?.length !== 1) wrong.push(`${name} has ${headings?.length ?? 0} headings`)
  }
  assert.deepEqual(wrong, [], 'Fix: change docs/api.md.')
})

test('the guide has each error code with its repair', () => {
  assert.deepEqual(rowsAfter(read('docs/guide.md'), '## Errors'), [...ERROR_CODES])
})
