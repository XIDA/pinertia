// "Go back, and the same game plays again": a small table whose whole game can be wound back like a tape. Without a picture.
import { Quaternion, Vector3 } from 'three'
import { cos, createWorld, sin, slope, STEPS_PER_SECOND, type SavedWorld, type Solid, type World, type XY, type XYZ } from 'pinertia'

export const TAPE_TABLE = { left: -205, right: 205, low: 0, high: 600 } as const
/** How long the game is, in steps. */
export const LENGTH = 10 * STEPS_PER_SECOND
/** So many steps lie between two saves. */
const EVERY = 12
const RADIUS = 13.5
/** Each ball is shot up the lane and over the ramp. The speed was chosen by trying: with it, a lot happens in the game. */
const LAUNCH = { at: [-172, 90, RADIUS], velocity: [0, 2.159, 0] } as const
/** Middle of the field, between the lane and the right wall. */
const MIDDLE = 27

export const SIDES = ['left', 'right'] as const
type Side = (typeof SIDES)[number]

/** Up the lane, around the corner, and down into the field. A road takes points, so its curve has one every 10 degrees. The game was recorded when the page was made, so these points need the same bits in every browser: `Math.sin` does not promise that. */
const RAMP: XYZ[] = [
  [-172, 150, 0],
  [-172, 340, 48],
  ...Array.from({ length: 10 }, (_, i): XYZ => {
    const angle = 180 - i * 10
    return [-72 + 100 * cos(angle), 440 + 100 * sin(angle), 56]
  }),
  [40, 540, 50],
]

export function tapeSolids(): Solid[] {
  const wall = (path: XY[], thick = 8, top = 24) => ({ is: 'wall', path, thick, top }) as const
  const flipper = (id: Side, x: 1 | -1): Solid => ({
    id,
    shapes: [{ is: 'wall', path: [[MIDDLE - x * 82, 92], [MIDDLE - x * 20, 92]], thick: 18, thickEnd: 12, bottom: 2, top: 25 }],
    motion: { is: 'hinge', at: [MIDDLE - x * 82, 92, 0], stops: [-28 * x, 26 * x], tipSpeed: { up: 7 } },
    bounce: { slow: 0.6, fast: 0.4 },
    grip: 0.4,
  })
  const bumper = (id: string, x: number, y: number): Solid => ({
    id,
    tag: 'bumper',
    shapes: [wall([[x, y]], 44, 28)],
    bounce: 0.5,
    grip: 0.2,
    kick: { speed: 1.7, above: 0.15 },
  })
  return [
    { id: 'floor', shapes: [{ is: 'floor', outline: [[-220, -200], [220, -200], [220, 620], [-220, 620]], z: 0 }], bounce: 0.3, grip: 0.2 },
    {
      id: 'rails',
      shapes: [
        wall([[-198, 60], [-198, 510]]),
        { is: 'arc', at: [-118, 510], radius: 80, start: 90, sweep: 90, thick: 8, top: 24 },
        wall([[-118, 590], [118, 590]]),
        { is: 'arc', at: [118, 510], radius: 80, start: 0, sweep: 90, thick: 8, top: 24 },
        wall([[198, 510], [198, 168], [MIDDLE + 92, 104]]),
        wall([[-146, 60], [-146, 300]]),
        wall([[-146, 158], [MIDDLE - 92, 104]]),
      ],
      bounce: 0.4,
      grip: 0.2,
    },
    // High and not drawn: no ball leaves over the edge, also not from the ramp.
    { id: 'fence', shapes: [wall([[-202, 60], [-202, 594], [202, 594], [202, 60]], 8, 200)], bounce: 0.4, grip: 0.2 },
    {
      id: 'ramp',
      shapes: [{ is: 'road', path: RAMP, width: 36, side: 14 }],
      bounce: 0.3,
      grip: 0.2,
    },
    bumper('bumper 1', 20, 410),
    bumper('bumper 2', 112, 430),
    bumper('bumper 3', 66, 330),
    flipper('left', 1),
    flipper('right', -1),
  ]
}

/** What one step left behind, to draw it and to compare it: the ball, its speed and spin, the two flippers, and how the ball is turned. */
export const NUMBERS = 15
const TURNED = 11

/** All that a tape knows, to come back to it. */
interface Known {
  readonly now: number
  readonly end: number
  readonly track: Float64Array
  readonly saves: ReadonlyMap<number, SavedWorld>
  readonly presses: readonly Press[]
}
interface Press {
  readonly step: number
  readonly side: Side
  readonly on: boolean
  readonly after: number
}

export class Tape {
  readonly world: World = createWorld()
  /** The step at which the table stands now. */
  now = 0
  /** Up to here, the game is known. */
  end = 0
  /** Steps that were played again, and how many of them had the same bits in every number. Steps that were only looked at do not count. */
  again = 0
  same = 0
  /** The numbers of each step, and the same as bits. */
  private readonly track = new Float64Array((LENGTH + 1) * NUMBERS)
  private readonly bits = new BigUint64Array(this.track.buffer)
  private readonly one = new Float64Array(NUMBERS)
  private readonly oneBits = new BigUint64Array(this.one.buffer)
  private saves = new Map<number, SavedWorld>()
  private presses: Press[] = []
  private readonly ball: number
  /** Until this step, the simple player holds a button. */
  private readonly holds = { left: 0, right: 0 }

  constructor() {
    this.world.gravity = slope(6.5)
    for (const solid of tapeSolids()) this.world.put(solid)
    this.ball = this.world.add(LAUNCH)
    this.write(0)
    this.saves.set(0, this.world.save())
  }

  /** A simple player that presses when the ball comes to a flipper. It makes the first game. When `isLate`, it stops, and goes on with the next call. Returns true at the end. */
  play(isLate: () => boolean = () => false): boolean {
    while (this.now < LENGTH) {
      if (this.now % 30 === 0 && isLate()) return false
      const { x, y, vy } = this.world.balls[0]!
      for (const side of SIDES) {
        const isNear = y < 112 && y > 60 && vy < 0 && (side === 'left' ? x < MIDDLE + 4 && x > -60 : x > MIDDLE - 4)
        if (isNear) this.holds[side] = this.isOn(side) ? this.holds[side] : this.now + 36
        const isOn = this.now < this.holds[side]
        if (isOn !== this.isOn(side)) this.press(side, isOn)
      }
      this.step()
    }
    return true
  }

  private isOn(side: Side): boolean {
    return this.presses.findLast((one) => one.side === side)?.on ?? false
  }

  /** The button of a flipper, `after` this many seconds. What was known of the time after it is not true any more. */
  press(side: Side, on: boolean, after = 0): void {
    if (this.now >= LENGTH) return
    if (this.now < this.end) {
      while (this.presses.length > 0 && this.presses.at(-1)!.step >= this.now) this.presses.pop()
      // What the old game held, nobody holds any more.
      for (const other of SIDES) if (other !== side) this.release(other, this.now)
    }
    this.presses.push({ step: this.now, side, on, after })
    this.end = this.now
    for (const step of this.saves.keys()) if (step > this.now) this.saves.delete(step)
  }

  /** Nobody holds a button any more. One that was still held at the end of what is known goes up there. */
  letGo(): void {
    for (const side of SIDES) this.release(side, this.end)
  }

  /** The button goes up at this step if it is down. But a press that still waits for its `after` comes first. */
  private release(side: Side, step: number): void {
    const last = this.presses.findLast((one) => one.side === side)
    if (last?.on) this.presses.push({ step: Math.max(step, last.step + Math.floor(last.after * STEPS_PER_SECOND) + 1), side, on: false, after: 0 })
  }

  known(): Known {
    const { now, end, track, saves, presses } = this
    return { now, end, track: track.slice(), saves: new Map(saves), presses: [...presses] }
  }

  /** Everything is as it was then. */
  return({ now, end, track, saves, presses }: Known): void {
    this.track.set(track)
    this.saves = new Map(saves)
    this.presses = [...presses]
    this.end = end
    this.seek(now)
  }

  /** Goes on by one step. A step that is known already is played again and compared. */
  step(advance?: () => void): void {
    if (this.now >= LENGTH) return
    this.advance(advance)
    if (this.now <= this.end) {
      this.again++
      if (this.isSame()) this.same++
      return
    }
    this.write(this.now)
    this.end = this.now
    if (this.now % EVERY === 0) this.saves.set(this.now, this.world.save())
  }

  // On the page: from here
  private advance(step = (): void => this.world.step()): void {
    const { world } = this
    for (const press of this.presses) if (press.step === this.now) world.power(press.side, press.on, press.after)
    step()
    this.now++
    // A lost ball starts again.
    if (world.balls[0]!.y < 20) world.place(this.ball, LAUNCH)
  }

  /** Goes to any known step: back to the last save before it, and from there by playing. */
  seek(step: number): void {
    const goal = Math.max(0, Math.min(step, this.end))
    let from = Math.floor(goal / EVERY) * EVERY
    while (!this.saves.has(from)) from -= EVERY
    this.world.load(this.saves.get(from)!)
    this.now = from
    while (this.now < goal) this.advance()
  }
  // On the page: to here

  /** How the ball is turned now, x, y, z, w. The engine does not know it, but the same step must look the same after a way back. */
  get turned(): readonly [number, number, number, number] {
    const at = this.now * NUMBERS + TURNED
    return [this.track[at]!, this.track[at + 1]!, this.track[at + 2]!, this.track[at + 3]!]
  }

  private read(to: Float64Array, at: number): void {
    const { x, y, z, vx, vy, vz, sx, sy, sz } = this.world.balls[0]!
    const turned = new Quaternion()
    const spin = new Vector3(sx, sy, sz)
    const speed = spin.length()
    if (this.now > 0) turned.fromArray(this.track, (this.now - 1) * NUMBERS + TURNED)
    if (speed > 0) turned.premultiply(new Quaternion().setFromAxisAngle(spin.divideScalar(speed), (speed * Math.PI) / 180 / STEPS_PER_SECOND))
    to.set([x, y, z, vx, vy, vz, sx, sy, sz, this.world.moved('left'), this.world.moved('right'), ...turned.toArray()], at)
  }

  private write(step: number): void {
    this.read(this.track, step * NUMBERS)
  }

  private isSame(): boolean {
    this.read(this.one, 0)
    return this.oneBits.every((bits, i) => bits === this.bits[this.now * NUMBERS + i])
  }

  /** The way of the ball between two steps, seen from above, and from there to a last `point`. In pieces: a new ball starts a new piece. */
  way(from: number, to: number, point?: XY): XY[][] {
    const pieces: XY[][] = [[]]
    const add = (point: XY): void => {
      const last = pieces.at(-1)!.at(-1)
      if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) > 60) pieces.push([])
      pieces.at(-1)!.push(point)
    }
    for (let step = Math.max(0, from); step <= Math.min(to, this.end); step++) add([this.track[step * NUMBERS]!, this.track[step * NUMBERS + 1]!])
    if (point) add(point)
    return pieces
  }
}
