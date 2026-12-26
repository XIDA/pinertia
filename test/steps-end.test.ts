// Each step ends, however fast a ball is. No game makes such speeds, but a broken save can hold them, and then an error is right, but never a page that hangs.
import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import type { SavedWorld, Solid } from '../src/index.ts'
import { BALL_FIELDS } from '../src/solver/save.ts'
import { crossings } from '../src/world/crossings.ts'
import { solverOf } from './crowd-scenes.ts'
import { flipper, floor, open, post, R, sensor, SLOPE, solid, state } from './support.ts'

/** Far more than such a step needs, also on a busy computer. */
const MOST_MS = 5000
/** An error if it takes longer, also in the middle of a loop that never ends. */
function endsSoon(name: string, play: () => void): void {
  const place = globalThis as unknown as { play?: () => void }
  place.play = play
  try {
    vm.runInThisContext('play()', { timeout: MOST_MS })
  } catch (error) {
    throw new Error(`${name}: ${(error as Error).message}`)
  } finally {
    delete place.play
  }
}

type Fields = Partial<Record<(typeof BALL_FIELDS)[number], number>>
/** The save with other numbers for its first ball. */
function withBall(saved: SavedWorld, fields: Fields): SavedWorld {
  const copy = JSON.parse(JSON.stringify(saved)) as SavedWorld
  const row = (copy.data as unknown as { engine: { balls: unknown[][] } }).engine.balls[0]!
  for (const [field, value] of Object.entries(fields)) row[BALL_FIELDS.indexOf(field as keyof Fields)] = value
  return copy
}

test('the search for crossings ends for a way that is no number, and for one so fast that a look goes no farther', () => {
  for (const [name, far, gapAt] of [
    ['no number', 1, () => NaN],
    ['no progress', 1e300, () => 1],
  ] as const) {
    let looks = 0
    const gap = (): number => {
      if (++looks > 10_000) throw new Error(`${name}: it never ends`)
      return gapAt()
    }
    const way = [
      { time: 0, at: [0, 0, 0] },
      { time: 0.5, at: [far, 0, 0] },
    ] as const
    assert.deepEqual(crossings(way, { gap, gapNear: () => gap, stays: () => false, speedAt: () => 0 }, false), [])
  }
})

test('each step ends for a very fast ball in a solid that lets it pass, and beside a flipper with a sensor', () => {
  const scenes: Record<string, (Solid | ReturnType<typeof sensor>)[]> = {
    gate: [floor(), solid('gate', post(0, 0, 30), { decide: () => 'pass' })],
    flipper: [floor(), flipper('left', -40, 0, 1), sensor('eye', post(0, 0, 60))],
  }
  for (const [name, solids] of Object.entries(scenes)) {
    const world = open(solids, SLOPE)
    world.add(state([5, -60, R], [0, 6, 0]))
    if (name === 'flipper') world.power('left', true)
    for (let i = 0; i < 2; i++) world.step()
    const saved = world.save()
    // The square of each number can still be used, but not the sum of two of these squares.
    for (const fields of [{ vx: 1.2e154, vy: 1.2e154 }, { vx: 1.2e154 }, { vx: 1e100 }] satisfies Fields[]) {
      world.load(withBall(saved, fields))
      endsSoon(`${name} with ${JSON.stringify(fields)}`, () => {
        for (let i = 0; i < 4; i++) world.step()
      })
    }
  }
})

test('a very fast ball at a flipper keeps a speed that is a number', () => {
  let tried = 0
  for (let i = 0; i < 100; i++) {
    const world = open([floor(), flipper('left', 0, 0, 1)], SLOPE)
    const at = [(i % 40) - 10, 15 + ((i * 7) % 40), R] as const
    if (!world.isFree(at, R)) continue
    world.add(state(at, [Math.cos(0.7 * i), Math.sin(0.7 * i), 0]))
    world.step()
    const ball = solverOf(world).balls[0]!
    ball.vx *= 1e100
    ball.vy *= 1e100
    // An error says that something is no number.
    for (let step = 0; step < 4; step++) world.step()
    tried++
  }
  assert.ok(tried > 50, `${tried} tried`)
})
