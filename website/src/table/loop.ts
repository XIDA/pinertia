// "Start too low, and the ball falls out of the loop": a ramp, a loop, and another ramp, seen from the side. Without a picture.
import { createWorld, STEPS_PER_SECOND, type Road, type SavedWorld, type World, type XY, type XYZ } from 'pinertia'

export const RADIUS = 13.5
/** Of the floor of the loop, in mm. */
const LOOP = 80
/** Of the way of the middle of the ball in the loop. */
export const FAR = LOOP - RADIUS
/** The slope of both ramps in degrees, how high they are, and how round they end. */
const [LEAN, HIGH, BEND] = [45, 225, 90]
const [WIDTH, SIDE] = [32, 12]
/** Between a ramp and the loop. */
const FLAT = 12
/** The page is a wall behind the track, and a pane of glass stands in front of it. So far away is each from the edge of the road. */
const ROOM = 7

const [across, upward] = [Math.cos((LEAN * Math.PI) / 180), Math.sin((LEAN * Math.PI) / 180)]
/** The straight part of a ramp. */
const LONG = (HIGH - BEND * (1 - across)) / upward
/** The middle of the loop, from the left. */
export const MIDDLE = LONG * across + BEND * upward + FLAT
/** The road goes to the right. The way out of the loop lies in front of the way in, so it goes to smaller y. */
const [IN, SHIFT] = [-WIDTH / 2 - ROOM, -WIDTH - 4]

// On the page: from here
export const ROAD = {
  is: 'road',
  at: [0, IN, HIGH],
  angle: 0,
  slope: -LEAN,
  width: WIDTH,
  side: SIDE,
  pieces: [{ go: LONG }, { up: LEAN, radius: BEND }, { go: FLAT }, { up: 360, radius: LOOP, shift: SHIFT }, { go: FLAT }, { up: LEAN, radius: BEND }, { go: LONG }],
} as const satisfies Road
// On the page: to here
/** What the picture shows, in mm, with the height upward. */
export const LOOP_AREA = { left: -12, right: 2 * MIDDLE + 12, low: -8, high: HIGH + 17 } as const
/** The lowest and the highest start of the slider: how far the ball is above the lowest place of the road, in mm. From lower ones, it only rolls up in the loop, and back. */
export const HEIGHTS = { least: 100, most: 215 } as const
/** Without any loss of energy, a rolling ball needs 2.7 times the radius of its way: at the top, its weight must just hold it there, so v² = g * r, and the way up and the rolling take 2 * r + 0.7 * v² / g. */
export const IDEAL = 2.7 * FAR

/** What a ball does until it is on the other ramp, or back at the lowest place. */
export interface Try {
  /** The middle of the ball after each step. */
  readonly way: readonly XYZ[]
  /** The last place where it still touches the floor of the loop, if it does not stay there. */
  readonly leaves: XYZ | undefined
  /** How far it gets away from the floor of the loop, in mm. */
  readonly falls: number
  /** It gets around, and is always at the floor. */
  readonly isAround: boolean
  /** The highest place on the other ramp, in mm above the lowest place of the road. It is 0 for a ball that does not get there. */
  readonly other: number
  /** Its speed at the top of the loop. */
  readonly top: number
}

/** Chosen, in mm: so far away from the floor, one sees that the ball has left it, and so near, it touches it. A smaller first one would lie in what the side walls do to the ball, so a ball from 204 mm would get around, and one from 205 mm would not. */
const [OFF, NEAR] = [0.35, 0.02]
/** Slower than this for so many steps, the ball lies still. */
const [STILL, CALM] = [0.006, 40]

export class LoopTable {
  readonly world: World = createWorld()
  readonly ball: number
  private readonly start: SavedWorld
  private calm = 0

  constructor() {
    const { world } = this
    // On the page: from here
    world.gravity = [0, 0, -9.81]
    const [left, right] = [-300, 2 * MIDDLE + 300]
    const [back, front] = [5, IN + SHIFT - WIDTH / 2 - ROOM - 5]
    const pane = (id: string, y: number) => ({ id, shapes: [{ is: 'wall', path: [[left, y], [right, y]], thick: 10, top: 600 }], bounce: 0.2, grip: 0 }) as const
    // The materials are chosen. A small brake lets the ball lie still after a few seconds.
    world.put({ id: 'track', shapes: [ROAD], bounce: 0.3, grip: 0.3, brake: 0.004 })
    world.put({ id: 'floor', shapes: [{ is: 'floor', outline: [[left, front], [right, front], [right, back], [left, back]], z: 0 }], bounce: 0.2, grip: 0.3, brake: 0.05 })
    world.put(pane('page', back))
    world.put(pane('glass', front))
    this.ball = world.add({ at: placeOf(HEIGHTS.least) })
    // On the page: to here
    this.start = world.save()
  }

  /** Puts the ball on the left ramp, so high above the lowest place. It is always the same game after that. */
  put(height: number): void {
    this.world.load(this.start)
    this.world.place(this.ball, { at: placeOf(height) })
    this.calm = 0
  }

  step(advance = (): void => this.world.step()): void {
    advance()
    const { vx, vy, vz } = this.world.ball(this.ball)!
    this.calm = Math.hypot(vx, vy, vz) < STILL ? this.calm + 1 : 0
  }

  get at(): XYZ {
    const { x, y, z } = this.world.ball(this.ball)!
    return [x, y, z]
  }

  get isStill(): boolean {
    return this.calm >= CALM
  }

  /** Lets the ball go from this height, and tells its first way. */
  try(height: number): Try {
    this.put(height)
    const way = [this.at]
    let [angle, other, top, most, falls] = [0, 0, 0, 0, 0]
    let touched: XYZ | undefined
    let leaves: XYZ | undefined
    for (let step = 0; step < 3 * STEPS_PER_SECOND && !this.isStill; step++) {
      this.step()
      const { x, z, vx, vy, vz } = this.world.ball(this.ball)!
      const [right, up] = [x - MIDDLE, z - LOOP]
      way.push(this.at)
      if (angle < 350) {
        // In the loop: how far it is around, seen from the lowest place.
        if (x > MIDDLE || angle > 90) angle += turnBetween(angle, (Math.atan2(right, -up) * 180) / Math.PI)
        if (angle <= 0) continue
        most = Math.max(most, angle)
        if (top === 0 && angle >= 180) top = Math.hypot(vx, vy, vz)
        const gap = FAR - Math.hypot(right, up)
        if (gap < NEAR) touched = this.at
        // Before, the floor is under the ball.
        if (angle > 90) falls = Math.max(falls, gap)
        if (falls > OFF) leaves ??= touched
        // It is down again.
        if (most > angle + 3 && z - RADIUS < 3) break
      } else {
        other = Math.max(other, z - RADIUS)
        if (vx < 0) break
      }
    }
    return { way, leaves, falls, isAround: !leaves && other > 0, other, top }
  }
}

/** The middle of the ball that lies on the left ramp, so high above the lowest place. */
function placeOf(height: number): XYZ {
  // Down along the ramp, and then square to it.
  const down = (HIGH + RADIUS * across - RADIUS - height) / upward
  return [down * across + RADIUS * upward, IN, height + RADIUS]
}

/** The shortest turn from an angle to a direction, in degrees. */
function turnBetween(angle: number, to: number): number {
  const turn = (((to - angle) % 360) + 360) % 360
  return turn > 180 ? turn - 360 : turn
}

/** From this height on, in whole mm, the ball gets around. */
export function leastHeight(table: LoopTable): number {
  let height: number = HEIGHTS.most
  while (table.try(height - 1).isAround) height--
  return height
}

/** A place as one sees it from the side. */
export const fromSide = ([x, , z]: XYZ): XY => [x, z]

/** What there is to say about a start from this height. */
export function loopWords(height: number, { falls, isAround, other, top }: Try): string {
  const from = `From ${height} mm,`
  if (isAround) return `${from} the ball gets around. At the top, it still has ${top.toFixed(2)} m/s. On the other ramp, it gets only ${Math.round(other)} mm high, so it falls out on its way back.`
  // It falls through the loop, or back on the side where it came up.
  if (other === 0 || falls > 2 * RADIUS) return `${from} the ball is too slow. It leaves the floor before the top, and falls.`
  if (falls >= 1) return `${from} the ball is a little too slow. It leaves the floor before the top, gets up to ${Math.round(falls)} mm away from it, and lands on it again.`
  return `${from} the ball is almost fast enough. Near the top, it gets less than 1 mm away from the floor.`
}
