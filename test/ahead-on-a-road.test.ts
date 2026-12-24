// A question that never ends stops the whole game, and no test can stop it from inside. So the question is asked in a process of its own.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import type { Ahead } from '../src/index.ts'

const support = JSON.stringify(new URL('./support.ts', import.meta.url).href)

/** The way comes to the road exactly over the border of its two triangles. A hair beside it, the answer must be nearly the same. */
const code = `
const { open, R, solid, STILL } = await import(${support})
const road = { is: 'road', path: [[-30, -40, 20], [80, 60, 40]], width: 40, side: 8 }
const physics = open([solid('road', road)], STILL, 1)
const answers = [0.001, 0].map((x) => physics.ahead([-60 + x, -20, 60], [160, 100, -60], R))
console.log(JSON.stringify(answers))
`

test('a way that meets the border of two triangles of a road has an answer', () => {
  const { stdout, stderr, error } = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    encoding: 'utf8',
    timeout: 20_000,
  })
  assert.equal(error, undefined, `no answer: ${error?.message} ${stderr}`)
  const [beside, exact] = JSON.parse(stdout) as [Ahead, Ahead]
  assert.equal(exact.solid, 'road')
  assert.ok(Math.abs(exact.share - beside.share) < 1e-4, `${exact.share}, and ${beside.share} a hair beside it`)
})
