// Two scenes that try to get a ball through something thin, and a count that does not trust the engine. shots.ts prints them.
// The count has its own geometry. It looks at the ball after each step, as a game sees it, and along its whole way inside of each step.
// The engine tells this way, so three things are checked before it counts: it begins and ends where a game sees the ball and the flipper, each
// piece fits its speed and time, and the ball turns only where it touches something.
import { createWorld, type World, type XY } from '../src/index.ts'
import { insideStep, type MomentInStep } from '../src/testing.ts'
import { seeded } from '../test/random.ts'

export const STEP = 1 / 240
/** Radius of the ball, in mm. A steel ball of a pinball table. */
export const R = 13.5
export const ROOM = { seed: 7, size: 400, thick: 4, slow: 1, fast: 30, scatter: 10, bounce: 0.7, grip: 0.2 } as const
export const BAT = { length: 70, r: 8, turn: 50, tipSpeed: 8, tipWeight: 0.2, bounce: 0.5, grip: 0.4, pull: 1.11, first: 0.29, apart: 0.00005 } as const // prettier-ignore

/** The way is looked at at least this often where the ball is near, in mm. All numbers from here to `GIVE` are chosen. */
const STRIDE = 0.5
/** Nearer than this is a touch, in mm. A ball that lies on a flipper hops up to 0.1 when the flipper reaches its stop. */
const TOUCH = 0.1
/** So much may two numbers differ that say the same, in mm, or in mm per second. */
const SAME = 1e-6
const GIVE = 0.01

const RAD = Math.PI / 180
const mix = (a: number, b: number, share: number): number => a + (b - a) * share

/** The middle line of a bar with round ends. */
export type Bar = readonly [from: XY, to: XY]
function distanceTo([[ax, ay], [bx, by]]: Bar, x: number, y: number): number {
  const dx = bx - ax
  const dy = by - ay
  const share = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
  return Math.sqrt((x - ax - share * dx) ** 2 + (y - ay - share * dy) ** 2)
}

/** Where a game sees the ball, and the angle of the bars. */
export type Seen = readonly [x: number, y: number, turn: number]

/** What the count found. */
export class Count {
  /** Steps after which the ball was on the other side. */
  after = 0
  /** Steps in which the middle of the ball came to the middle line of a bar, at any moment of its way. */
  along = 0
  /** Steps whose way cannot be true. */
  untrue = 0
  /** The deepest that the ball was in a bar at any moment, in mm. */
  deepest = 0
  /** Has it touched a bar since the last `begin`? */
  touched = false
  private readonly bars: readonly Bar[]
  /** From a middle line to the middle of a ball that touches the bar. */
  private readonly touching: number
  /** The most that gravity changes the speed in a step, in mm per second. */
  private readonly pull: number
  /** Speed of the ball, in mm per second. */
  private speed: XY = [0, 0]

  /** Bars that reach `r` to each side. They stand still, or all turn around [0, 0]. */
  constructor(bars: readonly Bar[], r: number, gravity = 0) {
    this.bars = bars
    this.touching = r + R
    this.pull = gravity * 1000 * STEP
  }

  /** The ball was put somewhere else, with this speed in m/s. */
  begin(vx: number, vy: number): void {
    this.touched = false
    this.speed = [vx * 1000, vy * 1000]
  }

  /** One step: what a game sees before and after it, and the way that the engine tells. */
  step(from: Seen, to: Seen, trail: readonly MomentInStep[], isBehind: boolean): void {
    if (isBehind) this.after++
    const places = trail.map(({ balls, q }): Seen => {
      const [x, y] = [...balls.values()][0]!
      return [x, y, [...q.values()][0] ?? 0]
    })
    const isSame = (one: Seen, other: Seen): boolean => one.every((n, i) => Math.abs(n - other[i]!) < SAME)
    let isTrue = isSame(places[0]!, from) && isSame(places.at(-1)!, to)
    let isThrough = false
    for (const [i, moment] of trail.entries()) {
      const before = trail[i - 1]
      if (!before) continue
      const time = moment.after - before.after
      const [p, q] = [places[i - 1]!, places[i]!]
      const [vx, vy] = [...moment.velocities.values()][0]!
      if (Math.hypot(q[0] - p[0] - vx * time, q[1] - p[1] - vy * time) > SAME + this.pull * STEP) isTrue = false
      // Without time, nothing moves, and the speed says nothing.
      if (time > 1e-12) {
        const change = Math.hypot(vx - this.speed[0], vy - this.speed[1])
        if (change > this.pull + GIVE && this.gap(...p) > TOUCH) isTrue = false
        this.speed = [vx, vy]
      }
      // The ball and the bars together move at most this far, so no place is missed by more than the free space or STRIDE.
      const far = Math.max(Math.hypot(p[0], p[1]), Math.hypot(q[0], q[1]))
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]) + Math.abs(q[2] - p[2]) * RAD * far
      for (let done = 0; ;) {
        const share = length > 0 ? done / length : 1
        const gap = this.gap(mix(p[0], q[0], share), mix(p[1], q[1], share), mix(p[2], q[2], share))
        this.deepest = Math.max(this.deepest, -gap)
        if (gap < TOUCH) this.touched = true
        if (gap < STRIDE - this.touching) isThrough = true
        if (done >= length) break
        done = Math.min(length, done + Math.max(STRIDE, gap))
      }
    }
    if (isThrough) this.along++
    if (!isTrue) this.untrue++
  }

  /** Free space between the ball and the nearest bar. Below 0, it is inside. */
  private gap(x: number, y: number, turn: number): number {
    const [cos, sin] = turn ? [Math.cos(turn * RAD), Math.sin(turn * RAD)] : [1, 0]
    let nearest = Infinity
    for (const bar of this.bars) nearest = Math.min(nearest, distanceTo(bar, x * cos + y * sin, y * cos - x * sin))
    return nearest - this.touching
  }
}

export type Found = Pick<Count, 'after' | 'along' | 'untrue' | 'deepest'>
const found = ({ after, along, untrue, deepest }: Count): Found => ({ after, along, untrue, deepest })
/** The engine plays a step, and the count looks. */
function play(world: World, count: Count, isBehind: (...ball: Seen) => boolean, turning?: string): void {
  const look = (): Seen => [world.balls[0]!.x, world.balls[0]!.y, turning ? world.moved(turning) : 0]
  const from = look()
  const trail = insideStep(world)
  const to = look()
  count.step(from, to, trail, isBehind(...to))
}

/**
 * Shots in a closed room whose walls are pieces end to end. A wall across it makes a corner of 30 degrees. 40 of 100 shots go anywhere,
 * 30 at a corner, and 30 at a seam between two pieces. `isOpen` takes the wall across away for the engine only, so that a test can see that the count finds it.
 */
export function shots(many: number, isOpen = false): Found & { readonly hits: number; readonly missed: number } {
  const { size, thick } = ROOM
  const world = createWorld({ maxBalls: 1 })
  world.gravity = [0, 0, 0]
  const bars: Bar[] = []
  const seams: XY[] = []
  const line = (a: XY, b: XY, pieces: number, isThere = true): void => {
    const at = (i: number): XY => [mix(a[0], b[0], i / pieces), mix(a[1], b[1], i / pieces)]
    for (let i = 0; i < pieces; i++) {
      const bar: Bar = [at(i), at(i + 1)]
      if (i) seams.push(bar[0])
      if (isThere) {
        const shape = { is: 'wall', path: bar, thick: thick, bottom: 0, top: 40 } as const
        world.put({ id: `wall ${bars.length}`, shapes: [shape], bounce: ROOM.bounce, grip: ROOM.grip })
      }
      bars.push(bar)
    }
  }
  const corners: readonly XY[] = [[0, 0], [size, 0], [size, size], [0, size]] // prettier-ignore
  corners.forEach((corner, i) => line(corner, corners[(i + 1) % 4]!, 4))
  const [low, left]: readonly XY[] = [[260, 0], [0, 150]] // prettier-ignore
  line(left!, low!, 3, !isOpen)
  // The two halves of the room, counterclockwise. In each one, a ball is behind a wall when its middle is right of one of the sides.
  const halves: readonly (readonly XY[])[] = [
    [[0, 0], low!, left!],
    [low!, [size, 0], [size, size], [0, size], left!],
  ]
  const spaceIn = (half: readonly XY[], x: number, y: number): number =>
    Math.min(
      ...half.map(([ax, ay], i) => {
        const [bx, by] = half[(i + 1) % half.length]!
        return ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / Math.hypot(bx - ax, by - ay)
      }),
    )

  const { next } = seeded(ROOM.seed)
  const count = new Count(bars, thick / 2)
  const id = world.add({ at: [200, 200, R] })
  let hits = 0
  let missed = 0
  for (let n = 0; n < many; n++) {
    const half = halves[next() < 0.3 ? 0 : 1]!
    const speed = mix(ROOM.slow, ROOM.fast, next())
    let [x, y] = [0, 0]
    do [x, y] = [next() * size, next() * size]
    while (spaceIn(half, x, y) < R + thick / 2 + 1)
    const kind = next()
    const spots = kind < 0.4 ? undefined : kind < 0.7 ? half : seams
    const spot = spots?.[Math.floor(next() * spots.length)]
    const off = (): number => (2 * next() - 1) * ROOM.scatter
    const angle = spot ? Math.atan2(spot[1] + off() - y, spot[0] + off() - x) : next() * 2 * Math.PI
    const [vx, vy] = [speed * Math.cos(angle), speed * Math.sin(angle)]
    world.place(id, { at: [x, y, R], velocity: [vx, vy, 0], spin: [0, 0, 0] })
    count.begin(vx, vy)
    const before = count.after
    // At least 36 steps, and 10 more after the first touch. No way through the room takes 200 steps.
    for (let step = 0, since = 0; step < 200 && (step < 36 || since < 10) && count.after === before; step++) {
      play(world, count, (x, y) => spaceIn(half, x, y) < 0)
      hits += world.hits.length + world.crossings.length
      if (count.touched) since++
    }
    if (!count.touched) missed++
  }
  return { ...found(count), hits, missed }
}

export const PRESSES = ['resting', 'rolling', 'falling'] as const
export type Press = (typeof PRESSES)[number]

/**
 * Presses of a flipper under one ball, each `apart` seconds later than the one before, so at every part of a step. The ball rests on it,
 * rolls along it, or falls on it. Each shot begins at the same place. `isOpen` lets the ball pass for the engine only.
 */
export function presses(
  kind: Press,
  many: number,
  apart: number = BAT.apart,
  isOpen = false,
): Found & { readonly angles: readonly number[]; readonly speeds: readonly number[] } {
  const rest = kind === 'resting' ? 0 : -BAT.turn / 2
  const bar: Bar = [[0, 0], [BAT.length, 0]] // prettier-ignore
  const world = createWorld({ maxBalls: 1 })
  world.gravity = [0, -BAT.pull, 0]
  world.put({
    id: 'flipper',
    shapes: [{ is: 'wall', path: bar, thick: 2 * BAT.r, bottom: 0, top: 40 }],
    motion: { is: 'hinge', at: [0, 0, 0], stops: [rest, rest + BAT.turn], tipSpeed: { up: BAT.tipSpeed, down: 3 }, tipWeight: BAT.tipWeight }, // prettier-ignore
    bounce: BAT.bounce,
    grip: BAT.grip,
    ...(isOpen && { decide: () => 'pass' as const }),
  })
  const [cos, sin] = [Math.cos(rest * RAD), Math.sin(rest * RAD)]
  const along = kind === 'rolling' ? 15 : 45
  const off = BAT.r + R + (kind === 'falling' ? 0 : 0.001)
  const [x, y] = [along * cos - off * sin, along * sin + off * cos + (kind === 'falling' ? 50 : 0)]
  const id = world.add({ at: [x, y, R] })
  const count = new Count([bar], BAT.r, BAT.pull)
  const isBehind = (x: number, y: number, turn: number): boolean => {
    const [cos, sin] = [Math.cos(turn * RAD), Math.sin(turn * RAD)]
    const forward = x * cos + y * sin
    return y * cos - x * sin < 0 && forward > 0 && forward < BAT.length
  }
  const angles: number[] = []
  const speeds: number[] = []
  const seconds = 0.4
  for (let n = 0; n < many; n++) {
    const at = BAT.first + n * apart
    world.place(id, { at: [x, y, R], velocity: [0, 0, 0], spin: [0, 0, 0] })
    count.begin(0, 0)
    world.power('flipper', true, at)
    for (let step = 0; step < Math.round(seconds / STEP); step++) play(world, count, isBehind, 'flipper')
    const { vx, vy } = world.balls[0]!
    // Without what gravity did since the press, so that all shots can be compared.
    const up = vy + BAT.pull * (seconds - at)
    angles.push(Math.atan2(up, vx) / RAD)
    speeds.push(Math.hypot(vx, up))
    // The flipper goes back to rest before the next press. Nobody counts here.
    world.power('flipper', false)
    for (let step = 0; step < 30; step++) world.step()
    if (world.moved('flipper') !== rest)
      throw new Error(`The flipper is at ${world.moved('flipper')} degrees and not back at ${rest}.`)
  }
  return { ...found(count), angles, speeds }
}

/** From the smallest to the largest. */
export const spreadOf = (list: readonly number[]): number => Math.max(...list) - Math.min(...list)
/** The largest difference between one and the next one. */
export const jumpOf = (list: readonly number[]): number => Math.max(...list.slice(1).map((one, i) => Math.abs(one - list[i]!)))
