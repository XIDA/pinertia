// A wrong index in a list of numbers does not stop JavaScript. This game runs with a solver that looks at each index, see checked-indexes.ts.
import assert from 'node:assert/strict'
import test from 'node:test'
import { checkIndexes, placesChecked } from './checked-indexes.ts'

const { play, small } = await import('./small-game.ts')
const { Ball, SolverWorld } = await import('../src/solver/world.ts')
const { Meetings } = await import('../src/solver/meetings.ts')
const { step } = await import('../src/solver/step.ts')

const STEPS = process.env['LONG'] ? 100_000 : 5000

test('no index of the solver is wrong in a whole game', () => {
  const physics = small()
  play(physics, 0, STEPS, () => {})
  for (const ball of physics.balls) assert.ok(Number.isFinite(ball.x + ball.y + ball.z + ball.vx + ball.vy + ball.vz))
  physics.free()
  assert.ok(placesChecked > 60, `only ${placesChecked} places are checked`)
})

test('a wrong index in a list of numbers stops the game', () => {
  const world = new SolverWorld()
  const ball = Object.assign(new Ball(), { z: 1, radius: 0.0135, inverseMass: 12.5, inverseInertia: 171_468 })
  Object.assign(world, { balls: [ball], meetings: new Meetings(1) })
  step(world, 1 / 240)
  ball.near.push(7)
  assert.throws(() => step(world, 1 / 240), /Nothing at index 7 of a list of 0/)
})

test('each index read becomes a check', () => {
  assert.equal(checkIndexes('a.b[i]!.c + d[e[j]!]!'), 'readChecked(a.b, i).c + readChecked(d, readChecked(e, j))')
  assert.equal(checkIndexes('w.grid[y * n + x]![k]!'), 'readChecked(readChecked(w.grid, y * n + x), k)')
  assert.equal(checkIndexes('if (a[i] !== b[i]!== c) x'), 'if (a[i] !== b[i]!== c) x')
})
