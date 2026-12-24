// "A wall of 0.1 mm stops a ball": a very fast ball and a very thin wall. Without a picture.
import { createWorld, STEPS_PER_SECOND, type World } from 'pinertia'

export const RADIUS = 13.5
/** The thickness of the wall in mm. */
export const THICK = 0.1
/** It would be thinner than a pixel, so it is drawn so many times thicker. */
export const THICKER = 16
/** The slowest and the fastest ball in m/s. */
export const SPEEDS = { least: 5, most: 300 } as const

export interface Flight {
  /** Where the middle of the ball was at which second. In between, it flies straight. */
  readonly way: readonly { readonly time: number; readonly x: number }[]
  /** Its middle at the end of each step. */
  readonly ends: readonly number[]
  /** Where it would be at the end of each step if nobody looked in between, up to the first place in the wall or behind it. */
  readonly blind: readonly number[]
  /** A look only at the end of each step would see the ball in the wall. */
  readonly isSeen: boolean
  /** The hit: in which step, counted from 1, how many seconds after its start, and how fast. */
  readonly hit: { readonly step: number; readonly at: number; readonly speed: number }
}

function thinWorld(wall: number): World {
  const world = createWorld() // level, and nothing slows the ball down
  world.put({ id: 'floor', shapes: [{ is: 'floor', outline: [[-5000, -5000], [5000, -5000], [5000, 5000], [-5000, 5000]], z: 0 }], bounce: 0, grip: 0 })
  world.put({ id: 'wall', shapes: [{ is: 'wall', path: [[wall, -400], [wall, 400]], thick: THICK, top: 60 }], bounce: 0.8, grip: 0 })
  return world
}

/** A ball flies from `start` to the wall at `wall` and comes back to `start`. */
export function fly(speed: number, start: number, wall: number): Flight {
  const world = thinWorld(wall)
  world.add({ at: [start, 0, RADIUS], velocity: [speed, 0, 0] })
  const way = [{ time: 0, x: start }]
  const ends = [start]
  let hit: Flight['hit'] | undefined
  for (let step = 1; step < 20 * STEPS_PER_SECOND; step++) {
    world.step()
    const own = world.hits.find(({ solid }) => solid === 'wall')
    if (own) {
      hit ??= { step, at: own.after, speed: own.speed }
      way.push({ time: (step - 1) / STEPS_PER_SECOND + own.after, x: own.place[0] - RADIUS })
    }
    const { x, vx } = world.balls[0]!
    ends.push(x)
    const time = step / STEPS_PER_SECOND
    if (hit && x < start) {
      way.push({ time: time + (x - start) / (-vx * 1000), x: start })
      break
    }
    way.push({ time, x })
  }
  const blind = [start]
  while (blind.at(-1)! < wall - RADIUS - THICK / 2) blind.push(start + (speed * 1000 * blind.length) / STEPS_PER_SECOND)
  return { way, ends, blind, isSeen: blind.at(-1)! < wall + RADIUS + THICK / 2, hit: hit! }
}

/** The circles that a flight leaves in the picture: the ball at the end of each step before the hit, at the hit, and in or behind the wall if nobody looked. */
export const circlesOf = ({ ends, blind, hit }: Flight, wall: number) =>
  ({ ends: ends.slice(1, hit.step), hit: [wall - RADIUS], blind: blind.slice(-1) }) as const

/** What there is to say about a flight. */
export function wordsOf(speed: number, { hit, isSeen, blind }: Flight, wall: number): string {
  const inMm = (mm: number): string => `${Math.round(mm).toLocaleString('en-US')} mm`
  const look = isSeen ? 'it would be found this time, already in the wall' : `it would be ${inMm(blind.at(-1)! - wall)} behind the wall`
  return `In one step, the ball flies ${inMm((speed * 1000) / STEPS_PER_SECOND)}. It hits the wall in step ${hit.step}, ${(hit.at * 1000).toFixed(2)} ms after the start of the step. With a look only at the end of each step, ${look}.`
}

/** Where the wall and the start are, in a picture that is so many mm wide. */
export const wallAt = (width: number): number => width * 0.62
export const START = 40
/** Below this width in mm, there is not much room beside the wall. */
export const NARROW = 600

/** The speed with which the station starts: with a look only at the end of each step, the ball would be behind the wall. In a narrow lane, a slower one still shows a step before the hit. */
export function firstSpeed(width: number): number {
  let speed = width < NARROW ? 25 : 60
  while (fly(speed, START, wallAt(width)).isSeen) speed++
  return speed
}

/** Shoots at the wall again and again, each time from another place, in another direction, and with another speed. */
export class ManyShots {
  shots = 0
  hits = 0
  through = 0
  private readonly world = thinWorld(0)
  private readonly chance: () => number

  constructor(chance: () => number = Math.random) {
    this.chance = chance
  }

  shoot(): void {
    const { world, chance } = this
    const speed = SPEEDS.least + (SPEEDS.most - SPEEDS.least) * chance()
    const angle = (chance() - 0.5) * 1.6
    const far = 50 + chance() * 200
    const [vx, vy] = [speed * Math.cos(angle), speed * Math.sin(angle)]
    // It aims at a point of the wall that is not near its ends.
    const ball = world.add({ at: [-far, (chance() - 0.5) * 200 - (far * vy) / vx, RADIUS], velocity: [vx, vy, 0] })
    let wasHit = false
    const steps = Math.ceil((far / (vx * 1000)) * STEPS_PER_SECOND) + 2
    let isThrough = false
    for (let step = 0; step < steps; step++) {
      world.step()
      wasHit ||= world.hits.some(({ solid }) => solid === 'wall')
      isThrough ||= world.balls[0]!.x > 0
    }
    world.remove(ball)
    this.shots++
    if (wasHit) this.hits++
    if (isThrough) this.through++
  }
}
