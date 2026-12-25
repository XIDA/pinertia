// "Most of each frame is left for your game": a table that fills with balls, and what its steps cost on this device. Without a picture.
import { createWorld, slope, STEPS_PER_SECOND, type Solid, type World, type XY } from 'pinertia'

/** The place of the table in mm. */
export const CROWD_TABLE = { left: 0, right: 520, low: 0, high: 520 } as const
/** The smallest and the largest ball in mm. Chosen: small, so that many of them have room. */
const SIZES = { least: 5, most: 8 } as const
/** So many balls come at once. */
export const TEN = 10
/** The show stops here, so that no visitor pays for more than they asked for. Chosen. */
export const SHOWN = 50

// On the page: from here
export function crowdSolids(isKicking: () => boolean): Solid[] {
  const { right, high } = CROWD_TABLE
  const wall = (path: XY[], thick = 6, top = 20) => ({ is: 'wall', path, thick, top }) as const
  const bumper = (id: string, at: XY): Solid => ({ id, shapes: [wall([at], 52, 24)], bounce: 0.5, grip: 0.2, kick: 1 })
  return [
    { id: 'floor', shapes: [{ is: 'floor', outline: [[-10, -10], [right + 10, -10], [right + 10, high + 10], [-10, high + 10]], z: 0 }], bounce: 0.3, grip: 0.25 },
    { id: 'rails', shapes: [wall([[0, 0], [0, high], [right, high], [right, 0]])], bounce: 0.6, grip: 0.2 },
    // Not drawn. Balls of different sizes can throw each other up, but not out of the table.
    { id: 'fence', shapes: [wall([[0, 0], [0, high], [right, high], [right, 0], [0, 0]], 5.8, 200)], bounce: 0.6, grip: 0.2 },
    bumper('bumper 1', [130, 300]),
    bumper('bumper 2', [390, 300]),
    bumper('bumper 3', [260, 390]),
    // It kicks each ball up again, also one that only lies there. When it stops, they pile up.
    { id: 'kicker', shapes: [wall([[0, 0], [right, 0]])], bounce: 0.5, grip: 0.2, decide: () => (isKicking() ? 1.4 : 'bounce') },
  ]
}
// On the page: to here

/** The table and its balls. */
export class Crowd {
  readonly world: World = createWorld()
  /** The lower wall kicks the balls up again. */
  isKicking = true
  /** Balls that have no room yet, each with the place that somebody wants for it. */
  private readonly waiting: (XY | undefined)[] = []
  private state = 7919

  constructor() {
    this.world.gravity = slope(6.5)
    for (const solid of crowdSolids(() => this.isKicking)) this.world.put(solid)
    this.add()
    this.feed()
  }

  /** The same numbers from 0 to 1 each time, so each try begins in the same way. */
  private chance(): number {
    this.state = (this.state * 48271) % 2147483647
    return this.state / 2147483647
  }

  /** Ten more balls want to come: from above, or around this place. */
  add(at?: XY): void {
    for (let i = 0; i < TEN; i++) this.waiting.push(at)
  }

  /** So many are there. */
  get balls(): number {
    return this.world.balls.length
  }

  /** Puts the balls that wait onto the table, each where no other one is. Who finds no place comes later. */
  feed(): void {
    const { left, right, low, high } = CROWD_TABLE
    for (let tries = 0; this.waiting.length > 0 && tries < 4 * TEN; tries++) {
      const wish = this.waiting[0]
      const radius = SIZES.least + (SIZES.most - SIZES.least) * this.chance()
      const [across, up, wide] = [this.chance() - 0.5, this.chance() - 0.5, 60 + tries * 4]
      const free = 4 + radius
      const within = (value: number, least: number, most: number): number => Math.min(most - free, Math.max(least + free, value))
      const place: XY = wish ? [wish[0] + across * wide, wish[1] + up * wide] : [(left + right) / 2 + across * (right - left), high - 60 + up * 100]
      const at = [within(place[0], left, right), within(place[1], low, high), radius] as const
      if (!this.world.isFree(at, radius)) continue
      // All are of the same steel, so a larger one is heavier.
      this.world.add({ at, radius, mass: (radius / SIZES.most) ** 3, velocity: [across * 0.6, 0, 0] })
      this.waiting.shift()
    }
  }
}

/** The engine works so many steps for one frame of a screen that shows 60 in a second. All costs are for so many, whatever the screen of the visitor does. */
const STEPS = STEPS_PER_SECOND / 60
/** So long is such a frame, in ms. */
export const FRAME = 1000 / 60
/** The try ends when the engine takes more than this share of a frame, */
export const MOST = 0.5
/** or when so many frames one after the other take more than this share. Both are chosen. */
const [LATE, SO_MANY] = [0.72, 3]

/** What the steps of the last second have cost, in ms for each frame. */
export class Cost {
  /** The time of each frame, or of as many frames as it needs for four steps. */
  private readonly times: { readonly ms: number; readonly steps: number }[] = []
  private ms = 0
  private steps = 0

  /** So many steps have taken so long. */
  add(ms: number, steps: number): void {
    this.ms += ms
    this.steps += steps
    if (this.steps < STEPS) return
    this.times.push({ ms: this.ms, steps: this.steps })
    this.ms = this.steps = 0
    while (this.known - this.times[0]!.steps >= STEPS_PER_SECOND) this.times.shift()
  }

  /** So many steps are measured. */
  private get known(): number {
    return this.times.reduce((sum, { steps }) => sum + steps, 0)
  }

  /** The mean. None before half a second is measured. */
  get mean(): number | undefined {
    const steps = this.known
    return steps < STEPS_PER_SECOND / 2 ? undefined : (this.times.reduce((sum, { ms }) => sum + ms, 0) / steps) * STEPS
  }

  get slowest(): number {
    return Math.max(0, ...this.times.map(({ ms, steps }) => (ms / steps) * STEPS))
  }

  /** It takes too much of a frame. */
  get isTooMuch(): boolean {
    const last = this.times.slice(-SO_MANY)
    return (this.mean ?? 0) > MOST * FRAME || (last.length === SO_MANY && last.every(({ ms, steps }) => (ms / steps) * STEPS > LATE * FRAME))
  }
}

/** A clock of a browser can be too coarse for less than this, in ms. */
const LEAST = 0.1
export const costWords = (ms: number): string => (ms < LEAST ? `less than ${LEAST} ms` : `${ms.toFixed(1)} ms`)

/** What the page says while the balls move. */
export function crowdWords(balls: number, mean: number | undefined): string {
  if (mean === undefined) return `${balls} balls. The page measures their time.`
  return `${balls} balls take ${costWords(mean)} of a frame of ${FRAME.toFixed(1)} ms. ${Math.floor((1 - Math.max(mean, LEAST) / FRAME) * 100)}% is left for the drawing and your game.`
}

/** And when the try ends. */
export const endWords = (balls: number, isPile: boolean): string =>
  `${balls} balls${isPile ? ' in a pile' : ''} take more than half of a frame on this device. So the try ends here, and the page stays smooth.`

/** What ten balls cost here: one second of play as fast as it goes, after another one, so that the browser knows the code already. Works in pieces until `isLate`, and answers when it is done. */
export function costOfTen(): (isLate: () => boolean) => number | undefined {
  const crowd = new Crowd()
  let [steps, spent] = [0, 0]
  return (isLate) => {
    do {
      const start = performance.now()
      for (let i = 0; i < STEPS_PER_SECOND / 10; i++) crowd.world.step()
      if (steps >= STEPS_PER_SECOND) spent += performance.now() - start
      steps += STEPS_PER_SECOND / 10
    } while (steps < 2 * STEPS_PER_SECOND && !isLate())
    return steps < 2 * STEPS_PER_SECOND ? undefined : spent / 60
  }
}
