// A ball falls into a wedge so narrow that friction locks it there, and others come down on it. They roll on to the next wall. None hangs on the locked ball.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { open, R, run, solid, STEP, wall } from './support.ts'

const GRIPS = [0.2, 0.8]
/** Half the width of each wall, in mm. The left one stands upright, and its side is at x = HALF. */
const HALF = 4
/** A ball that rests is nearer to a wall than this, in mm. */
const NEAR = 0.1

/**
 * The first ball falls into the wedge between the left wall and what stands across from it, and is locked there. The others come after it, each so many mm
 * further to the right than the left wall lets it. Tells what is wrong after two seconds.
 */
function fall(across: Shape, left: number, right: number, start: number, places: readonly number[]): string | undefined {
  const world = open([], [0, -9.81, 0], 3)
  world.ballBounce = 0
  world.put(solid('left', wall([[0, 200], [0, -100]], HALF, -40, 40), { bounce: 0, grip: left })) // prettier-ignore
  world.put(solid('across', across, { bounce: 0, grip: right }))
  for (const [k, place] of [1, ...places].entries())
    world.add({ at: [HALF + R + place, 60 + 45 * k, 0], velocity: [0, -start, 0] })
  run(world, 2 / STEP)
  const solver = (world as RunningWorld)['solver']
  const before = solver.holds
  run(world, 0.25 / STEP)
  if (solver.holds > before) return `held ${solver.holds - before} times in a quarter of a second`
  // Three balls can hold each other as an arch, by the friction between them.
  if (places.length > 1) return undefined
  const { x, y } = world.balls[1]!
  const room = world.room([x, y, 0], R)
  return room > NEAR ? `the second ball hangs ${room.toFixed(1)} mm away from each wall` : undefined
}

/** A wall that leans away from the left one by so many degrees. The wedge is as wide as a ball at y = 0. */
function leaning(degrees: number): Shape {
  const tilt = Math.tan((degrees * Math.PI) / 180)
  const x = 2 * R + 2 * HALF
  return wall([[x - 100 * tilt, -100], [x + 200 * tilt, 200]], HALF, -40, 40) // prettier-ignore
}

for (const places of [[0.5], [4], [13], [3, 5]])
  test(`${places.length > 1 ? 'two balls roll' : 'a ball rolls'} off another one that friction locks between two walls, at ${places.join(' and ')} mm`, () => {
    const faults: string[] = []
    for (let degrees = 8; degrees <= 20; degrees += 2)
      for (const left of GRIPS)
        for (const right of GRIPS)
          for (const start of [0, 2]) {
            const fault = fall(leaning(degrees), left, right, start, places)
            if (fault) faults.push(`${degrees} degrees, grips ${left} and ${right}, ${start} m/s: ${fault}`)
          }
    assert.deepEqual(faults, [])
  })

for (const place of [0.5, 13])
  test(`a ball rolls off another one that friction locks between a wall and an arc, at ${place} mm`, () => {
    const faults: string[] = []
    for (const radius of [45, 60, 75, 90])
      // So many mm less than a ball fits between the two.
      for (const less of [1, 2, 3])
        for (const left of GRIPS)
          for (const start of [0, 2]) {
            const at = [HALF + 2 * R - less + HALF + radius, 0] as const
            const arc: Shape = { is: 'arc', at, radius, start: 90, sweep: 120, thick: 2 * HALF, bottom: -40, top: 40 }
            const fault = fall(arc, left, 0.2, start, [place])
            if (fault) faults.push(`arc of ${radius}, ${less} mm less, grip ${left}, ${start} m/s: ${fault}`)
          }
    assert.deepEqual(faults, [])
  })
