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

  /** So many are there, or have no place yet. */
  get wanted(): number {
    return this.balls + this.waiting.length
  }

  /** Takes the newest ones back until only so many are `wanted`. */
  back(wanted: number): void {
    this.waiting.length = Math.min(this.waiting.length, Math.max(0, wanted - this.balls))
    for (const { id } of this.world.balls.slice(wanted)) this.world.remove(id)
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

/** The engine does so many steps for one frame of a screen that shows 60 in a second. All costs are for so many, whatever the screen of the visitor does. */
export const STEPS = STEPS_PER_SECOND / 60
/** So long is such a frame, in ms. */
export const FRAME = 1000 / 60
/** The try ends when the engine takes more than this share of a frame, */
const MOST = 0.5
/** or more than this share so many times one after the other. Both are chosen. */
const [LATE, SO_MANY] = [0.72, 3]
/** After so many steps, there is a number for the page, and after so many, one that can end a try: a fifth and a half of a second. Both are chosen. */
const [SOON, SURE] = [48, 120]

/** What the steps of the last second have cost, in ms for each frame. */
export class Cost {
  /** The time of each step in ms, the newest one last. */
  private readonly times: number[] = []
  /** So many of them belong to the balls that are there now. */
  private fresh = 0

  /** A step has taken so long. */
  add(ms: number): void {
    this.times.push(ms)
    if (this.times.length > STEPS_PER_SECOND) this.times.shift()
    this.fresh = Math.min(this.fresh + 1, this.times.length)
  }

  /** Other balls are there now, so what is known says nothing about them. It can still end the try, because more balls cost more. */
  change(): void {
    this.fresh = 0
  }

  /** The mean of the balls that are there now. None before there is enough to say. */
  get mean(): number | undefined {
    return this.fresh < SOON ? undefined : this.meanOf(this.fresh)
  }

  /** The mean of the last second, whatever has changed in it. */
  get whole(): number {
    return this.meanOf(this.times.length)
  }

  private meanOf(steps: number): number {
    return steps === 0 ? 0 : (this.times.slice(-steps).reduce((sum, ms) => sum + ms, 0) / steps) * STEPS
  }

  /** The most that the steps of one frame have taken, one after the other. */
  get slowest(): number {
    let most = 0
    let sum = 0
    this.times.forEach((ms, i) => {
      sum += ms - (this.times[i - STEPS] ?? 0)
      if (i >= STEPS - 1) most = Math.max(most, sum)
    })
    return most
  }

  /** Why it takes too much: a mean of more than half of a frame, or almost all of several frames in a row. */
  get tooMuch(): 'half' | 'late' | undefined {
    const { times } = this
    if (times.length >= SURE && this.whole > MOST * FRAME) return 'half'
    if (times.length < SO_MANY * STEPS) return undefined
    for (let i = 1; i <= SO_MANY; i++) {
      const frame = times.slice(times.length - i * STEPS, times.length - (i - 1) * STEPS).reduce((sum, ms) => sum + ms, 0)
      if (frame <= LATE * FRAME) return undefined
    }
    return 'late'
  }
}

let tick: number | undefined
/** The clock of the browser goes on in steps of so many ms: 0.1 in some, 1 in others, and much more in one that hides who its visitor is. */
export function tickOf(now = (): number => performance.now()): number {
  let least = Infinity
  // More calls than one ms has room for.
  const next = (from: number): number => {
    for (let i = 0; i < 100_000; i++) {
      const to = now()
      if (to > from) return to
    }
    return Infinity
  }
  for (let i = 0, from = next(now()); i < 3 && from < Infinity; i++) {
    const to = next(from)
    least = Math.min(least, to - from)
    from = to
  }
  return Math.round(least * 1000) / 1000
}
export const ownTick = (): number => (tick ??= tickOf())

/** A clock with larger steps than this, in ms, cannot say anything about so small times. Chosen. */
export const COARSE = 2
/** What one can say of a time that is wrong by at most `error`, all in ms: the words, and the time in them. They never say more than is known. */
export function known(ms: number, error: number): { readonly words: string; readonly ms: number } {
  const [least, digits] = error <= 0.1 ? [0.1, 1] : [Math.ceil(error), 0]
  if (ms < least) return { words: `less than ${least} ms`, ms: least }
  const said = digits ? Math.round(ms * 10) / 10 : Math.ceil(ms)
  return { words: `${said.toFixed(digits)} ms`, ms: said }
}

/** What the page says while the balls move. `error` is the step of the clock. */
export function crowdWords(balls: number, mean: number | undefined, error: number): string {
  if (error > COARSE) return `${balls} balls. The clock of this browser is too coarse to measure them.`
  if (mean === undefined) return `${balls} balls. The page measures their time while they move.`
  const { words, ms } = known(mean, error)
  const left = Math.floor((1 - ms / FRAME) * 100)
  if (left < 1) return `${balls} balls take ${words} now, and a frame has only ${FRAME.toFixed(1)} ms.`
  return `${balls} balls take ${words} of a frame of ${FRAME.toFixed(1)} ms. ${left}% is left for the drawing and your game.`
}

/** And when the try ends. `slow`: the picture does not come in time any more, whatever the steps cost. */
export function endWords(reason: 'half' | 'late' | 'slow', balls: number, isPile: boolean): string {
  const all = `${balls} balls${isPile ? ' that pile up' : ''}`
  if (reason === 'slow') return `With ${all}, this device draws fewer than 20 frames in a second. So the try ends here.`
  const why = reason === 'half' ? `${all} take more than half of a frame on this device.` : `With ${all}, the engine takes almost all of several frames in a row on this device.`
  return `${why} So the try ends here.`
}

/** What ten balls cost here: one second of play as fast as it goes, after another one, so that the browser knows the code already. Works in pieces until `isLate`, and answers when it is done. */
export function costOfTen(): (isLate: () => boolean) => { readonly ms: number; readonly error: number } | undefined {
  const crowd = new Crowd()
  const [all, piece] = [2 * STEPS_PER_SECOND, STEPS_PER_SECOND / 4]
  let [steps, spent] = [0, 0]
  return (isLate) => {
    do {
      const start = performance.now()
      for (let i = 0; i < piece; i++) crowd.world.step()
      if (steps >= STEPS_PER_SECOND) spent += performance.now() - start
      steps += piece
    } while (steps < all && !isLate())
    // Each of the four pieces can be wrong by one step of the clock.
    return steps < all ? undefined : { ms: spent / 60, error: (4 * ownTick()) / 60 }
  }
}
