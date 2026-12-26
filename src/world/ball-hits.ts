// The hits between two balls of one step, for the game: each pair once, with its fastest hit, and nothing for balls that only touch.
import type { BallHit } from '../base/api.ts'
import type { Mm, Seconds, XYZ } from '../base/units.ts'
import type { Balls } from './balls.ts'
import { EmptyList } from '../base/empty-list.ts'
import { lengthOf, plus, times } from '../base/vectors.ts'

export class BallHits {
  private readonly balls: Balls
  private readonly touching: Mm
  private readonly none = new EmptyList()
  /** By pair, because a pile has very many of them in one step. */
  private readonly found = new Map<string, BallHit>()

  constructor(balls: Balls, touching: Mm) {
    this.balls = balls
    this.touching = touching
  }

  start(): void {
    if (this.found.size > 0) this.found.clear()
  }

  /** Two places of the solver met with this speed. `away` points from the second one to the first. */
  add(first: number, second: number, speed: number, at: Seconds, away: XYZ): void {
    const [a, b] = [this.balls.idAt(first), this.balls.idAt(second)]
    const pair = pairOf(a, b)
    const known = this.found.get(pair)
    if (known && !(speed > known.speed)) return
    const { x, y, z, radius } = this.balls.at(first)
    const place = plus([x, y, z], away, -radius)
    // A new ball takes the place of one that is gone, so the second place can have the smaller id.
    const isFirst = a < b
    const [ball, other] = isFirst ? [a, b] : [b, a]
    this.found.set(pair, { what: 'ballHit', ball, other, speed, after: at, place, away: isFirst ? away : times(away, -1) })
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

  finish(jammedBefore: readonly string[]): readonly BallHit[] {
    if (this.found.size === 0) return this.none.get()
    const jammedNow = this.balls.jammed()
    const isNew = ({ ball, other }: BallHit): boolean =>
      !(jammedBefore.includes(pairOf(ball, other)) && (jammedNow.includes(ball) || jammedNow.includes(other)))
    return [...this.found.values()].filter(isNew).sort((a, b) => a.after - b.after || a.ball - b.ball || a.other - b.other)
  }
}

const pairOf = (one: number, other: number): string => `${Math.min(one, other)}+${Math.max(one, other)}`
