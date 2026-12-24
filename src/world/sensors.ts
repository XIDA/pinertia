// The sensors of a running world: which balls are inside of them, and what the last piece of a step has changed.
import type { Hit } from '../base/api.ts'
import type { Seconds, XYZ } from '../base/units.ts'
import type { Balls } from './balls.ts'
import { crossings, EDGE, type Bend, type MovingSensor } from './crossings.ts'
import { isGround } from './geometry.ts'
import type { PlacedSolid, Solids } from './solids.ts'
import { WAY_ROW } from '../solver/ways.ts'
import type { SolverWorld } from '../solver/world.ts'
import { lengthOf, minus } from '../base/vectors.ts'

const M = 0.001
import { RADIANS } from '../base/math.ts'

/** The way of one ball in one piece of a step. */
interface Way {
  readonly ball: number
  readonly bends: Bend[]
  /** In mm. */ length: number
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
    const ways = this.waysOfBalls()
    for (let i = 0; i < this.watched.length; i++) {
      const placed = this.watched[i]!
      const q = this.starts[i]!
      const { id } = placed.solid
      let inside = this.inside.get(id)
      if (!inside) this.inside.set(id, (inside = new Set()))
      for (const way of ways) {
        const isInside = inside.has(way.ball)
        // Most balls are far from most sensors, and this is all that happens then.
        if (!isInside && placed.isFar(way.bends[0]!.at, way.length + 2 * EDGE)) continue
        for (const { what, time, at, speed, away } of crossings(way.bends, movingSensor(placed, q, lasts), isInside)) {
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

  private waysOfBalls(): Way[] {
    const ways: Way[] = []
    const rows = this.world.ways
    for (let i = 0; i < rows.length; i += WAY_ROW) {
      const ball = this.balls.idAt(rows[i]!)
      const bend: Bend = { time: rows[i + 1]!, at: [rows[i + 2]! * (1 / M), rows[i + 3]! * (1 / M), rows[i + 4]! * (1 / M)] }
      const way = ways.find((other) => other.ball === ball)
      if (!way) {
        ways.push({ ball, bends: [bend], length: 0 })
        continue
      }
      way.length += lengthOf(minus(bend.at, way.bends.at(-1)!.at))
      way.bends.push(bend)
    }
    return ways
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
