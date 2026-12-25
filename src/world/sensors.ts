// The sensors of a running world: which balls are inside of them, and what the last piece of a step has changed.
import type { Crossing } from '../base/api.ts'
import type { Seconds, XYZ } from '../base/units.ts'
import type { Balls } from './balls.ts'
import { crossings, EDGE, type Bend, type MovingSensor } from './crossings.ts'
import type { PlacedSolid, Solids } from './solids.ts'
import { lengthOf as solverLength } from '../solver/math.ts'
import { WAY_ROW } from '../solver/ways.ts'
import type { SolverWorld } from '../solver/world.ts'
import { lengthOf, minus } from '../base/vectors.ts'

const M = 0.001
import { RADIANS } from '../base/math.ts'

/** The way of one ball in one piece of a step, in mm. */
class Way {
  /** Its place in the solver, and its id. */
  place = -1
  ball = -1
  readonly start: [x: number, y: number, z: number] = [0.5, 0.5, 0.5]
  readonly end: [x: number, y: number, z: number] = [0.5, 0.5, 0.5]
  length = 0
  /** Until the ball has gone so far from its start, it cannot be at any sensor. 0: nobody knows. */
  free = 0
  /** So this piece is too short to reach one. */
  isFar = false
}
/** Names of the sensors, and the ids of the balls inside. */
export type SavedSensors = [string, number[]][]

export class Sensors {
  private readonly world: SolverWorld
  private readonly solids: Solids
  private readonly balls: Balls
  private inside = new Map<string, Set<number>>()
  /** Used again in each piece, because most balls are far from every sensor. Only the first ones count. */
  private readonly ways: Way[] = []
  /** `free` of all ways is right for this value of `solids.changes`. */
  private changes = -1

  constructor(world: SolverWorld, solids: Solids, balls: Balls) {
    this.world = world
    this.solids = solids
    this.balls = balls
    world.recordWays = true
  }

  /** Before each piece of a step. */
  start(): void {
    for (const placed of this.solids.sensors) placed.start = placed.q
  }

  /** After a piece that lasted so long. `before` is the time in this step before it. Adds what happened to `found`. */
  finish(before: Seconds, lasts: Seconds, found: Crossing[]): void {
    if (this.solids.sensors.length === 0) return
    if (this.changes !== this.solids.changes) this.lookAgain()
    const ways = this.measureWays()
    let far = 0
    for (let k = 0; k < ways; k++) {
      const way = this.ways[k]!
      way.isFar = way.free > way.length + 2 * EDGE
      if (way.isFar) far++
      else way.free = Infinity
    }
    if (far === 0 || far < ways) this.lookAtSensors(ways, before, lasts, found)
    for (let k = 0; k < ways; k++) this.ways[k]!.free -= this.ways[k]!.length
  }

  private lookAtSensors(ways: number, before: Seconds, lasts: Seconds, found: Crossing[]): void {
    for (const placed of this.solids.sensors) {
      if (!placed.on) continue
      const { id } = placed.solid
      let inside = this.inside.get(id)
      if (!inside) this.inside.set(id, (inside = new Set()))
      for (let k = 0; k < ways; k++) {
        const way = this.ways[k]!
        if (way.isFar) continue
        const isInside = inside.has(way.ball)
        const least = isInside ? 0 : placed.leastDistance(way.start)
        if (least < way.free) way.free = least
        // Most balls are far from most sensors, and this is all that happens then.
        if (least > way.length + 2 * EDGE) continue
        for (const { what, time, at, speed, away } of crossings(this.bendsOf(way), movingSensor(placed, lasts), isInside)) {
          if (what === 'enter') inside.add(way.ball)
          else inside.delete(way.ball)
          found.push({ what, ball: way.ball, solid: id, speed: speed * M, after: before + time, place: at, away })
        }
      }
    }
  }

  /** Something may be at another place than before. */
  private lookAgain(): void {
    for (const way of this.ways) way.free = 0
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

  /** Fills `ways`, and returns how many there are. */
  private measureWays(): number {
    const { ways: rows, wayNumbers } = this.world
    let count = 0
    for (let i = 0; i < wayNumbers; i += WAY_ROW) {
      const place = rows[i]!
      const x = rows[i + 2]! * (1 / M)
      const y = rows[i + 3]! * (1 / M)
      const z = rows[i + 4]! * (1 / M)
      let k = 0
      while (k < count && this.ways[k]!.place !== place) k++
      const way = (this.ways[k] ??= new Way())
      if (k === count) {
        count++
        // The game has put the ball somewhere else, or it is another ball.
        if (way.end[0] !== x || way.end[1] !== y || way.end[2] !== z) way.free = 0
        way.place = place
        way.ball = this.balls.idAt(place)
        way.length = 0
        way.start[0] = x
        way.start[1] = y
        way.start[2] = z
      } else way.length += solverLength(x - way.end[0], y - way.end[1], z - way.end[2])
      way.end[0] = x
      way.end[1] = y
      way.end[2] = z
    }
    return count
  }

  private bendsOf({ place }: Way): Bend[] {
    const { ways: rows, wayNumbers } = this.world
    const bends: Bend[] = []
    for (let i = 0; i < wayNumbers; i += WAY_ROW)
      if (rows[i] === place)
        bends.push({ time: rows[i + 1]!, at: [rows[i + 2]! * (1 / M), rows[i + 3]! * (1 / M), rows[i + 4]! * (1 / M)] })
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
      if (!motion || change === 0) return 0
      return motion.is === 'slide' ? Math.abs(change) : Math.abs(change) * RADIANS * lengthOf(minus(point, motion.at))
    },
  }
}
