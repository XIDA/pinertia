// How high a game stands changes nothing, not even the last bit: each shape with each motion, and the same balls, at six heights.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, Shape, World } from '../src/index.ts'
import { box, WIDE } from './pushed-shapes.ts'
import { dice, open, solid, STILL, wall } from './support.ts'

/** In mm. In meters, these and all places at them are exact numbers, so the sums are exact, too. */
const [MIDDLE, TOP] = [15.625, 31.25]
const HEIGHTS = [-8000, -1000, 250, 1000, 4000, 16000]
const STEPS = 400
const GAMES = 4
const ROOM = box(-128, -128, 128, 128)

const shapes: Record<string, (bottom: number, top: number) => Shape> = {
  wall: (bottom, top) => wall([[-60, -30], [0, 40], [70, 10]], 6, bottom, top), // prettier-ignore
  arc: (bottom, top) => ({ is: 'arc', at: [0, 0], radius: 60, start: 20, sweep: 300, thick: 8, bottom, top }),
  ring: (bottom, top) => ({ is: 'arc', at: [0, 0], radius: 60, start: 0, sweep: 360, thick: 8, bottom, top }),
  floor: (bottom) => ({ is: 'floor', outline: box(-40, -25, 40, 25), z: bottom }),
  road: (bottom, top) => ({ is: 'road', path: [[-80, -20, bottom], [0, 0, bottom], [40, 60, bottom]], width: 64, side: top - bottom }), // prettier-ignore
  'road in pieces': (bottom, top) => ({ is: 'road', at: [-60, 0, bottom], angle: 0, width: 64, side: top - bottom, pieces: [{ go: 120 }] }), // prettier-ignore
  block: (bottom, top) => ({ is: 'block', corners: box(-40, -25, 40, 25), round: 5, bottom, top }),
}
const motions: Record<string, (height: number) => Motion | undefined> = {
  none: () => undefined,
  turn: (height) => ({ is: 'turn', at: [3, 5, height] }),
  slide: () => ({ is: 'slide', along: [0.6, 0.8, 0] }),
  hinge: (height) => ({ is: 'hinge', at: [-10, 5, height], tipBrake: 0.05 }),
  flipper: (height) => ({ is: 'hinge', at: [-10, 5, height], stops: [-20, 40], tipSpeed: { up: 4 } }),
  carried: (height) => ({ is: 'carried', at: [0, 0, height], letsGo: false }),
  pushed: (height) => ({ is: 'pushed', at: [0, 0, height], mass: 2, brake: 0, within: WIDE }),
}
/** Only a wall can be carried, and only a block can be pushed. */
const fit = (shape: string, motion: string): boolean =>
  motion === 'carried' ? shape === 'wall' : (motion === 'pushed') === (shape === 'block')

function lead(world: World, motion: string, step: number): void {
  if (motion === 'turn') world.aim('it', world.moved('it') + 1)
  if (motion === 'slide') world.aim('it', 20 * Math.sin(step / 30))
  if (motion === 'flipper') world.power('it', step % 80 < 30)
  if (motion === 'carried')
    world.carry('it', { at: [15 * Math.sin(step / 40), 10 * Math.sin(step / 25)], angle: 10 * Math.sin(step / 50) })
}

/** Without gravity, all balls stay at one level: else, their own places would be rounded in another way at each height. */
function play(seed: number, shape: string, motion: string, height: number): { hits: number; numbers: number[] } {
  const d = dice(seed)
  const [form, moves] = [shapes[shape]!(height, height + TOP), motions[motion]!(height)]
  const it = solid('it', form, { bounce: 0.8, grip: 0.2, ...(moves && { motion: moves }) })
  const room = solid('room', wall([...ROOM, ROOM[0]!], 5, height, height + TOP), { bounce: 1, grip: 0.2 })
  const world = open([room, it], STILL, 3)
  while (world.balls.length < 3) {
    const at = [d.between(-110, 110), d.between(-110, 110), height + MIDDLE] as const
    if (world.isFree(at, 8)) world.add({ at, velocity: [d.between(-2, 2), d.between(-2, 2), 0], radius: 8 })
  }
  const numbers: number[] = []
  let hits = 0
  for (let step = 0; step < STEPS; step++) {
    lead(world, motion, step)
    world.step()
    hits += world.hits.filter((hit) => hit.solid === 'it').length
    for (const { x, y, z, vx, vy, vz, sx, sy, sz } of world.balls) numbers.push(x, y, z - height, vx, vy, vz, sx, sy, sz)
  }
  return { hits, numbers }
}

for (const motion of Object.keys(motions))
  test(`each shape at six heights, motion: ${motion}`, () => {
    for (const shape of Object.keys(shapes)) {
      if (!fit(shape, motion)) continue
      let hits = 0
      for (let seed = 0; seed < GAMES; seed++) {
        const right = play(seed, shape, motion, 0)
        hits += right.hits
        for (const height of HEIGHTS) {
          const { numbers } = play(seed, shape, motion, height)
          const first = right.numbers.findIndex((value, i) => value !== numbers[i])
          assert.equal(first, -1, `${shape}, game ${seed}, at ${height} mm: number ${first} is ${numbers[first]} and not ${right.numbers[first]}`) // prettier-ignore
        }
      }
      if (shape !== 'floor') assert.ok(hits > 0, `no ball hit the ${shape}`)
    }
  })
