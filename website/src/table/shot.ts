// "One millisecond changes the shot": a ball rolls down to a flipper, and only the moment of the press differs. Without a picture.
import { createWorld, slope, STEPS_PER_SECOND, type SavedWorld, type Solid, type World, type XY, type XYZ } from 'pinertia'

/** The part of the table that is shown, in mm. */
export const SHOT_TABLE = { left: -270, right: 270, low: 40, high: 640 } as const
/** The wall at which a shot arrives. */
export const BACK = 610
/** The target stands in front of it. */
export const TARGET = { x: 140, half: 20 } as const
export const RADIUS = 13.5
export const SHOT_START: XYZ = [-215, 243, RADIUS]

/** The first and the last moment of a press that the slider offers, in seconds after the ball starts. */
export const PRESSES = { first: 0.9, last: 1.1, normal: 1.036 } as const
/** Until here, all shots are the same, so they need to be played only once. */
const SAME = Math.floor(PRESSES.first * STEPS_PER_SECOND) - 1
/** A shot is over when the ball has left the table, or when it still rolls so many seconds after the press. */
export const isOver = (y: number, time: number, press: number): boolean => y < SHOT_TABLE.low - 60 || time > press + 1.6

export interface FlipperNumbers {
  /** Speed of the tip in m/s. */
  readonly tipSpeed: number
  /** Angle of the pressed flipper in degrees. */
  readonly end: number
  readonly bounce: number
}
export const NORMAL: FlipperNumbers = { tipSpeed: 8, end: 25, bounce: 0.5 }

export function shotSolids({ tipSpeed, end, bounce }: FlipperNumbers = NORMAL): Solid[] {
  const wall = (path: XY[]) => ({ is: 'wall', path, thick: 10, top: 18 }) as const
  return [
    { id: 'floor', shapes: [{ is: 'floor', outline: [[-900, -900], [900, -900], [900, 900], [-900, 900]], z: 0 }], bounce: 0.3, grip: 0.2 },
    { id: 'lane', shapes: [wall([[-252, 262], [-244, 232], [-110, 116]])], bounce: 0.3, grip: 0.2 },
    { id: 'back', shapes: [wall([[-257, BACK], [257, BACK]])], bounce: 0.3, grip: 0.2 },
    { id: 'sides', shapes: [wall([[-257, 280], [-257, BACK]]), wall([[257, 60], [257, BACK]])], bounce: 0.3, grip: 0.2 },
    {
      id: 'flipper',
      shapes: [{ is: 'wall', path: [[-100, 100], [-30, 100]], thick: 18, thickEnd: 12, bottom: 3, top: 24 }],
      motion: { is: 'hinge', at: [-100, 100, 0], stops: [-25, end], tipSpeed: { up: tipSpeed } },
      bounce,
      grip: 0.4,
    },
  ]
}

export interface Shot {
  /** Seconds from the start of the ball to the press. */
  readonly press: number
  /** The way of the ball from the moment of the press on, seen from above. */
  readonly way: readonly XY[]
  /** Where its middle was when it met the back wall, or null. */
  readonly arrives: number | null
  /** The flipper still touched the ball after the press. */
  readonly isMet: boolean
}

export const isOnTarget = ({ arrives }: Pick<Shot, 'arrives'>): boolean => arrives !== null && Math.abs(arrives - TARGET.x) <= TARGET.half

/** The table of the shots. Each one starts from the same save, so it takes only as long as the ball flies. */
export class ShotTable {
  readonly world: World = createWorld()
  readonly ball: number
  private readonly start: SavedWorld
  private readonly later: SavedWorld
  private readonly played = new Map<number, Shot>()

  constructor(numbers?: FlipperNumbers) {
    this.world.gravity = slope(6.5)
    for (const solid of shotSolids(numbers)) this.world.put(solid)
    this.ball = this.world.add({ at: SHOT_START })
    this.start = this.world.save()
    for (let step = 0; step < SAME; step++) this.world.step()
    this.later = this.world.save()
  }

  /** The ball lies at its start again. */
  reset(): void {
    this.world.load(this.start)
  }

  /** Plays the shot for a press at this moment, or remembers it. */
  shot(press: number): Shot {
    const known = this.played.get(press)
    if (known) return known
    const { world } = this
    world.load(press * STEPS_PER_SECOND > SAME ? this.later : this.start)
    const first = press * STEPS_PER_SECOND > SAME ? SAME : 0
    world.power('flipper', true, press - first / STEPS_PER_SECOND)
    const way: XY[] = []
    let arrives: number | null = null
    let isMet = false
    for (let step = first + 1; arrives === null; step++) {
      world.step()
      const { x, y } = world.balls[0]!
      const time = step / STEPS_PER_SECOND
      if (isOver(y, time, press)) break
      if (time < press) continue
      isMet ||= world.hits.some(({ solid }) => solid === 'flipper') || world.touching(this.ball).includes('flipper')
      const hit = world.hits.find(({ solid }) => solid === 'back')
      if (hit) arrives = hit.place[0]
      way.push(hit ? [hit.place[0] + hit.away[0] * RADIUS, hit.place[1] + hit.away[1] * RADIUS] : [x, y])
    }
    const shot = { press, way, arrives, isMet }
    this.played.set(press, shot)
    return shot
  }
}

/** 1,036.0 ms */
export const inMs = (seconds: number): string => `${(seconds * 1000).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ms`

/** What there is to say about a shot, about the same one 1 ms later, and about the same one at the next picture of a screen. */
export function shotWords(own: Shot, later: Shot, next: Shot): string {
  const arrives = own.arrives
  if (arrives === null && own.press < PRESSES.first) return 'That is too early: the flipper is up before the ball comes.'
  if (arrives === null) return own.isMet ? 'That is late: the ball does not reach the back wall.' : 'That is too late: the ball is gone.'
  const farther = (by: number): string => {
    const far = Math.abs(by)
    return `${far < 0.1 ? 'less than 0.1' : far.toFixed(far < 20 ? 1 : 0)} mm farther to the ${by > 0 ? 'right' : 'left'}`
  }
  const say = [isOnTarget(own) ? 'That hits the target.' : 'That misses the target.']
  if (next.press !== own.press)
    say.push(`If it counted only at the next picture of a screen, the ball would ${next.arrives === null ? 'not reach the back wall at all' : `arrive ${farther(next.arrives - arrives)}`}.`)
  if (later.arrives !== null) say.push(`One millisecond later: ${farther(later.arrives - arrives)}.`)
  return say.join(' ')
}

/** The next moment at which a screen with 60 pictures a second would hear the press. */
export const atNextPicture = (press: number): number => Math.ceil(press * 60 - 1e-9) / 60
