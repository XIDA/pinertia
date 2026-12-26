// A ball that gets too many contacts is held in the middle of a hit. Here that comes all the time, because the limit is very low: in piles under a press,
// over flippers, between pushed blocks, and in crowds, and a save goes to another world in between. LONG=1 plays many more scenes.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { World } from '../src/index.ts'
import { make, solverOf } from './crowd-scenes.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, R, solid, wall } from './support.ts'

/** With the fault for which this was written, 32 of 400 scenes threw an error, and scene 24 of the first 32. */
const SCENES = process.env['LONG'] ? 400 : 32
const STEPS = 480
const SAVED_AT = 200
/** Half of the inner width of the cup, and the height of its walls. */
const [HALF, HIGH] = [106, 2500]
const THICK = 4
/** So deep, in mm, may a ball be in a wall. What rests may be 0.008. */
const DEEP = 0.012
const KINDS = ['press', 'crowd', 'flippers', 'blocks'] as const

function build(seed: number): World {
  const d = dice(seed)
  const kind = KINDS[seed % 4]!
  const world = make(kind === 'crowd')
  world.gravity = kind === 'blocks' ? [0, -4, -9] : [0, -9.81, 0]
  world.ballBounce = d.pick([0, 0.4, 0.8])
  const side = HALF + THICK
  world.put(solid('cup', wall([[-side, HIGH], [-side, 0], [side, 0], [side, HIGH]], THICK, -60, 60), { bounce: 0.4, grip: d.pick([0, 0.2, 0.8]) })) // prettier-ignore
  if (kind === 'press') world.put(solid('press', wall([[-95, 700], [95, 700]], THICK, -40, 40), { motion: { is: 'slide', along: [0, -1, 0] } })) // prettier-ignore
  if (kind === 'flippers') for (const way of [1, -1] as const) world.put(flipper(way > 0 ? 'left' : 'right', -80 * way, 60, way))
  if (kind === 'blocks') {
    world.put(solid('floor', { is: 'floor', z: -R - 0.05, outline: box(-120, -10, 120, HIGH) }))
    for (let i = 0; i < 4; i++)
      world.put(pushed(`block${i}`, [-60 + 40 * i, 500 + 60 * i], box(-18, -10, 18, 10), { r: 3, from: -13, to: 13, mass: 0.2 }))
  }
  let y = 40
  for (let i = 0; i < (kind === 'crowd' ? 45 : 24); i++) {
    const radius = kind === 'press' ? d.between(5, 20) : R
    const at = [d.between(-70, 70), y + radius, 0] as const
    if (world.isFree(at, radius)) world.add({ at, radius, mass: (radius / R) ** 3 })
    y += radius * (kind === 'crowd' ? 1 : 1.4)
  }
  return world
}

function step(world: World, seed: number, i: number, limit: number): void {
  const solver = solverOf(world)
  const normal = solver.maxEvents
  if (KINDS[seed % 4] === 'press' && i % 120 === 0) world.aim('press', i % 240 === 0 ? 0.55 : 0)
  if (KINDS[seed % 4] === 'flippers') for (const id of ['left', 'right']) world.power(id, i % 60 < 30)
  // Only while it steps, because no save may have another limit.
  solver.maxEvents = limit
  world.step()
  solver.maxEvents = normal
}

/** What is wrong after a step, or null. */
function faultOf(world: World): string | null {
  const pairs = solverOf(world).contacts.filter(({ other }) => other >= 0).map(({ ball, other }) => `${Math.min(ball, other)}+${Math.max(ball, other)}`) // prettier-ignore
  if (new Set(pairs).size < pairs.length) return 'two balls have their contact twice'
  for (const { id, x, y, z, radius } of world.balls) {
    // A flipper can push a ball out below the walls or over them.
    if (Math.abs(z) > 60 || y > HIGH) continue
    const deep = Math.max(Math.abs(x) + radius - HALF, THICK + radius - y)
    if (deep > DEEP) return `ball ${id} is ${deep.toFixed(3)} mm in a wall`
  }
  return null
}

test('balls that are held in the middle of a hit break nothing, and none goes into a wall', () => {
  const faults: string[] = []
  let holds = 0
  for (let seed = 0; seed < SCENES; seed++) {
    const limit = dice(seed + 1000).pick([2, 4, 8, 16, 30])
    let world = build(seed)
    let i = 0
    try {
      for (let fault: string | null = null; i < STEPS && !fault; i++) {
        const saved = i === SAVED_AT ? world.save() : null
        step(world, seed, i, limit)
        fault = faultOf(world)
        if (saved) {
          const other = build(seed)
          other.load(saved)
          step(other, seed, i, limit)
          if (JSON.stringify(other.save()) !== JSON.stringify(world.save())) fault = 'other bits after a load'
          world = other
        }
        if (fault) faults.push(`scene ${seed}, step ${i}: ${fault}`)
      }
    } catch (error) {
      faults.push(`scene ${seed}, step ${i}: ${String(error)}`)
    }
    holds += solverOf(world).holds
  }
  assert.ok(holds > 100 * SCENES, `Only ${holds} times a ball was held, so this shows nothing.`)
  assert.deepEqual(faults, [])
})
