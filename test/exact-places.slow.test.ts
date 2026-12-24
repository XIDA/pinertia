// Exactly symmetrical places, which random tables almost never hit: a gap of exactly one ball, rows that touch, corners, and shafts.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Solid, XY, XYZ } from '../src/index.ts'
import { ballOf, flipper, floor, open, post, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'
import { Watch, watchFor } from '../src/testing/watch.ts'

/** A little more or less than exact, in mm. */
const ALMOST = [0, 1e-12, -1e-12, 1e-9, -1e-9, 1e-6, -1e-6, 1e-4, -1e-4, 1e-2, -1e-2, -0.1, -1]
const SPEEDS = [0.1, 1, 3, 10, 14.9]
const DOWN: XYZ = [0, 0, -9.81]

/** Four upright walls whose inner sides are here. */
const room = (x0: number, x1: number, y0: number, y1: number): Solid => {
  const corners: XY[] = [[x0 - 5, y0 - 5], [x1 + 5, y0 - 5], [x1 + 5, y1 + 5], [x0 - 5, y1 + 5], [x0 - 5, y0 - 5]] // prettier-ignore
  return solid('room', wall(corners, 5, -10, 60))
}
const ball = (x: number, y: number, vx = 0, vy = 0) => state([x, y, R], [vx, vy, 0])

/** Collects the faults of all cases of one test. */
function cases() {
  const faults: string[] = []
  let count = 0
  const run = (
    name: string,
    solids: readonly Solid[],
    balls: readonly ReturnType<typeof ball>[],
    {
      gravity = DOWN,
      seconds = 0.5,
      before,
    }: { gravity?: XYZ; seconds?: number; before?: (physics: World, step: number) => void } = {},
  ): void => {
    count++
    const physics = open(solids, gravity, balls.length)
    for (const one of balls) physics.add(one)
    const fault = watchFor(new Watch(physics, solids), seconds, before && ((step) => before(physics, step)))
    if (fault) faults.push(`${name}: ${fault}`)
    const fastest = Math.max(...physics.balls.map(({ vx, vy, vz }) => Math.hypot(vx, vy, vz)))
    if (fastest > 60) faults.push(`${name}: a ball flies with ${fastest} m/s`)
    physics.free()
  }
  const finish = (least: number): void => {
    assert.deepEqual(faults.slice(0, 8), [], `${faults.length} of ${count} cases`)
    assert.ok(count >= least, `only ${count} cases`)
  }
  return { run, finish }
}

test('a ball meets a gap of exactly its own size', () => {
  const { run, finish } = cases()
  for (const more of ALMOST) {
    for (const speed of SPEEDS) {
      for (const r of [2, 5, 10]) {
        const x = R + r + more / 2
        const posts = [solid('left', post(-x, 0, r)), solid('right', post(x, 0, r))]
        run(`${more} mm wider, ${speed} m/s, posts of ${r}`, [floor(), room(-100, 100, -200, 200), ...posts], [ball(0, 100, 0, -speed)], { gravity: SLOPE }) // prettier-ignore
      }
    }
  }
  finish(195)
})

test('balls in a row that touch exactly, alone and in a room that they fill', () => {
  const { run, finish } = cases()
  for (const speed of SPEEDS) {
    for (const more of [0.00001, 0.0001, 0.001, 0.01, 0.1]) {
      for (const n of [2, 5, 9]) {
        const row = Array.from({ length: n }, (_, i) => ball(R + i * (2 * R + more / n / 2) + more / 4, 0, i ? 0 : speed))
        run(`${n} balls fill the room, ${more} mm more, ${speed} m/s`, [floor(), room(0, n * 2 * R + more, -100, 100)], row)
      }
    }
    for (const n of [3, 6]) {
      for (const y of [0, 1e-9, 1e-3]) {
        const row = Array.from({ length: n }, (_, i) => ball(i * 2 * R, 0))
        run(`${n} balls are hit ${y} mm beside, ${speed} m/s`, [floor(), room(-200, 400, -100, 100)], [...row, ball(-100, y, speed)]) // prettier-ignore
      }
    }
  }
  finish(105)
})

test('a ball flies exactly into a corner and exactly at the end of a wall', () => {
  const { run, finish } = cases()
  for (const speed of SPEEDS) {
    for (const angle of [90, 60, 45, 30, 10]) {
      const half = ((angle / 2) * Math.PI) / 180
      const end = (side: number): XY => [200 * Math.cos(half), side * 200 * Math.sin(half)]
      const sides = [solid('one', wall([[0, 0], end(1)], 1)), solid('other', wall([[0, 0], end(-1)], 1)), solid('lid', wall([[220, -200], [220, 200]]))] // prettier-ignore
      if ((R + 1) / Math.sin(half) < 170)
        run(`corner of ${angle} degrees, ${speed} m/s`, [floor(), ...sides], [ball(180, 0, -speed)])
    }
    for (const r of [0.1, 0.5, 2]) {
      for (const y of [0, 1e-10, 1e-7, 1e-4]) {
        const line = solid('line', wall([[0, 0], [100, 0]], r)) // prettier-ignore
        run(`wall of ${r}, ${y} mm beside, ${speed} m/s`, [floor(), room(-200, 200, -100, 100), line], [ball(-100, y, speed)])
      }
    }
  }
  finish(80)
})

test('balls fall on each other in a shaft that is exactly one ball wide', () => {
  const { run, finish } = cases()
  for (const more of [0.00001, 0.001, 0.01, 0.1]) {
    for (const n of [2, 6, 10]) {
      const wide = 2 * R + more
      const lid = { ...floor(), id: 'lid', shapes: [{ is: 'floor', z: wide, outline: [[-300, -300], [300, -300], [300, 900], [-300, 900]] }] } as Solid // prettier-ignore
      const pile = Array.from({ length: n }, (_, i) => ({ ...ball(0, R + i * (2 * R + 1.3), 0, -i), at: [0, R + 0.5 + i * (2 * R + 1.3), R + more / 2] as XYZ })) // prettier-ignore
      run(`${n} balls, ${more} mm more`, [floor(), lid, room(-R - more / 2, R + more / 2, 0, 800)], pile, { gravity: [0, -9.81, 0], seconds: 1 }) // prettier-ignore
    }
  }
  finish(12)
})

test('a slider that starts at the ball, against a wall, and turns back at every step', () => {
  const { run, finish } = cases()
  const slider = (id: string, x: number, way: number): Solid => solid(id, wall([[x - way * 5, -45], [x - way * 5, 45]], 5), { motion: { is: 'slide', along: [way, 0, 0] } }) // prettier-ignore
  const push = (id: string, change: number) => (physics: World) => physics.aim(id, physics.moved(id) + change)
  for (const speed of [0.05, 1, 5, 11.9]) {
    const change = speed * 1000 * STEP
    for (const back of [0, 1, 2, 5]) {
      for (const space of [0.00001, 0.001, 0.01]) {
        for (const isWall of [false, true]) {
          let way = 1
          const before = (physics: World, k: number): void => {
            if (back && k % back === 0) way = -way
            push('slider', change * way)(physics)
          }
          const solids = [floor(), room(-250, isWall ? 2 * R + 2 * space : 200, -50, 50), slider('slider', 0, 1)]
          run(`${speed} m/s, back every ${back}, ${space} mm, wall ${isWall}`, solids, [ball(R + space, 0)], { seconds: 0.3, before }) // prettier-ignore
        }
      }
    }
    for (const n of [1, 2, 3]) {
      const far = n * R + 30
      const row = Array.from({ length: n }, (_, i) => ball((i - (n - 1) / 2) * 2 * R, 0))
      const before = (physics: World): void => ['left', 'right'].forEach((id) => push(id, change)(physics))
      run(`two sliders close on ${n} balls, ${speed} m/s`, [floor(), room(-300, 300, -50, 50), slider('left', -far, 1), slider('right', far, -1)], row, { seconds: 0.4, before }) // prettier-ignore
    }
  }
  finish(108)
})

test('a button is mashed at every step while balls lie exactly on the flipper', () => {
  const { run, finish } = cases()
  const angle = (-25 * Math.PI) / 180
  for (const [up, tipWeight] of [
    [11, 0.2],
    [6, 0.2],
    [6, 7],
    [11, 7],
  ] as const) {
    // prettier-ignore
    for (const every of [1, 2, 3, 7, 30]) {
      for (const along of [0, 18, 36, 72]) {
        for (const n of [1, 3]) {
          const lie = (i: number) => ball(Math.cos(angle) * along - Math.sin(angle) * (9 + R + i * 2 * R), Math.sin(angle) * along + Math.cos(angle) * (9 + R + i * 2 * R)) // prettier-ignore
          const before = (physics: World, k: number): void => {
            if (k % every === 0) physics.power('bat', (k / every) % 2 === 0)
          }
          const bat = flipper('bat', 0, 0, 1, { tipSpeed: { up, down: up / 3 }, tipWeight })
          run(`tip ${up} m/s, weight ${tipWeight}, every ${every}, ${n} balls at ${along}`, [floor(), room(-50, 150, -100, 500), bat], Array.from({ length: n }, (_, i) => lie(i)), { gravity: SLOPE, before }) // prettier-ignore
        }
      }
    }
  }
  finish(160)
})

const tile = (x: number, y: number) => ({ is: 'floor', z: 0, outline: [[x, y], [x + 20, y], [x + 20, y + 20], [x, y + 20]] }) as const // prettier-ignore
const tiles = solid(
  'tiles',
  Array.from({ length: 480 }, (_, i) => tile(-120 + (i % 20) * 20, -140 + Math.floor(i / 20) * 20)),
)

/** Lets a ball roll over one floor and over tiles. A player must not see or feel a difference. */
function compareTiles(degrees: number): void {
  const angle = (degrees * Math.PI) / 180
  for (const speed of [0.2, 1, 3, 10]) {
    for (const y of [0, 3]) {
      const name = `${speed} m/s, ${degrees} degrees, ${y} mm beside the joint`
      const roll = (it: Solid) => {
        const physics = open([it], DOWN)
        physics.add(ball(-100, y, speed * Math.cos(angle), speed * Math.sin(angle)))
        for (let k = 0; k < Math.min(0.8, 0.22 / speed) / STEP; k++) {
          physics.step()
          assert.ok(Math.abs(ballOf(physics).z - R) < 0.1, `${name}: it hops to ${ballOf(physics).z}`)
        }
        return structuredClone(ballOf(physics))
      }
      const [one, many] = [roll(floor()), roll(tiles)]
      assert.ok(Math.hypot(one.x - many.x, one.y - many.y) < 1, `${name}: other place`)
      assert.ok(Math.hypot(one.vx - many.vx, one.vy - many.vy) < speed * 0.02, `${name}: other speed`)
    }
  }
}

test('a ball rolls over the joints of tiles as over one floor', () => {
  for (const degrees of [0, 5, 15, 45]) compareTiles(degrees)
})

test('the watcher sees a ball that goes through a thin wall', () => {
  const thin = solid('thin', wall([[0, -100], [0, 100]], 0.5)) // prettier-ignore
  const physics = open([thin], STILL)
  physics.remove('thin')
  // The watcher still believes that the wall is there. It asks no question about its place, because it stands still.
  physics.add(ball(-100, 0, 14))
  assert.match(watchFor(new Watch(physics, [thin]), 0.1) ?? '', /thin/)
})
