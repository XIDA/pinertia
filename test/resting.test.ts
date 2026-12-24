// A ball waits for a long time where solids touch it at more than one point: holes, corners, posts, slots, and a raised flipper.
// It may not sink in, get through, or creep away. LONG=1 waits for 30 s in 40 places of each kind.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, Solid, XY, XYZ } from '../src/index.ts'
import { ballOf, dice, flipper, floor, open, R, SLOPE, solid, state, wall } from './support.ts'
import { MOST_STRAINED, Watch, watchFor } from '../src/testing/watch.ts'

const [PLACES, SECONDS] = process.env['LONG'] ? [40, 30] : [6, 4]
const TOP = 60

type Dice = ReturnType<typeof dice>
interface Place {
  readonly solids: readonly Solid[]
  readonly at: readonly XYZ[]
  /** A flipper that stays up. */ readonly holds?: string
  /** Degrees per step of the solid "it". */ readonly turns?: number
}

const ring = (inner: number, r: number, from: number, to: number, start = 0, sweep = 360): Shape => ({
  is: 'arc',
  at: [0, 0],
  radius: inner + r,
  start,
  sweep,
  thick: 2 * r,
  bottom: from,
  top: to,
})
const ray = (angle: number, far: number): XY => [Math.sin(angle) * far, Math.cos(angle) * far]
const rad = (degrees: number): number => (degrees * Math.PI) / 180
const turning = { motion: { is: 'turn', at: [0, 0, 0] } } as const

const KINDS: Record<string, (d: Dice) => Place> = {
  'on the rim of a hole': (d) => {
    const [inner, turns] = [d.between(5, 13.2), d.pick([0, 0, 0.1, 2])]
    const rim = ring(inner, d.pick([1, 3, 8]), 0, TOP)
    return {
      solids: [solid('it', rim, turns ? turning : {}), floor()],
      at: [[0, 0, TOP + Math.sqrt(R * R - inner * inner) + 0.02]],
      turns,
    }
  },
  'in a round corner': (d) => {
    const inner = R + d.pick([0.001, 0.1, 5, 20])
    const sweep = d.pick([360, 180, 270])
    return { solids: [solid('it', ring(inner, 3, 0, 40, -90 - sweep / 2, sweep)), floor()], at: [[0, 0, R + 0.01]] }
  },
  'in a corner of two walls': (d) => {
    const [half, r] = [rad(d.between(5, 80)), d.pick([0.5, 2, 6])]
    const lean = d.between(-0.6, 0.6) * half
    const sides = [half, -half].map((side, i) => solid(`side${i}`, wall([[0, 0], ray(lean + side, 260)], r)))
    const far = (R + r) / Math.sin(half) + d.pick([0.01, 3, 20])
    return { solids: [...sides, floor()], at: [[...ray(lean, far), R + 0.01]] }
  },
  'between two posts': (d) => {
    const [r, gap] = [d.pick([1, 3, 6]), d.between(6, 26.5)]
    const x = gap / 2 + r
    const lift = Math.sqrt((R + r) ** 2 - x * x)
    const posts = [-x, x].map((at, i) => solid(`post${i}`, wall([[at, 0]], r)))
    return { solids: [...posts, floor()], at: [[0, lift + 0.5, R + 0.01]] }
  },
  'on top of three posts': (d) => {
    const far = d.between(4, 12)
    const posts = [0, 120, 240].map((angle) => wall([ray(rad(angle), far + 2)], 2, 0, TOP))
    return { solids: [solid('it', posts), floor()], at: [[0, 0, TOP + Math.sqrt(R * R - far * far) + 0.1]] }
  },
  'on a slot in the floor': (d) => {
    const half = d.between(3, 13)
    const plate = (side: number): Shape => ({ is: 'floor', z: TOP, outline: [[side * half, -80], [side * 90, -80], [side * 90, 80], [side * half, 80]] }) // prettier-ignore
    const stop = solid('stop', wall([[-60, -50], [60, -50]], 2, 0, 100)) // prettier-ignore
    return {
      solids: [solid('it', [plate(1), plate(-1)]), stop, floor()],
      at: [[0, 0, TOP + Math.sqrt(R * R - half * half) + 0.5]],
    }
  },
  'in a road with side walls': (d) => {
    const road: Shape = { is: 'road', path: [[0, -100, 20], [0, 0, 20 + d.between(0, 15)], [d.between(-20, 20), 100, 60]], width: d.pick([27.2, 35, 50]), side: 20 } // prettier-ignore
    const stop = solid('stop', wall([[-60, -90], [60, -90]], 2, 0, 100)) // prettier-ignore
    return { solids: [solid('it', road), stop, floor()], at: [[0, -60, 20 + R + 12]] }
  },
  'on a raised flipper': (d) => {
    const lane = solid('lane', wall([[-100, 77], [-5, 7]], 5)) // prettier-ignore
    const up = {
      tipSpeed: { up: d.between(3, 11), down: 3 },
      tipWeight: d.between(0.1, 0.6),
      stops: [-25, d.between(15, 40)] as const,
    }
    return { solids: [floor(), lane, flipper('bat', 0, 0, 1, up)], at: [[d.between(10, 40), 65, R]], holds: 'bat' }
  },
  'on top of each other in a lane': (d) => {
    const half = R + d.pick([0.01, 0.3, 4, 9])
    const sides = [-1, 1].map((side) =>
      solid(
        `side${side}`,
        wall(
          [
            [side * (half + 2), -5],
            [side * (half + 2), 160],
          ],
          2,
        ),
      ),
    )
    const end = solid('end', wall([[-40, -2], [40, -2]], 2)) // prettier-ignore
    const at = [0, 1, 2].map((i): XYZ => [(half - R - 0.005) * (i % 2 ? 1 : -1), R + 3 + i * (2 * R + 0.5), R])
    return { solids: [...sides, end, floor()], at }
  },
}

const gaveUp: string[] = []

for (const [kind, make] of Object.entries(KINDS)) {
  test(`a ball rests ${kind}`, () => {
    const faults: string[] = []
    for (let i = 0; i < PLACES; i++) {
      const d = dice(1000 + i)
      const { solids, at, holds, turns = 0 } = make(d)
      const material = { grip: d.pick([0, 0.2, 0.8]), bounce: d.pick([0, 0.5, 0.8]) }
      const all = solids.map((one) => ({ ...one, ...material }))
      const physics = open(all, SLOPE, at.length)
      if (holds) {
        physics.power(holds, true)
        for (let k = 0; k < 60; k++) physics.step()
      }
      for (const place of at) physics.add(state(place))
      const watch = new Watch(physics, all)
      const aim = turns ? () => physics.aim('it', physics.moved('it') + turns) : undefined
      const first = watchFor(watch, SECONDS * 0.75, aim)
      const places = physics.balls.map((ball) => ({ ...ball }))
      const fault = first ?? watchFor(watch, SECONDS * 0.25, aim)
      if (fault) faults.push(`place ${i}: ${fault}`)
      if (watch.strained > MOST_STRAINED) gaveUp.push(`${kind}, place ${i}: ${watch.strained} times`)
      const now = ballOf(physics)
      const moved = Math.hypot(now.x - places[0]!.x, now.y - places[0]!.y, now.z - places[0]!.z)
      // A ball that rolls to and fro is slower at some moments, so it may move twice as far as its speeds say.
      const says = Math.max(...[places[0]!, now].map(({ vx, vy, vz }) => Math.hypot(vx, vy, vz))) * 1000 * SECONDS * 0.25
      if (!turns && moved > 2 * says + 0.05)
        faults.push(`place ${i}: it creeps ${moved.toFixed(3)} mm, its speed says ${says.toFixed(3)}`)
      physics.free()
    }
    assert.deepEqual(faults.slice(0, 6), [], `${faults.length} of ${PLACES} places`)
  })
}

test('the solver never has too many contacts while a ball rests', () => {
  assert.deepEqual(gaveUp, [])
})
