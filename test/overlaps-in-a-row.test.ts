// What a press leaves in a row of pushed solids: they come to rest at once and never creep, and nothing stays deeper in its neighbor than what rests
// may be.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, World } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { box, LEVEL, MANY, pushed, WIDE } from './pushed-shapes.ts'
import { dice, open, solid, STEP, wall } from './support.ts'
import { WatchPushed } from './watch-pushed.ts'

/** In mm: DEEPEST_REST in src/solver/contact-time.ts, and a hair for rounding. */
const DEEPEST = 0.00801
const HALF = 15

interface Row {
  readonly world: World
  readonly watch: WatchPushed
  /** How deep each of them is in the next one, and the last one in the wall behind the row. Below 0, there is room. */
  readonly overlaps: () => number[]
  readonly fastest: () => number
}

/** A row of crates between a bar that the game leads and a wall. */
function row(seed: number, count: number): Row {
  const d = dice(seed)
  const bar = solid('bar', wall([[-60, 0], [120, 0]], 5), { motion: { is: 'carried', at: [0, 0, 0], letsGo: false }, bounce: 0 }) // prettier-ignore
  const crates = Array.from({ length: count }, (_, i): Solid => {
    const options = { mass: d.pick([0.2, 1, 3]), brake: d.pick([0.3, 1]), within: WIDE, more: { bounce: 0, grip: 0 } }
    return pushed(`crate${i}`, [30, 6 + HALF + i * (2 * HALF + 0.01)], box(-20, 5 - HALF, 20, HALF - 5), options)
  })
  const end = 6 + count * (2 * HALF + 0.01) + 20
  const solids = [bar, solid('wall', wall([[-100, end + 5], [200, end + 5]], 5), { bounce: 0 }), ...crates] // prettier-ignore
  const world = open(solids, LEVEL)
  const placeOf = (i: number): number => world.where(`crate${i}`).at[1]
  return {
    world,
    watch: new WatchPushed(world, solids),
    overlaps: () => crates.map((_, i) => placeOf(i) + HALF - (i + 1 < count ? placeOf(i + 1) - HALF : end)),
    fastest: () => Math.max(...crates.map(({ id }) => Math.hypot(...(world.where(id).velocity as [number, number])))),
  }
}

/** The bar goes up for so many steps, faster and faster, and then back. */
function press({ world, watch }: Row, steps: number, after?: () => void): void {
  for (let step = 0; step < 2 * steps; step++) {
    const y = world.where('bar').at[1]
    const way = Math.min(0.24 * (1 + step / 50), 3) * STEP * 1000
    world.carry('bar', { at: [0, step < steps ? y + way : Math.max(0, y - way)], angle: 0 })
    assert.equal(watch.step(), undefined, `step ${step}`)
    after?.()
  }
}

test('a row that was pressed does not creep', () => {
  for (const count of [2, 3, 5])
    for (let seed = 0; seed < 6 * MANY; seed++) {
      const it = row(seed, count)
      press(it, 100)
      // The last one that the bar gave a speed may still slide.
      for (let step = 0; step < 100; step++) it.world.step()
      for (let step = 0; step < 500; step++) {
        it.world.step()
        assert.ok(it.fastest() < 1e-6, `${count} crates, seed ${seed}, step ${step}: ${it.fastest()} m/s`)
      }
    }
})

test('two that are deeper in each other than what rests may be come apart, whatever holds them', () => {
  for (const count of [3, 5])
    for (let seed = 0; seed < 6 * MANY; seed++)
      for (const deep of [0.01, 0.05])
        for (const moved of [0, count >> 1]) {
          const it = row(seed, count)
          press(it, 100)
          const { balls } = (it.world as unknown as { solver: SolverWorld }).solver
          balls[moved]!.y += deep / 1000
          for (let step = 0; step < 240; step++) it.world.step()
          const deepest = Math.max(...it.overlaps())
          assert.ok(deepest < DEEPEST, `${count} crates, seed ${seed}, number ${moved} by ${deep} mm: still ${deepest} mm`)
        }
})

test('a row of ten that is pressed harder and harder: no overlap adds up', () => {
  let deepest = 0
  for (let seed = 0; seed < 3 * MANY; seed++) {
    const it = row(seed, 10)
    press(it, 300, () => {
      deepest = Math.max(deepest, ...it.overlaps())
    })
  }
  assert.ok(deepest > 0.001, 'the bar has pressed them into each other')
  assert.ok(deepest < DEEPEST, `${deepest} mm`)
})
