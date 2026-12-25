// A shape that balls push: a ball with an outline. It never turns, so its outline never changes, and neither does the area around a wall
// or another shape where its middle may not be. That area is the outline of the wall, grown by the turned outline of the shape. So the
// search for a contact is the search of a point against one outline without dents.

/** Corners without a dent, against the clock. One is a point, two are a line. */
export interface Corners {
  readonly xs: readonly number[]
  readonly ys: readonly number[]
}

/** Seen from the middle of the shape. The body reaches `r` beyond the corners, and stands upright from height `low` to `high`. */
export interface Outline extends Corners {
  readonly r: number
  readonly low: number
  readonly high: number
  /** It slows down by this share of the gravity that presses it on the table. */
  readonly brake: number
  /** For balls that hit it. */
  readonly bounce: number
  /** As in Part. */
  readonly loss: number
  readonly friction: number
  /** Its own fence has the same owner. Nothing else can touch a fence. */
  owner: number
  /** Where its middle may not be: around parts and around other shapes. Made when it is needed first. Shapes with the same corners and heights share one. */
  readonly grown: WeakMap<object, Corners>
}

/** Result of toCorners(): the direction from the nearest place to the point, and this place. */
export const nearest = { nx: 0, ny: 0, x: 0, y: 0 }

/** The nearest place this close to the point has no direction. */
const TINY_SQUARED = 1e-28

/** Distance from the area between the corners to a point. Below 0 inside. */
export function toCorners({ xs, ys }: Corners, x: number, y: number): number {
  const count = xs.length
  let best = Infinity
  let deepest = -Infinity
  let sideX = 0
  let sideY = 1
  for (let i = 0; i < count; i++) {
    const next = i + 1 === count ? 0 : i + 1
    const ax = xs[i]!
    const ay = ys[i]!
    const wayX = xs[next]! - ax
    const wayY = ys[next]! - ay
    const px = x - ax
    const py = y - ay
    const squared = wayX * wayX + wayY * wayY
    let share = squared > 0 ? (px * wayX + py * wayY) / squared : 0
    share = share < 0 ? 0 : share > 1 ? 1 : share
    const dx = px - share * wayX
    const dy = py - share * wayY
    const away = dx * dx + dy * dy
    if (away < best) {
      best = away
      nearest.nx = dx
      nearest.ny = dy
      nearest.x = ax + share * wayX
      nearest.y = ay + share * wayY
    }
    if (count < 3) continue
    const length = Math.sqrt(squared)
    const outside = (px * wayY - py * wayX) / length
    if (outside <= deepest) continue
    deepest = outside
    sideX = wayY / length
    sideY = -wayX / length
  }
  if (count < 3) deepest = 0
  if ((count > 2 && deepest <= 0) || best < TINY_SQUARED) {
    nearest.nx = sideX
    nearest.ny = sideY
    return deepest
  }
  const d = Math.sqrt(best)
  nearest.nx /= d
  nearest.ny /= d
  return d
}

/** Turns smaller than this, in square meters, are rounding. */
const STRAIGHT = 1e-13

/** The outline around these points. */
function hullOf(points: readonly (readonly [x: number, y: number])[]): Corners {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: typeof sorted): typeof sorted => {
    const kept: typeof sorted = []
    for (const point of list) {
      while (kept.length > 1 && turnAt(kept[kept.length - 2]!, kept[kept.length - 1]!, point) <= STRAIGHT) kept.pop()
      kept.push(point)
    }
    kept.pop()
    return kept
  }
  const hull = sorted.length < 2 ? sorted : [...half(sorted), ...half(sorted.reverse())]
  return { xs: hull.map(([x]) => x), ys: hull.map(([, y]) => y) }
}

type Point = readonly [x: number, y: number]
const turnAt = (a: Point, b: Point, c: Point): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

/** Where the middle of the shape may not be, seen from the place of the corners. `key` is what they belong to, and they never change. */
export function grownBy(shape: Outline, key: object, corners: () => Corners): Corners {
  let grown = shape.grown.get(key)
  if (!grown) {
    const { xs, ys } = corners()
    grown = hullOf(xs.flatMap((x, i) => shape.xs.map((own, k): Point => [x - own, ys[i]! - shape.ys[k]!])))
    shape.grown.set(key, grown)
  }
  return grown
}

/** Is what grows around one of them right for the other one, too? To the last bit, or a game would depend on what was put before. */
export function growsLike(a: Outline, b: Outline): boolean {
  const isSame = (one: readonly number[], other: readonly number[]): boolean =>
    one.length === other.length && one.every((side, i) => Object.is(side, other[i]))
  return a.low === b.low && a.high === b.high && isSame(a.xs, b.xs) && isSame(a.ys, b.ys)
}

/** Corners this much farther back than the first one still touch, because the side is flat. */
const FLAT = 1e-7

/** Result of touchedPiece(): how far out the farthest corners are, and from where to where they reach along the side. */
export const piece = { level: 0, from: 0, to: 0 }

/** The side of the corners at (x, y) that looks into the direction (nx, ny). */
export function touchedPiece({ xs, ys }: Corners, x: number, y: number, nx: number, ny: number): void {
  let level = -Infinity
  for (let i = 0; i < xs.length; i++) level = Math.max(level, (xs[i]! + x) * nx + (ys[i]! + y) * ny)
  piece.level = level
  piece.from = Infinity
  piece.to = -Infinity
  for (let i = 0; i < xs.length; i++) {
    const px = xs[i]! + x
    const py = ys[i]! + y
    if (px * nx + py * ny < level - FLAT) continue
    const along = py * nx - px * ny
    piece.from = Math.min(piece.from, along)
    piece.to = Math.max(piece.to, along)
  }
}

/** The outline around these points, for a shape that never changes. */
export const cornersOf = (points: readonly Point[]): Corners => hullOf(points)
