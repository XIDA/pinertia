// "A wall of 0.1 mm stops a ball": a very fast ball and a very thin wall. Without a picture.
import { createWorld, STEPS_PER_SECOND, type World, type XY } from 'pinertia'

export const RADIUS = 13.5
/** The thickness of the wall in mm. */
export const THICK = 0.1
/** It would be thinner than a pixel, so it is drawn so many times thicker. */
export const THICKER = 16
/** Many balls start and arrive at most so far to both sides of the middle of the lane, and start at least so far before the wall, in mm. Chosen, so that all of it is in the picture. */
const [HALF, NEAR] = [45, 60]
/** The slowest and the fastest ball in m/s. A hard shot on a real table has about 10 m/s, but then one would hardly see the fastest one, because all speeds have the same slow motion. */
export const SPEEDS = { least: 20, most: 300 } as const

export interface Flight {
  /** Where the middle of the ball was at which second. In between, it flies straight. */
  readonly way: readonly { readonly time: number; readonly x: number }[]
  /** Its middle at the end of each step. */
  readonly ends: readonly number[]
  /** Where it would be at the end of each step if nobody looked in between, up to the first place in the wall or behind it. */
  readonly blind: readonly number[]
  /** A look only at the end of each step would see the ball in the wall. */
  readonly isSeen: boolean
  /** The hit: in which step, counted from 1, how many seconds after the shot, and how fast. */
  readonly hit: { readonly step: number; readonly time: number; readonly speed: number }
}

// On the page: from here
function thinWorld(wall: number): World {
  const world = createWorld() // level, and nothing slows the ball down
  world.put({ id: 'floor', shapes: [{ is: 'floor', outline: [[-1000, -500], [3000, -500], [3000, 500], [-1000, 500]], z: 0 }], bounce: 0, grip: 0 })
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
      hit ??= { step, time: (step - 1) / STEPS_PER_SECOND + own.after, speed: own.speed }
      way.push({ time: hit.time, x: own.place[0] - RADIUS })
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
// On the page: to here

/** The circles that a flight leaves in the picture: the ball at the end of each step before the hit, at the hit, and in or behind the wall if nobody looked. */
export const circlesOf = ({ ends, blind, hit }: Flight, wall: number) =>
  ({ ends: ends.slice(1, hit.step), hit: [wall - RADIUS], blind: blind.slice(-1) }) as const

/** When the ball that nobody looks at would be there, in seconds after the shot. */
export const blindTime = ({ blind }: Flight): number => (blind.length - 1) / STEPS_PER_SECOND

const inMm = (mm: number): string => `${Math.round(mm).toLocaleString('en-US')} mm`
/** What nobody wants. */
const blindWords = ({ isSeen, blind }: Flight, wall: number): string => `A look only at the end of each step would find it ${isSeen ? 'already in the wall' : `${inMm(blind.at(-1)! - wall)} behind the wall`}.`

/** What there is to say about a flight, in short. */
export const shortWordsOf = (speed: number, flight: Flight, wall: number): string => `At ${speed} m/s, the wall stops the ball. ${blindWords(flight, wall)}`

/** What there is to say about a flight. */
export const wordsOf = (speed: number, flight: Flight, wall: number): string =>
  `In one step, this ball flies ${inMm((speed * 1000) / STEPS_PER_SECOND)}. The wall stops it after ${(flight.hit.time * 1000).toFixed(2)} ms. ${blindWords(flight, wall)}`

/** Where the wall and the start are, in a picture that is so many mm wide. */
export const wallAt = (width: number): number => width * 0.62
export const START = 40
/** Below this width in mm, there is not much room beside the wall. */
export const NARROW = 600

/** In a picture of this width, everything is shown so many times slower. One number for all speeds, so that a faster ball also looks faster. Chosen: the slowest one needs about 3 s to the wall. */
export const slowerIn = (width: number): number => Math.max(10, Math.round((SPEEDS.least * 300) / (wallAt(width) - RADIUS - START)) * 10)

/** The speed with which the station starts: with a look only at the end of each step, the ball would be behind the wall. In a narrow lane, a slower one still shows a step before the hit. */
export function firstSpeed(width: number): number {
  let speed = width < NARROW ? 25 : 60
  while (fly(speed, START, wallAt(width)).isSeen) speed++
  return speed
}

/** One of many shots: where the middle of the ball started and where it was at the hit, seen from the middle of the wall. */
export interface OneShot {
  readonly from: XY
  readonly to: XY | undefined
  /** The ball was behind the wall at some time. */
  readonly isThrough: boolean
  /** So many steps it took. */
  readonly steps: number
}

/** Shoots at the wall again and again, each time from another place, in another direction, and with another speed. */
export class ManyShots {
  private readonly world = thinWorld(0)
  private readonly chance: () => number
  private readonly most: number

  /** The balls start at most so many mm before the wall. */
  constructor(most: number, chance: () => number = Math.random) {
    this.most = most
    this.chance = chance
  }

  shoot(): OneShot {
    const { world, chance, most } = this
    const speed = SPEEDS.least + (SPEEDS.most - SPEEDS.least) * chance()
    const from: XY = [-NEAR - (most - NEAR) * chance(), (chance() - 0.5) * 2 * HALF]
    const [dx, dy] = [-from[0], (chance() - 0.5) * 2 * HALF - from[1]]
    const way = Math.hypot(dx, dy)
    const ball = world.add({ at: [...from, RADIUS], velocity: [(speed * dx) / way, (speed * dy) / way, 0] })
    let to: XY | undefined
    const steps = Math.ceil((way / (speed * 1000)) * STEPS_PER_SECOND) + 2
    let isThrough = false
    for (let step = 0; step < steps; step++) {
      world.step()
      const hit = world.hits.find(({ solid }) => solid === 'wall')
      if (hit) to ??= [hit.place[0] + hit.away[0] * RADIUS, hit.place[1] + hit.away[1] * RADIUS]
      isThrough ||= world.balls[0]!.x > 0
    }
    world.remove(ball)
    return { from, to, isThrough, steps }
  }
}

/** What there is to say about the shots that one sees, and in how many `seconds` the engine has played all of them. */
export function manyWords(shots: readonly OneShot[], seconds?: number): string {
  const inWords = (count: number): string => count.toLocaleString('en-US')
  const [hits, through] = [shots.filter(({ to }) => to).length, shots.filter(({ isThrough }) => isThrough).length]
  const game = shots.reduce((sum, { steps }) => sum + steps, 0) / STEPS_PER_SECOND
  return `${inWords(shots.length)} balls, one after the other, each with another speed (${SPEEDS.least} to ${SPEEDS.most} m/s), place, and direction: ${inWords(hits)} hits, ${inWords(through)} through.${seconds === undefined ? '' : ` That was ${game.toFixed(0)} seconds of game, and your device needed ${seconds.toFixed(2)} seconds for it.`}`
}
