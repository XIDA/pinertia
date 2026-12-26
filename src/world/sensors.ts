// The sensors of a running world: which balls are inside of them, and what the last piece of a step has changed.
import type { Crossing } from '../base/api.ts'
import type { Mm, Seconds, XYZ } from '../base/units.ts'
import type { Balls } from './balls.ts'
import { crossings, EDGE, type Bend, type MovingSensor } from './crossings.ts'
import type { DistanceTo } from './distance.ts'
import type { PlacedSolid, Solids } from './solids.ts'
import { lengthOf as solverLength } from '../solver/math.ts'
import { WAY_ROW } from '../solver/ways.ts'
import type { SolverWorld } from '../solver/world.ts'
import { awayFrom } from '../base/vectors.ts'
import { UP } from './movement.ts'
import { RADIANS } from '../base/math.ts'

const M = 0.001

/** The way of one ball in one piece of a step, in mm. */
class Way {
  ball = -1
  /** The last piece in which the ball had a row, see `pieces`. */
  piece = 0
  /** Where its rows of that piece begin in `SolverWorld.ways`. Only the first `size` count. */
  readonly rows: number[] = []
  size = 0
  /** The same as places. Null until a sensor is near. */
  bends: readonly Bend[] | null = null
  readonly start: [x: number, y: number, z: number] = [0.5, 0.5, 0.5]
  readonly end: [x: number, y: number, z: number] = [0.5, 0.5, 0.5]
  length = 0
  /** Until the ball has gone so far from its start, it cannot go into or out of any sensor that stands still or turns. 0 or less: nobody knows. */
  free = 0
  /** So this piece is too short to reach one. */
  isFar = false
  /** The bar of a sensor that held the way the last time. The next way is mostly in it, too. */
  bar = 0
}
/** Names of the sensors, and the ids of the balls inside. */
export type SavedSensors = [string, number[]][]

export class Sensors {
  private readonly world: SolverWorld
  private readonly solids: Solids
  private readonly balls: Balls
  private inside = new Map<string, Set<number>>()
  /** One for each place of the solver, used again in each piece, because most balls are far from every sensor. */
  private readonly ways: Way[] = []
  /** Those of the last piece, in the order of their first rows. Only the first ones count. */
  private readonly now: Way[] = []
  /** How many pieces were measured. */
  private pieces = 0
  /** `free` of all ways is right for this value of `solids.changes`. */
  private changes = -1

  constructor(world: SolverWorld, solids: Solids, balls: Balls) {
    this.world = world
    this.solids = solids
    this.balls = balls
  }

  /** Before each piece of a step. */
  start(): void {
    this.world.recordWays = this.solids.sensors.length > 0
    for (const placed of this.solids.movingSensors) placed.start = placed.q
  }

  /** After a piece that lasted so long. `before` is the time in this step before it. Adds what happened to `found`. */
  finish(before: Seconds, lasts: Seconds, found: Crossing[]): void {
    if (this.solids.sensors.length === 0) return
    if (this.changes !== this.solids.changes) this.lookAgain()
    const ways = this.measureWays()
    // A sensor that slides comes nearer, as if the ball went as far to it.
    let slid = 0
    for (const { solid, q, start } of this.solids.movingSensors)
      if (solid.motion!.is === 'slide') slid = Math.max(slid, Math.abs(q - start))
    let far = 0
    for (let k = 0; k < ways; k++) {
      const way = this.now[k]!
      way.length += slid
      way.isFar = way.free > way.length + 2 * EDGE
      if (way.isFar) far++
      else way.free = Infinity
    }
    if (far === 0 || far < ways) this.lookAtSensors(ways, before, lasts, found)
    for (let k = 0; k < ways; k++) this.now[k]!.free -= this.now[k]!.length
  }

  private lookAtSensors(ways: number, before: Seconds, lasts: Seconds, found: Crossing[]): void {
    for (const placed of this.solids.sensors) {
      if (!placed.on) continue
      const { id } = placed.solid
      let inside = this.inside.get(id)
      if (!inside) this.inside.set(id, (inside = new Set()))
      for (let k = 0; k < ways; k++) {
        const way = this.now[k]!
        if (way.isFar) continue
        // To ask an empty list costs more than to see that it is empty.
        const isInside = inside.size > 0 && inside.has(way.ball)
        const least = isInside ? this.depthOf(way, placed.bars) : placed.leastDistance(way.start)
        if (least < way.free) way.free = least
        // Most balls are far from most sensors, or stay in one bar of a wide one, and this is all that happens then.
        if (isInside ? least > -Infinity : least > way.length + 2 * EDGE) continue
        for (const { what, time, at, speed, away } of crossings(
          (way.bends ??= this.bendsOf(way)),
          movingSensor(placed, lasts),
          isInside,
        )) {
          if (what === 'enter') inside.add(way.ball)
          else inside.delete(way.ball)
          found.push({ what, ball: way.ball, solid: id, speed: speed * M, after: before + time, place: at, away })
        }
      }
    }
  }

  /** Something may be at another place than before. */
  private lookAgain(): void {
    this.ways.forEach((way) => (way.free = 0))
    this.changes = this.solids.changes
  }

  /** A sensor that is removed or switched off forgets its balls without 'leave'. */
  forget(id: string): void {
    this.inside.delete(id)
  }

  forgetBall(ball: number): void {
    for (const balls of this.inside.values()) balls.delete(ball)
  }

  save(): SavedSensors {
    return [...this.inside].map(([id, balls]) => [id, [...balls]])
  }

  load(saved: SavedSensors): void {
    this.inside = new Map(saved.map(([id, balls]) => [id, new Set(balls)]))
    // Other sensors may be on now.
    this.lookAgain()
  }

  /** Fills `now`, and returns how many there are. */
  private measureWays(): number {
    const { ways: rows, wayNumbers } = this.world
    this.pieces++
    let count = 0
    for (let i = 0; i < wayNumbers; i += WAY_ROW) {
      const place = rows[i]!
      const x = rows[i + 2]! * (1 / M)
      const y = rows[i + 3]! * (1 / M)
      const z = rows[i + 4]! * (1 / M)
      const way = (this.ways[place] ??= new Way())
      const { end } = way
      if (way.piece !== this.pieces) {
        way.piece = this.pieces
        this.now[count++] = way
        const ball = this.balls.idAt(place)
        // The game has put the ball somewhere else, or it is another ball, which is in no sensor yet.
        if (way.ball !== ball || end[0] !== x || end[1] !== y || end[2] !== z) way.free = 0
        way.ball = ball
        way.size = way.length = 0
        way.bends = null
        way.start[0] = x
        way.start[1] = y
        way.start[2] = z
      } else way.length += solverLength(x - end[0], y - end[1], z - end[2])
      way.rows[way.size++] = i
      end[0] = x
      end[1] = y
      end[2] = z
    }
    return count
  }

  /**
   * How deep the start of this way is in a bar of a sensor that holds the whole way. A bar has no dent, so it holds a way if it holds all of its bends.
   * -Infinity says nothing: then the way must be searched. A ball is out at `2 * EDGE`, so no rounding of numbers counts here.
   */
  private depthOf(way: Way, bars: readonly DistanceTo[]): Mm {
    const bends = (way.bends ??= this.bendsOf(way))
    for (let n = 0; n < bars.length; n++) {
      const i = (way.bar + n) % bars.length
      const gap = bars[i]!
      let k = 0
      while (k < bends.length && gap(bends[k]!.at) <= EDGE) k++
      if (k < bends.length) continue
      way.bar = i
      return -gap(way.start)
    }
    return -Infinity
  }

  private bendsOf({ rows: own, size }: Way): Bend[] {
    const { ways: rows } = this.world
    const bends: Bend[] = []
    for (let k = 0; k < size; k++) {
      const i = own[k]!
      bends.push({ time: rows[i + 1]!, at: [rows[i + 2]! * (1 / M), rows[i + 3]! * (1 / M), rows[i + 4]! * (1 / M)] })
    }
    return bends
  }
}

/** A sensor that goes from q `start` to where it is now, with an even speed. */
function movingSensor(placed: PlacedSolid, lasts: Seconds): MovingSensor {
  const { start } = placed
  const { motion } = placed.solid
  const change = (placed.q - start) / lasts
  return {
    gap: (point: XYZ, time) => placed.gap(point, start + change * time),
    // One that moves changes the way that it sees, so it looks at all of its pieces.
    gapNear(point, reach) {
      return motion ? this.gap : placed.gapNear(point, reach)
    },
    stays: (isInside, from, to, gap) => !motion && placed.stays(isInside, from, to, gap),
    speedAt: (point) => {
      if (motion?.is === 'slide') return Math.abs(change)
      return motion?.is === 'turn' ? Math.abs(change) * RADIANS * awayFrom(point, motion.at, motion.axis ?? UP) : 0
    },
  }
}
