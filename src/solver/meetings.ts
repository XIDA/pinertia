// What the search for the next meeting of two balls remembers. next-event.ts uses it.
// A time stays as it was calculated until one of the two changes. Calculated again from a later place, it would round differently.
// See B. D. Lubachevsky, "How to simulate billiards and similar systems", 1991.

/** A ball, or a shape with its heights. */
interface Body {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly vx: number
  readonly vy: number
  readonly vz: number
  readonly radius: number
  readonly held: boolean
  readonly outline: { readonly low: number; readonly high: number } | null
}

/** What a body is for the others. */
export const GONE = 0
export const FREE = 1
export const KEPT = 2
const UNKNOWN = -1

/** Numbers of one box: lowest x, y, z, and highest x, y, z. */
const BOX = 6
/** In meters, and the same share of the way: far more than rounding can move a time. */
const ROOM = 1e-6

export class Meetings {
  /** For each place, what its body was at the last search. */
  readonly kinds: number[] = []
  /** For each place, 1 while its body has changed since the last search, and the list of these places. Only the first ones of the list count. */
  readonly isChanged: number[] = []
  readonly changed: number[] = []
  /** For each place, the box that its body does not leave in this step, if nothing hits it. */
  private readonly boxes: number[] = []
  /** The places of all that are there, from left to right after sort(). */
  readonly order: number[] = []
  /** Does `order` have all that are there? If not, sort() lists them again. `isListed` is only its help: 1 for each place that it still has to list. */
  hasAll = false
  private readonly isListed: number[] = []

  /** All pairs that meet in this step if nothing else happens: the higher place, the lower place, and the time on the clock of the step. */
  readonly higher: number[] = []
  readonly lower: number[] = []
  readonly times: number[] = []
  pairs = 0

  /** For so many balls. It remembers nothing yet. */
  constructor(count = 0) {
    this.makeRoom(count)
  }

  /** There are more balls now. What it knows of the others stays. */
  makeRoom(count: number): void {
    for (let place = this.kinds.length; place < count; place++) {
      this.kinds.push(UNKNOWN)
      this.isChanged.push(0)
      this.isListed.push(0)
      this.changed.push(-1)
      for (let i = 0; i < BOX; i++) this.boxes.push(0.5)
    }
  }

  widest = -1
  /** Move only this key. All others are still in order. */
  move(place: number): void {
    const { boxes, order } = this
    const x = boxes[BOX * place]!
    this.widest = Math.max(this.widest, boxes[BOX * place + 3]! - x)
    let i = order.indexOf(place)
    for (; i && boxes[BOX * order[i - 1]!]! > x; i--) order[i] = order[i - 1]!
    for (; i + 1 < order.length && boxes[BOX * order[i + 1]!]! < x; i++) order[i] = order[i + 1]!
    order[i] = place
  }

  from(place: number): number {
    const { order, boxes } = this
    const x = boxes[BOX * place]!
    let i = order.indexOf(place)
    while (i && x - boxes[BOX * order[i - 1]!]! <= this.widest) i--
    return i
  }

  /** Where the body in this place can be in the next `time` seconds. */
  setBox(place: number, ball: Body, time: number): void {
    const { boxes } = this
    const lasts = ball.held ? 0 : time
    const wayX = ball.vx * lasts
    const wayY = ball.vy * lasts
    const wayZ = ball.vz * lasts
    const room = ROOM * (1 + Math.abs(wayX) + Math.abs(wayY) + Math.abs(wayZ))
    const reach = ball.radius + room
    const at = BOX * place
    boxes[at] = ball.x + Math.min(0, wayX) - reach
    boxes[at + 1] = ball.y + Math.min(0, wayY) - reach
    boxes[at + 2] = ball.outline ? ball.outline.low - room : ball.z + Math.min(0, wayZ) - reach
    boxes[at + 3] = ball.x + Math.max(0, wayX) + reach
    boxes[at + 4] = ball.y + Math.max(0, wayY) + reach
    boxes[at + 5] = ball.outline ? ball.outline.high + room : ball.z + Math.max(0, wayZ) + reach
  }

  /** Those that stay keep their order, because to sort all of them anew takes long. */
  private list(there: readonly number[]): void {
    const { order, isListed } = this
    for (const place of there) isListed[place] = 1
    let kept = 0
    for (const place of order) {
      if (isListed[place] === 0) continue
      isListed[place] = 0
      order[kept++] = place
    }
    order.length = kept
    for (const place of there) {
      if (isListed[place] === 0) continue
      isListed[place] = 0
      order.push(place)
    }
    this.hasAll = true
  }

  /** Sorts all that are there by the left sides of their boxes. They hardly change, so each one only goes a few places. */
  sort(there: readonly number[]): void {
    if (!this.hasAll) this.list(there)
    const { order, boxes } = this
    for (let i = 1; i < order.length; i++) {
      const place = order[i]!
      const left = boxes[BOX * place]!
      let to = i
      for (; to > 0 && boxes[BOX * order[to - 1]!]! > left; to--) order[to] = order[to - 1]!
      order[to] = place
    }
    this.widest = 0
    for (let i = 0; i < order.length; i++) {
      const p = order[i]!
      this.widest = Math.max(this.widest, boxes[BOX * p + 3]! - boxes[BOX * p]!)
    }
  }

  /** Does the box of `other` begin right of the box of `one`? */
  isRightOf(one: number, other: number): boolean {
    return this.boxes[BOX * other]! > this.boxes[BOX * one + 3]!
  }

  /** Then they cannot meet in this step. */
  areApart(one: number, other: number): boolean {
    const { boxes } = this
    const a = BOX * one
    const b = BOX * other
    return (
      boxes[a + 1]! > boxes[b + 4]! ||
      boxes[b + 1]! > boxes[a + 4]! ||
      boxes[a]! > boxes[b + 3]! ||
      boxes[b]! > boxes[a + 3]! ||
      boxes[a + 2]! > boxes[b + 5]! ||
      boxes[b + 2]! > boxes[a + 5]!
    )
  }

  add(higher: number, lower: number, time: number): void {
    this.higher[this.pairs] = higher
    this.lower[this.pairs] = lower
    this.times[this.pairs++] = time
  }

  /** Forgets all pairs of the bodies that have changed. */
  dropChanged(): void {
    const { higher, lower, times, isChanged } = this
    let kept = 0
    for (let i = 0; i < this.pairs; i++) {
      if (isChanged[higher[i]!]! + isChanged[lower[i]!]! > 0) continue
      higher[kept] = higher[i]!
      lower[kept] = lower[i]!
      times[kept++] = times[i]!
    }
    this.pairs = kept
  }

  /** Does pair i come before pair k? Of equal times, the pair with the lower `higher` one wins, and then the one with the lower `lower` one. */
  isBefore(i: number, k: number): boolean {
    const { higher, lower, times } = this
    if (times[i] !== times[k]) return times[i]! < times[k]!
    return higher[i] === higher[k] ? lower[i]! < lower[k]! : higher[i]! < higher[k]!
  }
}
