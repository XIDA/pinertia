// The hits between two balls of one step, for the game: each pair once, with its fastest hit, and nothing for balls that only touch.
import type { BallHit } from '../base/api.ts'
import type { Mm, Seconds, XYZ } from '../base/units.ts'
import type { Balls } from './balls.ts'
import { lengthOf, plus } from '../base/vectors.ts'

/** The same list for each step without a hit, so that most steps make no garbage. Every world gives it away, so nobody may fill it. */
const NONE: readonly BallHit[] = Object.freeze([])

export class BallHits {
  private readonly balls: Balls
  private readonly touching: Mm
  private found: readonly BallHit[] = NONE

  constructor(balls: Balls, touching: Mm) {
    this.balls = balls
    this.touching = touching
  }

  start(): void {
    this.found = NONE
  }

  /** Two places of the solver met with this speed. `away` points from the second one to the first. */
  add(first: number, second: number, speed: number, at: Seconds, away: XYZ): void {
    const [a, b] = [this.balls.at(first), this.balls.at(second)]
    const place = plus([a.x, a.y, a.z], away, -a.radius)
    const hit = { ball: Math.min(a.id, b.id), other: Math.max(a.id, b.id), speed, at, place }
    const same = this.found.findIndex(({ ball, other }) => ball === hit.ball && other === hit.other)
    if (same < 0) this.found = [...this.found, hit]
    else if (speed > this.found[same]!.speed) this.found = this.found.map((old, i) => (i === same ? hit : old))
  }

  /** The pairs that touch now and of which one ball is squeezed. If it still is after the step, they met nothing new. */
  jammedPairs(jammed: readonly number[]): readonly string[] {
    return jammed.flatMap((id) => {
      const { x, y, z, radius } = this.balls.get(id)
      const near = this.balls.seen.filter(
        (other) => lengthOf([other.x - x, other.y - y, other.z - z]) - radius - other.radius < this.touching,
      )
      return near.map((other) => pairOf(id, other.id))
    })
  }

  finish(jammedBefore: readonly string[], jammedNow: readonly number[]): readonly BallHit[] {
    if (this.found.length === 0) return NONE
    const isNew = ({ ball, other }: BallHit): boolean =>
      !(jammedBefore.includes(pairOf(ball, other)) && (jammedNow.includes(ball) || jammedNow.includes(other)))
    return this.found.filter(isNew).sort((a, b) => a.at - b.at || a.ball - b.ball || a.other - b.other)
  }
}

const pairOf = (one: number, other: number): string => `${Math.min(one, other)}+${Math.max(one, other)}`
