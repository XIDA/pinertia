// Gives the inputs of the files in expected/ to the engine and returns what comes out. See expected.test.ts.
import {
  type BallSize,
  createWorld,
  type OwnValues,
  PinertiaError,
  type Solid,
  type World,
  type XY,
  type XYZ,
} from '../src/index.ts'
import { isInside, RADIANS } from '../src/base/math.ts'
import { LEAST_FAST, largestShare, lossOf, shareAt } from '../src/base/rubber.ts'
import type { Bounce } from '../src/base/api.ts'
import { yieldNow } from '../src/solver/hit-part.ts'
import { restSpeedOf } from '../src/solver/impact.ts'
import { Meetings } from '../src/solver/meetings.ts'
import { findNextEvent, next } from '../src/solver/next-event.ts'
import { Ball, Mover, SolverWorld } from '../src/solver/world.ts'
import { sizeInSolver } from '../src/world/balls.ts'
import { EDGE } from '../src/world/crossings.ts'

export const constants = (): unknown => ({ RADIANS: +RADIANS, LEAST_FAST: +LEAST_FAST, EDGE: +EDGE })

export interface RubberCase {
  readonly bounce: Bounce
  readonly speeds: readonly number[]
}
/** The two numbers of a contact, and then the share for each speed. */
export function rubber({ bounce, speeds }: RubberCase): unknown {
  const [most, loss] = [largestShare(bounce), lossOf(bounce)]
  return [most, loss, ...speeds.map((speed) => shareAt(most, loss, speed))]
}

export interface OutlineCase {
  readonly outline: readonly XY[]
  readonly points: readonly XY[]
}
/** 1 for each point inside, and 0 for each other one. */
export const inside = ({ outline, points }: OutlineCase): unknown =>
  points.map(([x, y]) => (isInside(outline, x, y) ? 1 : 0)).join('')

export function size([radius, mass]: readonly [radius: number, mass: number]): unknown {
  const { radius: meters, mass: kg, inverseMass, inverseInertia } = sizeInSolver(radius, mass)
  return [meters, kg, inverseMass, inverseInertia]
}

export const restSpeed = ([noBounceSpeed, pressed]: readonly [noBounceSpeed: number, pressed: number]): unknown =>
  restSpeedOf(Object.assign(new SolverWorld(), { noBounceSpeed }), pressed)

export interface YieldCase {
  readonly mover: Pick<Mover, 'position' | 'low' | 'high' | 'speed' | 'inverseInertia' | 'holdImpulse'>
  readonly push: number
  readonly leverNormal: number
}
/** The answer, and what the motor can still hold afterwards. */
export function yields({ mover, push, leverNormal }: YieldCase): unknown {
  const own = Object.assign(new Mover(), mover)
  return [yieldNow(own, push, leverNormal), own.holdImpulse]
}

type Way = readonly [vx: number, vy: number, vz: number]
export interface MeetingCase {
  readonly step: number
  /** In meters and meters per second. Some are held by the game. */
  readonly balls: readonly { readonly at: XYZ; readonly way: Way; readonly radius: number; readonly held?: true }[]
  /** After each answer: new speeds for some balls, and balls that are taken away, held by the game, or free now. */
  readonly then: readonly { readonly turn: readonly (readonly [ball: number, way: Way])[]; readonly now?: readonly [ball: number, what: 'gone' | 'held' | 'free'] }[] // prettier-ignore
}
/** For each answer, the two balls and the time. It ends when no two balls meet any more in this step. */
export function meetings({ step, balls, then }: MeetingCase): unknown {
  const world = Object.assign(new SolverWorld(), {
    stepLength: step,
    nextMotorTick: step,
    there: balls.map((_, i) => i),
    balls: balls.map(({ at: [x, y, z], way: [vx, vy, vz], radius, held = false }) =>
      Object.assign(new Ball(), {
        x,
        y,
        z,
        vx,
        vy,
        vz,
        radius,
        active: !held,
        parked: held,
        held,
        mass: 0.08,
        inverseMass: 12.5,
      }),
    ),
    meetings: new Meetings(balls.length),
  })
  const found: unknown[] = []
  for (const { turn, now } of then) {
    findNextEvent(world)
    if (next.kind !== 'balls') return [...found, 'none']
    found.push([next.first, next.second, next.time])
    const lasts = next.time - world.now
    for (const ball of world.balls.filter(({ held }) => !held)) {
      ball.x += ball.vx * lasts
      ball.y += ball.vy * lasts
      ball.z += ball.vz * lasts
    }
    world.now = next.time
    for (const [id, [vx, vy, vz]] of turn)
      if (world.balls[id]!.active) Object.assign(world.balls[id]!, { vx, vy, vz, search: true })
    if (!now) continue
    const [id, what] = now
    Object.assign(world.balls[id]!, { active: what === 'free', parked: what === 'held', held: what === 'held', search: true })
  }
  return found
}

export interface RoomCase {
  readonly gravity: XYZ
  readonly solids: readonly Solid[]
  /** These solids let every ball through. */
  readonly open?: readonly string[]
  readonly balls: readonly (BallSize & { readonly at: XYZ; readonly velocity: XYZ; readonly spin: XYZ })[]
  /** Steps before the first call. */
  readonly before: number
  readonly fits?: readonly (readonly [at: XYZ, radius: number, from?: number, except?: readonly string[]])[]
  readonly changes?: readonly (readonly [ball: number, to: BallSize & OwnValues])[]
  /** Steps after each change. */
  readonly after: number
}
const statesOf = ({ balls }: World): unknown => balls.map(({ x, y, z, vx, vy, vz, sx, sy, sz, radius, mass }) => [x, y, z, vx, vy, vz, sx, sy, sz, radius, mass]) // prettier-ignore
/** The answer, or the code of the error. */
function answerOf(ask: () => unknown): unknown {
  try {
    return ask()
  } catch (error) {
    if (error instanceof PinertiaError) return error.code
    throw error
  }
}
function openRoom({ gravity, solids, open = [], balls, before }: RoomCase): {
  world: World
  ids: number[]
  run: (steps: number) => void
} {
  const world = createWorld({ maxBalls: Math.max(1, balls.length) })
  world.gravity = gravity
  for (const solid of solids) world.put(open.includes(solid.id) ? { ...solid, decide: () => 'pass' } : solid)
  const ids = balls.map((ball) => world.add(ball))
  const run = (steps: number): void => {
    for (let i = 0; i < steps; i++) world.step()
  }
  run(before)
  return { world, ids, run }
}
/** A small room, `fit` and `change` in it, and what the balls do afterwards. No ball here has to move because it grows. */
export function room(input: RoomCase): unknown {
  const { world, ids, run } = openRoom(input)
  const { solids, fits = [], changes = [], after } = input
  const start = statesOf(world)
  const found = fits.map(([at, radius, from, except]) => answerOf(() => world.fit(at, radius, from, except)))
  const changed = changes.map(([ball, to]) => {
    const answer = answerOf(() => world.change(ids[ball]!, to))
    const right = statesOf(world)
    run(after)
    return [answer, right]
  })
  const end = [statesOf(world), solids.filter(({ motion }) => motion?.is === 'pushed').map(({ id }) => world.where(id))]
  world.free()
  return { start, found, changed, end }
}

/** How much farther than the expected place another one may be, in mm. */
const AS_NEAR = 0.05
type Found = XYZ | null
/**
 * Balls that grow and need another place. Many places are right, so the place itself is not fixed: it must be free, and about as near as the
 * expected one. If there is none, the answer is null for `fit`, and here also for a `change` that says no.
 */
export function growth(input: RoomCase, right?: readonly Found[]): unknown {
  const { world, ids } = openRoom(input)
  const { balls, fits = [], changes = [] } = input
  const asked = fits.map(([at, radius, from, except]) => ({ at, radius, except, found: world.fit(at, radius, from, except) }))
  for (const [ball, to] of changes) {
    const { x, y, z } = world.balls[ball]!
    const isDone = world.change(ids[ball]!, to)
    const now = world.balls[ball]!
    asked.push({
      at: [x, y, z],
      radius: to.radius ?? balls[ball]!.radius!,
      except: undefined,
      found: isDone ? [now.x, now.y, now.z] : null,
    })
  }
  const wayTo = (at: XYZ, to: XYZ): number => Math.hypot(to[0] - at[0], to[1] - at[1], to[2] - at[2])
  const answers = asked.map(({ at, radius, except, found }, i) => {
    const old = right?.[i]
    const isFree = found && (except || fits[i] || world.room(found, radius, ids[changes[i - fits.length]![0]]) >= -0.01)
    return old && found && isFree && wayTo(at, found) <= wayTo(at, old) + AS_NEAR ? old : found
  })
  world.free()
  return answers
}
