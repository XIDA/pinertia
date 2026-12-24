// What the search for the next meeting of two balls remembers. next-event.ts uses it.
// A time stays as it was calculated until one of the two changes. Calculated again from a later place, it would round differently.
// See B. D. Lubachevsky, "How to simulate billiards and similar systems", 1991.
import { FAR } from './constants.ts'

/** What a body is for the others. */
export const GONE = 0
export const FREE = 1
export const KEPT = 2
const UNKNOWN = -1

export class Meetings {
  /** For each place, the times with all lower places. So a new place adds a row, and no other row moves. */
  private readonly times: Float64Array[] = []
  /** For each place, what its body was at the last search. */
  readonly kinds: number[] = []
  /** For each place, where in `there` the body stands that it meets first, of those before it. -1: it meets none of them. */
  readonly firsts: number[] = []
  /** Where in `there` the bodies stand that have changed since the last search. Only the first ones count, see next-event.ts. */
  readonly changed: number[] = []

  /** For so many balls. It remembers nothing yet. */
  constructor(count = 0) {
    this.makeRoom(count)
  }

  /** There are more balls now. What it knows of the others stays. */
  makeRoom(count: number): void {
    for (let place = this.times.length; place < count; place++) {
      this.times.push(new Float64Array(place).fill(FAR))
      this.kinds.push(UNKNOWN)
      this.firsts.push(-1)
      this.changed.push(-1)
    }
  }

  /** When these two meet, on the clock of the step. FAR: never. */
  timeOf(one: number, other: number): number {
    return one > other ? this.times[one]![other]! : this.times[other]![one]!
  }

  setTime(one: number, other: number, time: number): void {
    if (one > other) this.times[one]![other] = time
    else this.times[other]![one] = time
  }
}
