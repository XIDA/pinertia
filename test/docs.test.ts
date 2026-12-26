// Everything that the documents say to a user is true: their code runs, and each public name says what it is.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { ERROR_CODES } from '../src/base/errors.ts'
import { createWorld, type Solid2D } from '../src/index.ts'
import { floor, open, post, solid } from './support.ts'
import { loadedBy, ROOT } from './files.ts'

/** Where `pinertia` is found: this package, or an empty project in which its packed file is installed. */
const PROJECT = process.env['PINERTIA_PROJECT'] ?? ROOT
/** The package as a user has it. */
const PACKAGE = PROJECT === ROOT ? ROOT : join(PROJECT, 'node_modules/pinertia')

const read = (name: string): string => readFileSync(join(ROOT, name), 'utf8')
const blocksOf = (text: string, language: string): string[] =>
  [...text.matchAll(new RegExp('^```' + language + '\\n([^]*?)^```', 'gm'))].map(([, code]) => code!)

/** Runs it as a module in the project and gives what it prints. */
const run = (code: string): string =>
  execFileSync(process.execPath, ['--input-type=module', '-'], { cwd: PROJECT, input: code, encoding: 'utf8' })

/** Just enough of a page to play 200 frames of 1/60 s, with the `keys` that go down and up, and stay down when the window loses the focus. It prints how many things were drawn, if a line ever went to where only a raised flipper is, and if it still does at the end. */
const pageWith = (keys: readonly string[]): string => `{
let drawn = 0, isUp = false, wasUp = false, now = 0
// The keys that would scroll the page around the game.
const scrolls = new Set(${JSON.stringify(keys)})
const listeners = {}
const tell = (name, event) => { for (const listener of listeners[name] ?? []) listener(event) }
const draw = () => { drawn++ }
const lineTo = (x, y) => { isUp ||= y > 110 && y < 140 }
const pen = new Proxy({ lineTo, fill: draw }, { get: (own, name) => own[name] ?? (() => {}) })
globalThis.document = { querySelector: () => ({ getContext: () => pen, addEventListener() {} }) }
globalThis.innerWidth = globalThis.innerHeight = globalThis.devicePixelRatio = 1
// In place of Three.js: everything is there, and nothing happens but the count of the frames.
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
    for (const key of ${JSON.stringify(keys)}) {
      const code = key === ' ' ? 'Space' : key.length > 1 ? key : 'Key' + key.toUpperCase()
      let isPrevented = false
      if (i % 40 === 0) tell('keydown', { key, code, timeStamp: now + 3, preventDefault: () => { isPrevented = true } })
      if (isPrevented) scrolls.delete(key)
      if (i % 40 === 20 && i < 160) tell('keyup', { key, code, timeStamp: now + 3 })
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
function play(page: string, hasFlipper: boolean, keys: readonly string[] = [' ', 'ArrowLeft', 'ArrowRight']): void {
  const whole = scriptOf(page, 'anything')
  const [drawn, wasUp, isUp, scrolls] = run(pageWith(keys) + whole)
    .trim()
    .split(' ')
  // On the other pages, only a ball draws lines at this height.
  if (hasFlipper) {
    assert.equal(wasUp, 'true', 'the flipper went up')
    assert.equal(isUp, 'false', 'no flipper stays up when the window has lost the focus')
  }
  assert.ok(Number(drawn) >= 200, `it drew ${drawn} times`)
  const used = keys.filter((key) => (key === ' ' ? /' '|Space: \[/.test(whole) : whole.includes(key.length > 1 ? key : `Key${key.toUpperCase()}`))).length
  assert.equal(keys.length - Number(scrolls), used, 'each key that it uses is kept from scrolling the page')
}

test('the example at the start of the README runs and prints what stands there', () => {
  const readme = read('README.md')
  assert.equal(run(blocksOf(readme, 'js').join('\n')), blocksOf(readme, 'text')[0])
})

test('the page in the README plays', () => play(blocksOf(read('README.md'), 'html')[0]!, true))

test('all code of the guide is one program that runs', () => {
  const blocks = blocksOf(read('docs/guide.md'), 'js')
  assert.ok(blocks.length > 10)
  run(blocks.join('\n'))
})

test('the two pages of the guide that draw what the engine knows play, and draw each line', () => {
  const pages = blocksOf(read('docs/guide.md'), 'html')
  assert.equal(pages.length, 2)
  const [flat, deep] = pages.map((page) => scriptOf(page.replace(/import \* as THREE from 'three'/, ''), ''))
  const all = '{ const list = debugLines(play), points = list.flatMap((one) => [...one.points]), kinds = new Set(list.map(({ kind }) => kind))'
  /** What it prints after the 200 frames of the page. */
  const after = (page: string, code: string): string[] => run(`${pageWith([' '])}\n${page}\nsetTimeout(() => ${all}\nconsole.log(${code}) })`).trim().split('\n').at(-1)!.split(' ') // prettier-ignore

  const own = `let ends = []\n${flat!.replace('pen.clearRect', 'ends = [], pen.clearRect').replace('pen.lineTo(', 'ends.push(points[i], points[i + 1]), ends.push(')}`
  const [isSame, kinds, isElsewhere] = after(own, `ends.join() === points.join(), kinds.size, Math.abs(world.ball(ball).y - 500) > 1`)
  assert.deepEqual([isSame, isElsewhere], ['true', 'true'], 'it draws all lines, and the ball moves')
  assert.ok(Number(kinds) >= 5, `it draws only ${kinds} kinds`)

  // As much of Three.js as this page hands its lines to.
  const three = `const THREE = new Proxy({
    LineSegments: class { constructor(geometry) { this.geometry = geometry } },
    BufferGeometry: class { attributes = {}; dispose() {} setAttribute(name, own) { this.attributes[name] = own } setDrawRange(from, count) { this.count = count } },
    BufferAttribute: class { constructor(array) { this.array = array } },
    Color: class { set(color) { this.color = color } toArray(array, at) { array.fill(this.color, at, at + 3) } },
  }, { get: (own, name) => own[name] ?? anything })\n`
  const [areSame, areColored, count] = after(three + deep!, `lines.geometry.attributes.position.array.slice(0, points.length).join() === points.join(),
    lines.geometry.attributes.color.array.slice(0, points.length).every((one) => Object.values(COLORS).includes(one)), lines.geometry.count * 3 - points.length`)
  assert.deepEqual([areSame, areColored, count], ['true', 'true', '0'])
})

test('the guide says how many files `pinertia/debug` loads beside the short file', () => {
  const [, count] = /the browser then loads (\d+) more files/.exec(read('docs/guide.md'))!
  assert.equal(Number(count), loadedBy('dist/debug.js', PACKAGE).size)
})

test('the examples in the comments of the source run, one after the other', () => {
  const examplesOf = (...names: string[]): string[] => names.flatMap((name) => [...read(name).matchAll(/^ *\* @example\n([^]*?)\*\//gm)].flatMap(([, text]) => blocksOf(text!.replace(/^ *\* ?/gm, ''), 'js')))
  const [three, two] = [examplesOf('src/base/api.ts', 'src/play.ts', 'src/debug.ts'), examplesOf('src/world/create-world.ts', 'src/base/api-2d.ts')]
  assert.ok(three.length > 3 && three.length <= 6, 'only what a reader needs most')
  assert.equal(two.length, 3, 'how a 2D world opens, and what is new in it')
  run(["import { createWorld } from 'pinertia'", "import { Play } from 'pinertia/play'", "import { debugLines } from 'pinertia/debug'", 'const world = createWorld()', 'const play = new Play(world)', ...three].join('\n'))
  run(["import { createWorld, slope } from 'pinertia'", 'const world = createWorld({ is2D: true })', ...two].join('\n'))
})

/** The errors that the comments of a file name, as "call code". */
const throwsIn = (name: string): string[] =>
  [...read(name).matchAll(/@throws ([^]*?)\n {3}\*(?:\/| @)[^]*?\n {2}(\w+)\(/g)].flatMap(([, words, call]) =>
    [...words!.matchAll(/`([\w-]+)`/g)].filter(([, code]) => (ERROR_CODES as readonly string[]).includes(code!)).map(([, code]) => `${call} ${code}`),
  )

test('each error that a comment names is the one that a game gets', () => {
  const at = (x: number, more = {}) => solid('post', post(x, 0), more)
  const two = open([floor(), at(300)], [0, 0, 0], 2)
  for (const x of [0, 100]) two.add({ at: [x, 0, 13.5] })
  const load = (into: ReturnType<typeof open>, options = {}) => () => into.load(two.save(), options)
  const small = createWorld({ maxBalls: 1 })
  small.add({ at: [0, 0, 13.5] })
  const cases: Record<string, () => unknown> = {
    'put place-taken': () => two.put({ ...at(0), id: 'other' }),
    'put bad-input': () => two.put({ ...at(400, { grip: -1 }), id: 'other' }),
    'aim too-fast': () => open([at(0, { motion: { is: 'slide', along: [1, 0, 0] } })]).aim('post', 500),
    'aim wrong-motion': () => open([at(0)]).aim('post', 1),
    'power wrong-motion': () => open([at(0)]).power('post', true),
    'add place-taken': () => two.add({ at: [0, 0, 13.5] }),
    'add too-many-balls': () => small.add({ at: [100, 0, 13.5] }),
    'load wrong-save': load(open([floor(), at(301)], [0, 0, 0], 2)),
    'load too-many-balls': load(open([floor(), at(300)])),
    'load place-taken': load(open([floor(), at(0)], [0, 0, 0], 2), { solidsMayDiffer: true }),
  }
  assert.deepEqual(throwsIn('src/base/api.ts').toSorted(), Object.keys(cases).toSorted(), 'Fix: give each error of a comment a case here.')
  for (const [name, act] of Object.entries(cases)) assert.throws(act, { code: name.split(' ')[1] }, name)
})

test('and so is each one that a comment of the 2D world names', () => {
  const at = (x: number, bounce = 0.5): Solid2D => ({ id: `post ${x}`, shapes: [{ is: 'wall', path: [[x, 0]], thick: 20 }], bounce, grip: 0.2 })
  const flat = createWorld({ is2D: true, maxBalls: 2 })
  flat.put(at(300))
  for (const x of [0, 100]) flat.add({ at: [x, 0] })
  const cases: Record<string, () => unknown> = {
    'put place-taken': () => flat.put(at(0)),
    'put bad-input': () => flat.put(at(400, -1)),
    'add place-taken': () => (flat.remove(1), flat.add({ at: [300, 0] })),
    'add too-many-balls': () => flat.add({ at: [200, 0] }),
  }
  assert.deepEqual(throwsIn('src/base/api-2d.ts').toSorted(), Object.keys(cases).toSorted())
  for (const name of ['put place-taken', 'put bad-input', 'add too-many-balls', 'add place-taken']) assert.throws(cases[name]!, { code: name.split(' ')[1] }, name)
})

test('the table of llms.txt runs', () => {
  const blocks = blocksOf(read('llms.txt'), 'js')
  assert.equal(blocks.length, 1)
  assert.match(run(blocks[0]!), /score: [1-9]\d*, drains: [1-9]/, 'the ball hits the bumper, and later the drain')
})

for (const name of readdirSync(join(ROOT, 'examples')).filter((one) => one !== 'controls.js'))
  test(`the example ${name} runs`, () => {
    if (name.endsWith('.html')) {
      play(read(`examples/${name}`), name === 'flipper.html')
      // The letters do the same as the arrows, and the space bar moves both.
      if (name === 'flipper.html') for (const keys of [['a', 'd'], [' ']]) play(read(`examples/${name}`), true, keys)
    }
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
    controls({ addEventListener: listen, clientWidth: 100 }, { KeyA: 'left', Space: ['left', 'right'] }, press)
  } finally {
    delete page.addEventListener
  }
  const after = (name: string, event: object = {}): string => {
    said.length = 0
    listeners[name]!({ preventDefault() {}, ...event })
    return said.join()
  }
  assert.equal(after('keydown', { key: 'a', code: 'KeyA' }), 'left up')
  assert.equal(after('keydown', { key: 'a', code: 'KeyA', repeat: true }), '')
  assert.equal(after('keyup', { key: 'a', code: 'KeyA' }), 'left down')
  for (const [key, code] of [['a', 'KeyQ'], ['A', 'KeyA'], ['ф', 'KeyA']]) {
    assert.equal(after('keydown', { key, code }), 'left up', 'the letter on the key counts, or its place')
    assert.equal(after('keyup', { key, code }), 'left down')
  }
  for (const with_ of ['ctrlKey', 'metaKey', 'altKey']) assert.equal(after('keydown', { key: 'a', code: 'KeyA', [with_]: true }), '', 'that belongs to the browser')
  assert.equal(after('keydown', { key: 'a', code: 'KeyA' }), 'left up')
  assert.equal(after('pointerdown', { pointerId: 1, offsetX: 10 }), 'left up')
  assert.equal(after('keyup', { key: 'A', code: 'KeyA' }), '', 'the finger still holds it')
  assert.equal(after('pointerdown', { pointerId: 2, offsetX: 90 }), 'right up')
  assert.equal(after('pointercancel', { pointerId: 1 }), 'left down', 'the key is up, also if somebody pressed Shift in between')
  assert.equal(after('keydown', { key: 'a', code: 'KeyA' }), 'left up')
  assert.equal(after('blur'), 'right down,left down')
  assert.equal(after('keyup', { key: 'a', code: 'KeyA' }), '')
  assert.equal(after('pointerup', { pointerId: 2 }), '')
  assert.equal(after('keydown', { key: ' ', code: 'Space' }), 'left up,right up', 'one key can move both')
  assert.equal(after('keydown', { key: 'a', code: 'KeyA' }), 'left up')
  assert.equal(after('keyup', { key: ' ', code: 'Space' }), 'right down', 'the other key still holds the left one')
  assert.equal(after('keyup', { key: 'a', code: 'KeyA' }), 'left down')
})

test('the space bar moves both flippers in each example that has two', () => {
  const pages = readdirSync(join(ROOT, 'examples')).filter((name) => name.endsWith('.html') && read(`examples/${name}`).includes("ArrowLeft: 'left'"))
  assert.equal(pages.length, 4)
  for (const name of pages) assert.ok(read(`examples/${name}`).includes("Space: ['left', 'right']"), name)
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
  const pages = ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md', 'AGENTS.md', 'docs/guide.md', 'docs/2d.md', 'docs/crowds.md', 'docs/many-balls.md', 'llms.txt']
  /** As GitHub names a heading. */
  const anchorsOf = (page: string): string[] =>
    [...read(page).matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
      title!
        .toLowerCase()
        .replace(/[^\w\- ]/g, '')
        .replaceAll(' ', '-'),
    )
  /** The address of a file of this repository on GitHub. */
  const OWN = /^https:\/\/(?:github\.com\/XIDA\/pinertia\/(?:blob|tree)|raw\.githubusercontent\.com\/XIDA\/pinertia)\/main\//
  for (const page of pages)
    for (const [, link] of read(page).matchAll(/(?:\]\(|src(?:set)?=")([^)"]+)[)"]/g)) {
      const isOwn = OWN.test(link!)
      if (/^https?:/.test(link!) && !isOwn) continue
      const [file, anchor] = link!.replace(OWN, '').split('#') as [string, string?]
      const to = file ? join(isOwn ? '.' : dirname(page), file) : page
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

test('each public name and each field has a comment in the source, which is the text of the API on the website', () => {
  const missing: string[] = []
  const names: string[] = []
  const look = (file: string, isPublic: (name: string) => boolean): void => {
    const lines = read(file).split('\n')
    const needsComment = (line: number, name: string): void => {
      // The body below the signatures of a function with several of them. No editor shows it.
      if (names.includes(name) && lines[line]!.endsWith('{')) return
      names.push(name)
      if (!lines[line - 1]!.endsWith('*/')) missing.push(`${file}:${line + 1} ${name}`)
    }
    lines.forEach((line, start) => {
      const [, kind, name] = /^export (?:declare )?(const|function|class|interface|type) (\w+)/.exec(line) ?? []
      if (!kind || !isPublic(name!)) return
      needsComment(start, name!)
      if (kind === 'function') return
      // Only a type has fields inside of fields. In all others, what stands deeper is code.
      const field = /interface|type/.test(kind) ? /^\s+(?:readonly )?(\w+)\??(?:\(|: )/ : /^ {2}(?!private |constructor)(?:readonly |get )?(\w+)(?:\(|: )/
      for (let i = start + 1; i < lines.length && !/^\S/.test(lines[i]!); i++) {
        const [, own] = field.exec(lines[i]!) ?? []
        // The kind of a shape or a motion: its comment stands above the brace.
        if (own && !/^\s+readonly is: '/.test(lines[i]!)) needsComment(i, `${name}.${own}`)
      }
    })
  }
  for (const entry of ['src/index.ts', 'src/testing.ts'])
    for (const [, list, from] of read(entry).matchAll(/^export (?:type )?(\*|\{[^}]+\}) from '\.\/(.+)'/gm))
      look(`src/${from}`, (name) => list === '*' || new RegExp(`\\b${name}\\b`).test(list!))
  look('src/play.ts', () => true)
  look('src/debug.ts', () => true)
  look('src/crowds.ts', () => true)
  for (const name of ['createWorld', 'World.step', 'Motion.tipSpeed', 'Mm', 'limits.restSpeed', 'ErrorCode', 'Play.go', 'Watch.step']) assert.ok(names.includes(name), `it looks at ${name}`)
  assert.deepEqual(missing, [], 'Fix: write a /** comment */ above each of them.')
})

test('the guide has each error code with its repair', () => {
  assert.deepEqual(rowsAfter(read('docs/guide.md'), '## Errors'), [...ERROR_CODES])
})
