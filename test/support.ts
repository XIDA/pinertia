// Small helpers for the tests of the physics. A test says what happens in millimeters, meters per second, and degrees.
import {
  type BallState,
  type Crossing,
  type Hit,
  type Motion,
  type World,
  type Ball,
  type Sensor,
  type Shape,
  type Solid,
  type XY,
  type XYZ,
  createWorld,
} from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dot } from '../src/base/vectors.ts'
import { seeded } from './random.ts'
import { STEP } from '../src/base/limits.ts'

export { STEP }
export const STILL: XYZ = [0, 0, 0]
/** Radius of a steel ball. */
export const R = 13.5
/** Gravity of a table with a slope of 6.5 degrees. */
export const SLOPE: XYZ = [0, -1.11, -9.74]

export const state = (at: XYZ, velocity: XYZ = STILL, spin: XYZ = STILL): Required<BallState> => ({ at, velocity, spin })

/** A world with these solids. */
export function open(solids: readonly (Solid | Sensor)[] = [], gravity: XYZ = STILL, maxBalls = 1): World {
  const physics = createWorld({ maxBalls })
  physics.gravity = gravity
  for (const solid of solids) physics.put(solid)
  return physics
}

/** Was there room for it? */
export function isPut(physics: World, it: Solid | Sensor): boolean {
  try {
    physics.put(it)
    return true
  } catch (error) {
    if ((error as { code?: string }).code !== 'place-taken') throw error
    return false
  }
}

export function solid(id: string, shapes: Shape | readonly Shape[], more: Partial<Solid> = {}): Solid {
  return { id, bounce: 0.5, grip: 0.2, shapes: 'is' in shapes ? [shapes] : shapes, ...more }
}
export function sensor(id: string, shapes: Shape | readonly Shape[], more: Partial<Sensor> = {}): Sensor {
  return { id, sensor: true, shapes: 'is' in shapes ? [shapes] : shapes, ...more }
}
export const wall = (path: readonly XY[], r = 5, from = 0, to = 40): Shape => ({
  is: 'wall',
  path,
  thick: 2 * r,
  bottom: from,
  top: to,
})
export const post = (x: number, y: number, r = 5): Shape => wall([[x, y]], r)
export const floor = (x0 = -500, y0 = -500, x1 = 500, y1 = 1000): Solid =>
  solid('floor', {
    is: 'floor',
    z: 0,
    outline: [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
  })

/** A flipper with its pivot at (x, y). `side` 1 points right and -1 points left. */
export function flipper(
  id: string,
  x: number,
  y: number,
  side: 1 | -1,
  more: Partial<Extract<Motion, { is: 'hinge' }>> = {},
): Solid {
  const bat: Shape = {
    ...wall(
      [
        [x, y],
        [x + side * 72, y],
      ],
      9,
      5,
      30,
    ),
  }
  const motion: Motion = {
    is: 'hinge',
    at: [x, y, 0],
    axis: [0, 0, side],
    stops: [-25, 25],
    tipSpeed: { up: 9, down: 3 },
    tipWeight: 0.3,
  }
  return solid(id, bat, { motion: { ...motion, ...more } })
}

/** Energy of all balls and hinges, in J, from the numbers of the solver, because the hinges turn too. Without gravity. */
export function energyOfAll(world: World): number {
  const { balls, movers } = (world as RunningWorld)['solver']
  let sum = 0
  for (const { active, vx, vy, vz, wx, wy, wz, inverseMass, inverseInertia } of balls)
    if (active) sum += (vx ** 2 + vy ** 2 + vz ** 2) / inverseMass / 2 + (wx ** 2 + wy ** 2 + wz ** 2) / inverseInertia / 2
  for (const { speed, inverseInertia } of movers) if (inverseInertia > 0) sum += speed ** 2 / inverseInertia / 2
  return sum
}

/** Random numbers that are the same in each run. */
export function dice(seed: number) {
  const random = seeded(seed)
  const between = (low: number, high: number): number => low + random.next() * (high - low)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random.next() * list.length)]!
  const direction = (): XYZ => {
    for (;;) {
      const v: XYZ = [between(-1, 1), between(-1, 1), between(-1, 1)]
      const length = Math.hypot(...v)
      if (length > 0.1 && length < 1) return [v[0] / length, v[1] / length, v[2] / length]
    }
  }
  return { next: random.next, between, pick, direction }
}

/** Runs some steps and collects what a look at the world gives after each of them. `after` counts from the first step. */
function collect<T extends { readonly after: number }>(
  physics: World,
  steps: number,
  look: () => readonly T[],
  before?: (step: number) => void,
): T[] {
  const seen: T[] = []
  for (let i = 0; i < steps; i++) {
    before?.(i)
    physics.step()
    seen.push(...look().map((one) => ({ ...one, after: one.after + i * STEP })))
  }
  return seen
}

/** All hits of some steps. */
export const run = (physics: World, steps: number, before?: (step: number) => void): Hit[] =>
  collect(physics, steps, () => physics.hits, before)

/** All crossings of some steps. */
export const crossed = (physics: World, steps: number, before?: (step: number) => void): Crossing[] =>
  collect(physics, steps, () => physics.crossings, before)

/** Hits and crossings of the last step together, by time. */
export const happened = ({
  hits,
  crossings,
}: World): readonly (Omit<Crossing, 'what'> & { readonly what: 'hit' | Crossing['what'] })[] =>
  [...hits.map((hit) => ({ what: 'hit' as const, ...hit })), ...crossings].sort((a, b) => a.after - b.after)

/** Runs until the ball hits something, at most `most` steps. */
export function runToHit(physics: World, most = 60, before?: () => void): Hit | undefined {
  for (let i = 0; i < most; i++) {
    before?.()
    physics.step()
    if (physics.hits[0]) return physics.hits[0]
  }
  return undefined
}

export const ballOf = (physics: World): Ball => physics.balls[0]!
export const near = (a: number, b: number, most: number): boolean => Math.abs(a - b) <= most

/** Energy of all balls together, for 1 kg of ball. */
/**
 * The energy of a ball that moves, for 1 kg. One that touched something shows its speed without the push that gravity still owes it, see
 * finishForces(). That push changes the energy by push times speed. Its square does not count: what a ball lies on takes it away.
 */
export function energyOfWay(physics: World, { id, vx, vy, vz }: Ball, gravity: XYZ): number {
  const running = physics as RunningWorld
  const { owed } = running['solver'].balls[running['ballList'].placeOf(id)]!
  if (!(owed >= 0 && owed <= STEP / 2)) throw new Error(`Gravity owes a ball ${owed} s.`)
  const velocity: XYZ = [vx, vy, vz]
  return dot(velocity, velocity) / 2 + owed * dot(velocity, gravity)
}

export function energyOf(physics: World, gravity: XYZ = SLOPE): number {
  const spinOf = ({ sx, sy, sz }: Ball): number => (Math.hypot(sx, sy, sz) * Math.PI) / 180
  const own = (ball: Ball): number => energyOfWay(physics, ball, gravity) + 0.2 * ((spinOf(ball) * R) / 1000) ** 2
  return physics.balls.reduce(
    (sum, ball) => sum + own(ball) - (gravity[0] * ball.x + gravity[1] * ball.y + gravity[2] * ball.z) / 1000,
    0,
  )
}
