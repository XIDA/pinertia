// The third entry of the package, for a game that draws: as many steps as a frame needs, and where everything is between the last two of them.
import type { Ball2D, World2D } from './base/api-2d.ts'
import type { Ball, Pose, World } from './base/api.ts'
import { no } from './base/errors.ts'
import { checkWorld } from './base/world.ts'
import { STEP, STEPS_PER_SECOND } from './base/limits.ts'
import { cos, RADIANS, sin } from './base/math.ts'
import type { Seconds, XY, XYZ } from './base/units.ts'

/** A turn as most 3D libraries take it, for example `mesh.quaternion.set(...turned)`. [0, 0, 0, 1] is not turned. */
export type Quaternion = [x: number, y: number, z: number, w: number]

/** Where to draw a ball. */
export interface DrawnBall {
  /** Its middle. */
  readonly at: XYZ
  /** How it is turned. */
  readonly turned: Quaternion
}

/** Where to draw a ball of a 2D world. */
export interface DrawnBall2D {
  /** Its middle. */
  readonly at: XY
  /** How it is turned, in radians, as a canvas and most libraries take it. It grows on after a whole turn. */
  readonly turned: number
}

/** Of a ball: x, y, z. Of a solid: q, and for a 'carried' or 'pushed' one, also x and y. And the number of the look that saw it, see `looks`. */
type Seen = [a: number, b: number, c: number, look: number]

/** One ball or moving solid just before and just after the last step. The lists are used again, so that no frame leaves garbage. */
class Track {
  readonly before: Seen = [0.5, 0.5, 0.5, 0]
  readonly after: Seen = [0.5, 0.5, 0.5, 0]
  /** How a ball was turned just before the last step, and its turning speed after it. */
  readonly turned: Quaternion = [0, 0, 0, 1]
  /** The same in a 2D world, in degrees. */
  angle = 0
  sx = 0
  sy = 0
  sz = 0
}

/** Runs a world in real time and says what to draw. For a 2D world, its type is `Play<World2D>`. */
export class Play<W extends World | World2D = World> {
  private readonly world: W
  /** So much of the next step is over already, 0 to 1. */
  private due = 0
  /** Steps that nobody looked at, because more of them came before the next frame. */
  private skipped = 0
  /** How often it looked before and after a step. */
  private looks = 0
  private readonly tracks = new Map<number | string, Track>()
  private solids: (World | World2D)['solids'] = []
  /** Those of them that move. To go through all solids of a table takes longer. */
  private moving: readonly { readonly id: string; readonly roams: boolean }[] = []

  /** One for each world that is drawn. */
  constructor(world: W) {
    checkWorld('Play', world)
    this.world = world
  }

  /**
   * Goes on by this time: as many steps as are due, and what is left counts for the next call. `each` is called once for each step and calls
   * `step` once. Read `hits` and all other events in it, because they hold only the last step. There is no limit: 60 are a minute, so give at most
   * 0.1 for a frame that comes late. A negative time counts as 0, because the clock of the first frame may be a little behind yours.
   * If your function throws an error, this call takes no time, and no more steps come.
   * @example
   * ```js
   * play.go(1 / 60, (step) => {
   *   step()
   *   for (const { solid, speed } of world.hits) console.log(solid, speed)
   * })
   * ```
   */
  go(seconds: Seconds, each: (step: () => void) => void = (step) => step()): void {
    if (!Number.isFinite(seconds)) no('bad-input', 'go', `the time is ${seconds}`, 'give the seconds since the last call')
    let left = this.due
    this.due += Math.max(0, seconds) * STEPS_PER_SECOND
    let isDone = false
    const step = (): void => {
      // Before the world moves, so that it is still right after the error.
      if (isDone) no('bad-input', 'go', 'your function called `step` twice', 'call it exactly once')
      isDone = true
      this.step()
    }
    try {
      while (this.due >= 1) {
        this.due--
        isDone = false
        each(step)
        if (!isDone) no('bad-input', 'go', 'your function did not call `step`', 'call it exactly once')
      }
      left = this.due
    } finally {
      // As before after an error, or the next call would make up for the steps that did not come.
      this.due = left
    }
  }

  /** The `after` of `power` for something that happened this long after the last `go`. */
  after(seconds: Seconds): Seconds {
    return Math.max(0, this.due * STEP + seconds)
  }

  /** Where to draw a ball now, and how it is turned. Null if it is not in the world. Through the steps between two frames, it turns evenly. In its first frame, it is not turned. */
  ball(id: number): (W extends World2D ? DrawnBall2D : DrawnBall) | null
  ball(id: number): DrawnBall2D | DrawnBall | null {
    const now = this.world.ball(id)
    if (!now) return null
    const track = this.tracks.get(id)
    const { sx, sy, sz, angle, turned: before } = track ?? new Track()
    // To another layer of a 2D world, it goes on its way.
    const [x, y, z] = this.place(track, now.x, now.y, (now as Ball).z ?? 0)
    if (this.world.is2D) return { at: [x, y], turned: (angle + sz * STEP * this.due) * RADIANS }
    const turned: Quaternion = [...before]
    turn({ turned, angle, sx, sy, sz }, this.due)
    return { at: [x, y, z], turned }
  }

  /** Where to draw a moving solid now: degrees, or mm for 'slide'. */
  moved(id: string): number {
    const q = this.world.moved(id)
    const track = this.tracks.get(id)
    return this.isThere(track, q) ? track.before[0] + (q - track.before[0]) * this.due : q
  }

  /** The same for a 'carried' or 'pushed' solid. */
  pose(id: string): Pose {
    const { at, angle } = this.world.where(id)
    const [q, x, y] = this.place(this.tracks.get(id), angle, at[0], at[1])
    return { at: [x, y], angle: q }
  }

  /** False for what is new, and for what the game put somewhere else after the last step. That is drawn there at once. */
  private isThere(track: Track | undefined, a: number, b?: number, c?: number): track is Track {
    if (track?.before[3] !== this.looks || track.after[3] !== this.looks) return false
    const to = track.after
    return a === to[0] && (b === undefined || (b === to[1] && c === to[2]))
  }

  private place(track: Track | undefined, a: number, b: number, c: number): [number, number, number] {
    if (!this.isThere(track, a, b, c)) return [a, b, c]
    const from = track.before
    return [from[0] + (a - from[0]) * this.due, from[1] + (b - from[1]) * this.due, from[2] + (c - from[2]) * this.due]
  }

  private step(): void {
    // Only the last step before the frame is drawn.
    if (this.due >= 1) {
      this.skipped++
      return this.world.step()
    }
    this.looks++
    this.look('before')
    this.skipped = 0
    this.world.step()
    this.look('after')
    if (this.tracks.size > this.world.balls.length + this.moving.length)
      for (const [id, { after }] of this.tracks) if (after[3] !== this.looks) this.tracks.delete(id)
  }

  private look(when: 'before' | 'after'): void {
    const { world, looks } = this
    const { balls } = world
    // By number, because the other loop leaves garbage.
    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i]!
      const track = this.track(ball.id)
      const seen = track[when]
      seen[0] = ball.x
      seen[1] = ball.y
      seen[2] = (ball as Ball).z ?? 0
      seen[3] = looks
      // It ends the last step that was drawn, and then turns through those that nobody saw as it does now.
      const isKnown = when === 'before' && track.after[3] > 0
      if (isKnown) turn(track, 1)
      track.sx = ball.held ? 0 : ((ball as Ball).sx ?? 0)
      track.sy = ball.held ? 0 : ((ball as Ball).sy ?? 0)
      track.sz = ball.held ? 0 : ((ball as Ball).sz ?? (ball as Ball2D).spin)
      if (isKnown) turn(track, this.skipped)
    }
    if (this.solids !== world.solids) {
      this.solids = world.solids
      this.moving = this.solids.flatMap(({ id, motion }) =>
        motion ? { id, roams: motion.is === 'carried' || motion.is === 'pushed' } : [],
      )
    }
    for (let i = 0; i < this.moving.length; i++) {
      const { id, roams } = this.moving[i]!
      const seen = this.track(id)[when]
      seen[0] = world.moved(id)
      if (roams) [seen[1], seen[2]] = world.where(id).at
      seen[3] = looks
    }
  }

  private track(id: number | string): Track {
    let track = this.tracks.get(id)
    if (!track) this.tracks.set(id, (track = new Track()))
    return track
  }
}

/** Lets it go on turning for so many steps. */
function turn(track: Pick<Track, 'turned' | 'angle' | 'sx' | 'sy' | 'sz'>, steps: number): void {
  const { turned, sx, sy, sz } = track
  track.angle += sz * STEP * steps
  const speed = Math.sqrt(sx * sx + sy * sy + sz * sz)
  if (!speed || !steps) return
  const x = turned[0]
  const y = turned[1]
  const z = turned[2]
  const w = turned[3]
  // The spin of a ball may be the largest number that an angle may be, and here it turns for some steps.
  const half = ((speed * STEP * steps) / 2) % 360
  const size = sin(half) / speed
  const a = sx * size
  const b = sy * size
  const c = sz * size
  const d = cos(half)
  turned[0] = d * x + a * w + b * z - c * y
  turned[1] = d * y - a * z + b * w + c * x
  turned[2] = d * z + a * y - b * x + c * w
  turned[3] = d * w - a * x - b * y - c * z
}
