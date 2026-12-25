// A carried part presses a pile of pushed solids of very different weights into a corner. Nothing may get energy that the carried part did not give.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Solid, XY } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { box, pushed, randomOutline } from './pushed-shapes.ts'
import { dice, floor, open, SLOPE, solid, STEP, wall } from './support.ts'
import { WatchPushed } from './watch-pushed.ts'

const WITHIN = box(-90, 8, 90, 390)

function pileOf(seed: number, weights: readonly number[], count = 10): { physics: World; solids: Solid[] } {
  const d = dice(seed)
  const solids: Solid[] = [
    floor(-300, -300, 300, 600),
    solid('room', wall([...box(-100, 0, 100, 400), [-100, 0]], 5, 0, 60)),
    solid('press', wall([[-93, 380], [93, 380]], 4, 0, 60), { motion: { is: 'slide', along: [0, 1, 0] } }), // prettier-ignore
  ]
  const physics = open(solids, SLOPE)
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 300; k++) {
      const at: XY = [d.between(-62, 62), d.between(36, 335)]
      const { corners, r } = randomOutline(d)
      const small = corners.map(([x, y]): XY => [x * 0.55, y * 0.55])
      const options = { r: Math.min(r, 14), mass: d.pick(weights), brake: 0.03, within: WITHIN }
      const it = pushed(`p${i}`, at, small, { ...options, more: { bounce: d.next() * 0.8, grip: 0.2 } })
      try {
        physics.put(it)
        solids.push(it)
        break
      } catch {
        // Another place.
      }
    }
  return { physics, solids }
}

/** Joule of everything that is pushed. */
const energyIn = ({ balls }: SolverWorld): number =>
  balls.reduce((sum, { outline, held, mass, vx, vy }) => sum + (outline && !held ? (mass * (vx * vx + vy * vy)) / 2 : 0), 0)

/** The work of the carried parts in the last joint solve. */
const workIn = ({ contacts, parts, movers }: SolverWorld): number =>
  contacts.reduce((sum, { live, part, push, leverNormal }) => {
    const mover = live && part >= 0 ? movers[parts[part]!.mover] : undefined
    return mover && !mover.waiting ? sum + push * mover.speed * leverNormal : sum
  }, 0)

/** The most energy that one joint solve added to more than the work of the carried part. */
function mostAdded(physics: World, steps: number, move: (step: number) => void): number {
  if (!(physics instanceof RunningWorld)) throw new Error('This is no world of this engine.')
  const world = physics['solver']
  let [solves, before, most] = [world.jointSolves, 0, 0]
  const end = (): void => {
    if (before >= 0) most = Math.max(most, energyIn(world) - before - workIn(world))
    before = -1
  }
  world.onMoved = end
  // The solver counts a joint solve just before it begins.
  Object.defineProperty(world, 'jointSolves', {
    get: () => solves,
    set: (count: number) => {
      solves = count
      end()
      before = energyIn(world)
    },
  })
  for (let k = 0; k < steps; k++) {
    move(k)
    physics.step()
    end()
  }
  world.onMoved = null
  return most
}

test('a joint solve gives a pile of light and heavy solids no energy of its own', () => {
  // Without the limit in push-limit.ts, the leap of the joint solve makes far more energy here than the work of the carried part.
  for (const seed of [505, 511, 512, 513]) {
    const { physics } = pileOf(seed, [0.2, 10])
    const added = mostAdded(physics, 60, () => physics.aim('press', Math.max(-370, physics.moved('press') - 12.5)))
    assert.ok(added < 1, `seed ${seed}: ${added.toFixed(2)} J`)
  }
})

/** Without a limit of the push, the bar shoots a shape away with its own speed / sin(tilt): 29 times at 2 degrees. */
test('a smooth carried bar that leans to a wall shoots no pushed solid away', () => {
  for (const speed of [0.3, 3])
    for (const [corners, r] of [
      [[[0, 0]], 13.5],
      [box(-12, -12, 12, 12), 2],
      [
        [
          [-15, 0],
          [15, 0],
        ],
        10,
      ],
    ] as const)
      // prettier-ignore
      for (const tilt of [1, 2, 5, 10, 20])
        for (const weight of [0.2, 10]) {
          const [aside, up] = [60 * Math.cos((tilt * Math.PI) / 180), 60 * Math.sin((tilt * Math.PI) / 180)]
          const bar = wall([[-aside, 60 - up], [aside, 60 + up]], 4) // prettier-ignore
          const solids = [
            solid('wall', wall([[-800, -5], [800, -5]]), { grip: 0 }), // prettier-ignore
            solid('bar', bar, { grip: 0, motion: { is: 'carried', at: [0, 60, 0] } }),
            pushed('it', [0, 15], corners, { r, mass: weight }),
          ]
          const physics = open(solids)
          let fastest = 0
          for (let k = 0; k < Math.min(200, 60 / (speed * STEP * 1000)); k++) {
            const { at } = physics.where('bar')
            physics.carry('bar', { at: [0, Math.max(0, at[1] - speed * STEP * 1000)], angle: 0 })
            physics.step()
            const [x, y] = physics.where('it').velocity!
            fastest = Math.max(fastest, Math.hypot(x, y))
          }
          // A ball gets up to 5.1 times the speed of the bar here, from single hits.
          assert.ok(fastest < 6 * speed, `${tilt} degrees, weight ${weight}: ${fastest} m/s from ${speed}`)
        }
})

test('a pile that is pressed again and again stays outside of everything, and nobody holds the game up', () => {
  let strained = 0
  for (const [seed, weights] of [
    [600, [1]],
    [601, [0.2, 10]],
    [602, [0.2, 1, 10]],
  ] as const) {
    const { physics, solids } = pileOf(seed, weights)
    const watch = new WatchPushed(physics, solids)
    for (let k = 0; k < 200; k++) {
      const q = physics.moved('press')
      physics.aim('press', k % 100 < 70 ? Math.max(-360, q - 6) : Math.min(0, q + 6))
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${k}`)
    }
    strained += watch.watch.strained
  }
  assert.ok(strained < 40, `${strained} of 600 steps`)
})
