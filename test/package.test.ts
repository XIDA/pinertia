// The package as a user gets it: five entries, the right version, and no file that does not belong to it. `npm test` builds it first.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import type { createWorld, World } from '../src/index.ts'
import { fill } from './crowd-scenes.ts'
import { steer, table90 } from './debug-table.ts'
import { commentsOf, loadedBy, ROOT } from './files.ts'
import { randomGame } from './random-game.ts'
import { solid, wall } from './support.ts'

const own = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  version: string
  exports: object
  dependencies?: object
}

test('five entries give everything, and nothing more', async () => {
  const load = async (name: string): Promise<Record<string, unknown>> => (await import(name)) as Record<string, unknown>
  const entry = await load('pinertia')
  assert.deepEqual(Object.keys(own.exports), ['.', './crowds', './debug', './play', './testing'])
  assert.deepEqual(Object.keys(entry).sort(), [
    'PinertiaError',
    'STEPS_PER_SECOND',
    'behavior',
    'cos',
    'createWorld',
    'limits',
    'lineOf',
    'sin',
    'slope',
    'version',
  ])
  assert.deepEqual(Object.keys(await load('pinertia/play')), ['Play'])
  assert.deepEqual(Object.keys(await load('pinertia/crowds')), ['crowds'])
  assert.deepEqual(Object.keys(await load('pinertia/debug')), ['debugLines'])
  assert.deepEqual(Object.keys(await load('pinertia/testing')).sort(), ['Stuck', 'Watch', 'gapTo', 'insideStep'])
  assert.equal(entry['version'], own.version, 'Fix: write the same version in package.json and in src/base/version.ts.')
  assert.ok(Number.isInteger(entry['behavior']))
})

test('the one file for pages without a bundler is the same engine', async () => {
  const load = async (name: string): Promise<Record<string, unknown>> =>
    (await import(`../dist/${name}.js`)) as Record<string, unknown>
  const [one, main, play] = [await load('pinertia.min'), await load('index'), await load('play')]
  assert.deepEqual(Object.keys(one).sort(), [...Object.keys(main), ...Object.keys(play)].sort())
  assert.deepEqual([one['version'], one['limits']], [main['version'], main['limits']])
  for (let seed = 1; seed <= 6; seed++)
    randomGame(
      seed,
      [main, one].map((entry) => (entry as { createWorld: typeof createWorld }).createWorld()),
    )
  const { Play, PinertiaError, createWorld: open } = one as typeof import('../src/index.ts') & typeof import('../src/play.ts')
  assert.throws(() => new Play(open()).go(NaN), PinertiaError)
  const pages = ['README.md', ...globSync('examples/*.html', { cwd: ROOT })].map((name) => readFileSync(join(ROOT, name), 'utf8'))
  for (const page of pages) assert.match(page, /"pinertia": "[^"]*\/dist\/pinertia\.min\.js"/)
})

test('`debugLines` finds everything in a world of the one file, and in its `Play`', async () => {
  const load = async (name: string): Promise<object> => (await import(`../dist/${name}.js`)) as object
  const [one, main, { debugLines }] = [await load('pinertia.min'), { ...(await load('index')), ...(await load('play')) }, await load('debug')] as [Engine, Engine, typeof import('../src/debug.ts')] // prettier-ignore
  for (const is2D of [false, true]) {
    const [shown, wanted] = [one, main].map(({ createWorld, Play }) => {
      const world = table90(is2D, 0, createWorld)
      const play = new Play(world as World)
      let k = 0
      return Array.from({ length: 200 }, (_, picture) => {
        play.go(4.3 / 240, (step) => {
          steer(world, k++)
          step()
        })
        return debugLines(picture % 2 ? play : world).map(({ points, ...lines }) => ({ ...lines, points: [...points] }))
      })
    })
    assert.ok(new Set(wanted!.flat().map(({ kind }) => kind)).size >= 9)
    assert.deepEqual(shown, wanted)
  }
})
test('`crowds` play the same in a world of the one file', async () => {
  const load = async (name: string): Promise<object> => (await import(`../dist/${name}.js`)) as object
  const [one, main, { crowds }] = [await load('pinertia.min'), await load('index'), await load('crowds')] as [Engine, Engine, typeof import('../src/crowds.ts')] // prettier-ignore
  const [shown, wanted] = [one, main].map(({ createWorld }) => {
    const world = createWorld({ gravity: [0, -9.81, 0], crowds })
    world.put(solid('cup', wall([[0, 900], [0, 0], [200, 0], [200, 900]], 5, -40, 40), { bounce: 0.3 })) // prettier-ignore
    fill(world, 40, 200)
    return Array.from({ length: 200 }, () => {
      world.step()
      return [world.balls.map(({ x, y, vx, vy }) => [x, y, vx, vy]), world.ballHits.length]
    })
  })
  assert.deepEqual(shown, wanted)
})
type Engine = Pick<typeof import('../src/index.ts'), 'createWorld'> & typeof import('../src/play.ts')

/** By the shell, because npm is a script on Windows. */
const packed = (): string[] => {
  const told = execFileSync('npm pack --dry-run --json --ignore-scripts', { cwd: ROOT, shell: true, encoding: 'utf8' })
  const [{ files }] = JSON.parse(told) as [{ files: { path: string }[] }]
  return files.map(({ path }) => path)
}

test('the package needs no other one and holds only its own files', () => {
  assert.equal(own.dependencies, undefined)
  const files = packed()
  const needed = ['index', 'play', 'crowds', 'debug', 'testing'].flatMap((name) => [`${name}.js`, `${name}.d.ts`]).flatMap((name) => [
    ...loadedBy(`dist/${name}`).keys(),
  ])
  const texts = ['dist/pinertia.min.js', 'package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'docs/guide.md', 'llms.txt']
  assert.deepEqual(files.sort(), [...new Set([...needed, ...texts])].sort(), 'Fix: change `files` in package.json.')
})

test('no link in a text of the package leads to a file that is not in it', () => {
  const files = packed()
  for (const name of files.filter((file) => /\.(md|txt)$/.test(file)))
    for (const [, link] of readFileSync(join(ROOT, name), 'utf8').matchAll(/(?:\]\(|src(?:set)?=")(?!https?:|#)([^)#"]+)/g))
      assert.ok(files.includes(join(dirname(name), link!).replaceAll('\\', '/')), `${name} links to ${link}.\nFix: link to its address on GitHub.`)
}) // prettier-ignore

test('the code has no comments, and the types have all that the source has', () => {
  assert.deepEqual(commentsOf("a = '//' // b\n/* c */ `/* d */`"), ['// b', '/* c */'], 'comments are found')
  const code = ['index', 'play', 'crowds', 'debug', 'testing'].flatMap((name) => [...loadedBy(`dist/${name}.js`).values()])
  assert.deepEqual(
    code.flatMap(({ name, text }) => commentsOf(text).map((comment) => `${name}: ${comment}`)),
    [],
  )
  const helpIn = (text: string): string[] => (text.match(/\/\*\*[^]*?\*\//g) ?? []).map((help) => help.replace(/\s+/g, ' '))
  const types = ['index', 'play', 'crowds', 'debug', 'testing'].flatMap((name) => [...loadedBy(`dist/${name}.d.ts`).values()])
  for (const { name, text } of types) {
    const source = readFileSync(join(ROOT, name.replace('dist/', 'src/').replace('.d.ts', '.ts')), 'utf8')
    // The interface is all public. Of the other files, only what they export.
    const isPublic = name === 'dist/base/api.d.ts' || name === 'dist/base/api-2d.d.ts'
    const wanted = isPublic ? source : (source.match(/\/\*\*(?:(?!\*\/)[^])*\*\/\nexport /g) ?? []).join('')
    if (isPublic) assert.ok(helpIn(wanted).length > 40, 'the comments of the source are found')
    const help = helpIn(text)
    assert.deepEqual(
      helpIn(wanted).filter((one) => !help.includes(one)),
      [],
      name,
    )
  }
})

for (const module of [
  { module: 'NodeNext', moduleResolution: 'NodeNext' },
  { module: 'ESNext', moduleResolution: 'bundler' },
])
  test(`a strict TypeScript project finds the types with ${module.moduleResolution}`, () => {
    const folder = mkdtempSync(join(tmpdir(), 'pinertia-user-'))
    try {
      const typesOf = (name: string): string[] => [join(ROOT, `dist/${name}.d.ts`).replaceAll('\\', '/')]
      const paths = { pinertia: typesOf('index'), 'pinertia/play': typesOf('play'), 'pinertia/crowds': typesOf('crowds'), 'pinertia/debug': typesOf('debug'), 'pinertia/testing': typesOf('testing') }
      const compilerOptions = { ...module, target: 'ES2023', strict: true, noEmit: true, types: [], skipLibCheck: false, paths }
      writeFileSync(join(folder, 'package.json'), '{ "type": "module" }')
      writeFileSync(join(folder, 'tsconfig.json'), JSON.stringify({ compilerOptions }))
      writeFileSync(
        join(folder, 'game.ts'),
        "import { type AnySolid, createWorld, limits, type Solid, type World } from 'pinertia'\nimport { Play } from 'pinertia/play'\nimport { debugLines, type DebugKind, type DebugItem } from 'pinertia/debug'\nimport { crowds } from 'pinertia/crowds'\nimport { gapTo, Watch } from 'pinertia/testing'\n" +
          "const post: Solid = { id: 'post', shapes: [{ is: 'wall', path: [[0, 0]], thick: 10, bottom: 0, top: 40 }], bounce: 0.5, grip: 0.2 }\n" +
          'export const world: World = createWorld({ maxBalls: 4, crowds })\nworld.put(post)\nexport const watch = new Watch(world)\n' +
          'export const gap: number = gapTo(post)([0, 0, 0])\nexport const speed: 12 = limits.solidSpeed\n' +
          'export const at: number | undefined = new Play(world).ball(1)?.at[0]\n' +
          "const flat = createWorld({ gravity: [0, -1], crowds: undefined })\nconst kinds: DebugKind[] = ['hit', 'speed']\n" +
          'export const lines: readonly DebugItem[] = [world, new Play(world), flat, new Play(flat)].flatMap((one) => debugLines(one, kinds))\n' +
          "// @ts-expect-error: no such kind.\ndebugLines(world, ['hits'])\n" +
          "const plastic = { bounce: 0.5, grip: 0.2 }\nexport const table: AnySolid[] = [\n" +
          "  { ...plastic, id: 'gate', shapes: post.shapes, decide: ({ away }) => (away[0] > 0 ? 'pass' : 'bounce') },\n" +
          "  { id: 'back', shapes: post.shapes, ...plastic, decide: ({ speed }, { tag }) => (tag ? speed : 'bounce') },\n" +
          "  { id: 'eye', shapes: post.shapes, sensor: true },\n" +
          "  // @ts-expect-error: a sensor has no bounce.\n  { id: 'eye', shapes: post.shapes, sensor: true, ...plastic },\n" +
          "  // @ts-expect-error: a sensor decides nothing.\n  { id: 'eye', shapes: post.shapes, sensor: true, decide: () => 'pass' },\n]\nfor (const one of table) world.put(one)\n" +
          'const [any] = world.solids\nif (any) world.put(any)\nexport const { decide, kick, bounce, grip } = any!\n' +
          '// @ts-expect-error: for a sensor, this has a `bounce` that is undefined, and `put` refuses it.\nworld.put({ id: any!.id, shapes: any!.shapes, sensor: any!.sensor, bounce })\n' +
          '// @ts-expect-error: an own object is not the world.\nnew Watch({ ...world, load: (saved: string) => world.load(JSON.parse(saved)) })\n' +
          '// @ts-expect-error: the types are real, and not `any`.\nworld.put({ id: 5 })\n',
      )
      execFileSync('npx tsc --project ' + JSON.stringify(folder), { cwd: ROOT, shell: true, encoding: 'utf8' })
    } catch (error) {
      assert.fail((error as { stdout?: string }).stdout ?? String(error))
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
