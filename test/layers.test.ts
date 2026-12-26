// The engine has layers, and imports go only down: the entry, the world, the solver, and the base. What helps a game to draw and
// the help for tests lie above them, each with an entry of its own, so a game loads only what it uses. Nothing comes from outside.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importsOf, sources, type SourceFile } from './files.ts'

/** The lowest one first. */
const LAYERS = ['src/base/', 'src/solver/', 'src/world/', 'src/index.ts', 'src/play.ts', 'src/debug.ts', 'src/testing/', 'src/testing.ts'] // prettier-ignore
const ENTRIES = ['src/index.ts', 'src/play.ts', 'src/debug.ts', 'src/testing.ts']
/** An entry may only know the types of another one, or a game would load both. */
const TYPES = /^import type .* from '\.\/play\.ts'$/gm
/** Not in the package and not in the main entry: only tests and measurements switch it on, until somebody decides how a game does. See crowdsIn in world.ts. */
const WAITING = 'src/solver/crowd.ts'
const layerOf = (name: string): number => LAYERS.findIndex((layer) => name.startsWith(layer))

function wrongImports(files: readonly SourceFile[]): string[] {
  const names = new Set(files.map(({ name }) => name))
  return files.flatMap((file) =>
    importsOf({ ...file, text: file.text.replace(TYPES, '') })
      .filter((from) => !names.has(from) || layerOf(from) > layerOf(file.name) || ENTRIES.includes(from))
      .map((from) => `${file.name} imports ${from}`),
  )
}

/** The ways from file to file that come back to their start. */
function circles(files: readonly SourceFile[]): string[] {
  const imports = new Map(files.map((file) => [file.name, importsOf(file)]))
  const done = new Set<string>()
  const found: string[] = []
  const visit = (name: string, way: readonly string[]): void => {
    if (way.includes(name)) return void found.push([...way.slice(way.indexOf(name)), name].join(' > '))
    if (done.has(name)) return
    for (const next of imports.get(name) ?? []) visit(next, [...way, name])
    done.add(name)
  }
  for (const { name } of files) visit(name, [])
  return found
}

test('every file is in a layer, says its job in the first line, and is used', () => {
  const files = sources()
  assert.ok(files.length > 5, `only ${files.length} files found`)
  const used = new Set([...ENTRIES, WAITING, ...files.flatMap(importsOf)])
  for (const { name, text } of files) {
    assert.ok(layerOf(name) >= 0, `${name} is in no layer.\nFix: move it to one of ${LAYERS.join(', ')}.`)
    assert.match(text, /^\/\/ .+/, `${name} does not say its job.\nFix: start it with one line of comment.`)
    assert.ok(used.has(name), `No file imports ${name}.\nFix: delete it.`)
  }
})

test('no file imports a higher layer, a package, or a file from outside', () => {
  assert.deepEqual(wrongImports(sources()), [])
})

test('no file imports itself on a way over others', () => {
  assert.deepEqual(circles(sources()), [])
})

test('the search finds each kind of wrong import', () => {
  const [low, high] = ['src/base/low.ts', 'src/world/high.ts']
  const wrongWith = (text: string): number =>
    wrongImports([
      { name: low, text },
      { name: high, text: '' },
    ]).length
  for (const text of [
    "import { high } from '../world/high.ts'",
    "import type {\n  High,\n} from '../world/high.ts'",
    "export * from '../world/high.ts'",
    "import '../../test/files.ts'",
    "import { readFileSync } from 'node:fs'",
    "const some = await import('some-package')",
  ])
    assert.equal(wrongWith(text), 1, text)
  assert.equal(wrongWith("// import { high } from '../world/high.ts'"), 0)
  const [play, debug] = ['src/play.ts', 'src/debug.ts']
  const asEntry = (text: string): number => wrongImports([{ name: play, text: '' }, { name: debug, text }]).length // prettier-ignore
  assert.equal(asEntry("import type { Play } from './play.ts'"), 0, 'only its types')
  assert.equal(asEntry("import { Play } from './play.ts'"), 1)
  const around = [
    { name: low, text: "import '../world/high.ts'" },
    { name: high, text: "import '../base/low.ts'" },
  ]
  assert.deepEqual(circles(around), [`${low} > ${high} > ${low}`])
})
