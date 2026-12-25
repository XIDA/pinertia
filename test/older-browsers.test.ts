// The package runs in browsers of 2020. The compiler holds it, and this test holds the compiler.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { transformSync } from 'esbuild'
import { ROOT } from './files.ts'

const read = (name: string): string => readFileSync(join(ROOT, name), 'utf8')
const files = globSync('dist/**/*.js', { cwd: ROOT })

test('the build knows no function that is newer than ES2020', () => {
  const config = read('tsconfig.build.json')
  assert.match(config, /"target": "ES2020"/)
  assert.match(config, /"lib": \["ES2020"\]/)
  assert.ok(!config.includes('"types": ["'), 'the types of Node bring newer ones')
})

/** Names since ES2021. `at` is also a name of our own, so only a count from the end tells the one of a list. */
const NEWER =
  /\.(?:findLast(?:Index)?|to(?:Sorted|Reversed|Spliced)|replaceAll|hasOwn|groupBy|isWellFormed|toWellFormed|withResolvers|at\(\s*-)|\bstructuredClone\b|\b(?:WeakRef|FinalizationRegistry|AggregateError|SuppressedError|Iterator|Float16Array)\b/

test('nothing in the package calls one', () => {
  for (const code of ['a.at(-1)', 'a.findLast(f)', 'a.toSorted(f)', 'Object.hasOwn(a, b)', 'new WeakRef(a)'])
    assert.match(code, NEWER)
  assert.ok(files.length > 50 && files.some((name) => name.endsWith('pinertia.min.js')), 'the files were found')
  for (const name of files) assert.doesNotMatch(read(name), NEWER, name)
})

/** The first ones that know all of ES2020 that this package needs. README.md names them. */
const OLDEST = ['chrome80', 'edge80', 'firefox74', 'safari13.1', 'ios13.4']

test('the browsers that the README names know its syntax', () => {
  // What they do not know, esbuild would write in another way. It also avoids two things that they know with a fault each: the next test looks for those.
  const supported = { destructuring: true, 'optional-chain': true }
  const written = (code: string, target: string | string[]): string =>
    transformSync(code, { target, format: 'esm', supported }).code
  for (const code of ['a ??= b', 'class A { b = 1 }']) assert.notEqual(written(code, OLDEST), written(code, 'esnext'), code)
  for (const name of files) assert.equal(written(read(name), OLDEST), written(read(name), 'esnext'), name)
  const [, chrome, firefox, safari, ios] =
    /Chrome and Edge (\d+), Firefox (\d+), and Safari ([\d.]+) \(iOS ([\d.]+)\)/.exec(read('README.md')) ?? []
  assert.deepEqual([`chrome${chrome}`, `edge${chrome}`, `firefox${firefox}`, `safari${safari}`, `ios${ios}`], OLDEST)
})

test('the package does nothing that some of them do wrong', () => {
  const faults: readonly [code: string, fault: RegExp][] = [
    // Safari before 14.1: the rest of a list that is written beside it.
    ['[a, ...b] = [3, 4]', /\.\.\.[\w$]+\]\s*=\s*\[/],
    // Chrome and Edge before 91: a spread in a call after `?.`.
    ['a?.b(...c, d)', /\?\.[\w$.]*\([^()]*\.\.\./],
  ]
  for (const [code, fault] of faults) {
    assert.match(code, fault)
    for (const name of files) assert.doesNotMatch(read(name), fault, name)
  }
})
