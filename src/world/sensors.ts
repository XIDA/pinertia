// The sensors of a running world: which balls are inside of them, and what the last piece of a step has changed.
import type { Hit } from '../base/api.ts'
import type { Seconds, XYZ } from '../base/units.ts'
import type { Balls } from './balls.ts'
import { crossings, EDGE, type Bend, type MovingSensor } from './crossings.ts'
import { isGround } from './geometry.ts'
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
}
/** Names of the sensors, and the ids of the balls inside. */
export type SavedSensors = [string, number[]][]

export class Sensors {
  private readonly world: SolverWorld
  private readonly solids: Solids
  private readonly balls: Balls
  private inside = new Map<string, Set<number>>()
  /** Every sensor that is on, and where each one was when the piece began. */
  private readonly watched: PlacedSolid[] = []
  private readonly starts: number[] = []
  /** Used again in each piece, because most balls are far from every sensor. Only the first ones count. */
  private readonly ways: Way[] = []

  constructor(world: SolverWorld, solids: Solids, balls: Balls) {
    this.world = world
    this.solids = solids
    this.balls = balls
    world.recordWays = true
  }

  /** Before each piece of a step. */
  start(): void {
    this.watched.length = this.starts.length = 0
    for (const placed of this.solids.all) {
      if (!placed.solid.sensor || !placed.on || isGround(placed.solid)) continue
      this.watched.push(placed)
      this.starts.push(placed.q)
    }
  }

  /** After a piece that lasted so long. `before` is the time in this step before it. Adds what happened to `hits`. */
  finish(before: Seconds, lasts: Seconds, hits: Hit[]): void {
    if (this.watched.length === 0) return
    const ways = this.measureWays()
    for (let i = 0; i < this.watched.length; i++) {
      const placed = this.watched[i]!
      const q = this.starts[i]!
      const { id } = placed.solid
      let inside = this.inside.get(id)
      if (!inside) this.inside.set(id, (inside = new Set()))
      for (let k = 0; k < ways; k++) {
        const way = this.ways[k]!
        const isInside = inside.has(way.ball)
        // Most balls are far from most sensors, and this is all that happens then.
        if (!isInside && placed.isFar(way.start, way.length + 2 * EDGE)) continue
        for (const { what, time, at, speed, away } of crossings(this.bendsOf(way), movingSensor(placed, q, lasts), isInside)) {
          if (what === 'enter') inside.add(way.ball)
          else inside.delete(way.ball)
          hits.push({ what, ball: way.ball, solid: id, speed: speed * M, at: before + time, place: at, away, passed: false }) // prettier-ignore
        }
      }
    }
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
function movingSensor(placed: PlacedSolid, start: number, lasts: Seconds): MovingSensor {
  const { motion } = placed.solid
  const change = (placed.q - start) / lasts
  return {
    gap: (point: XYZ, time) => placed.gap(point, start + change * time),
    speedAt: (point) => {
      if (!motion || change === 0) return 0
      return motion.is === 'slide' ? Math.abs(change) : Math.abs(change) * RADIANS * lengthOf(minus(point, motion.at))
    },
  }
}
