// Where does a ball go that grows? To the nearest place that is free, if it can go there straight with its old size.
import type { Mm, XYZ } from '../base/units.ts'
import type { DistanceTo } from './distance.ts'
import { cross, dot, lengthOf, minus, plus, times } from '../base/vectors.ts'

/** The ball goes at most so many times as far as its radius grows. */
const FARTHEST = 3
/** The search is as exact as this. */
const EXACT: Mm = 1e-6
/** So far apart are two places that tell the direction to a surface. */
const APART: Mm = 1e-4
/** Rounds from one start. Each one is much nearer to the end than the one before. */
const ROUNDS = 25
/** The 26 directions to the sides, edges, and corners of a cube. */
const SIDES = [-1, 0, 1]
const DIRECTIONS = SIDES.flatMap((x) => SIDES.flatMap((y) => SIDES.map((z): XYZ => [x, y, z])))
  .filter((way) => lengthOf(way) > 0)
  .map((way) => times(way, 1 / lengthOf(way)))
/** So far away from the ball the search starts again, as shares of the farthest way. */
const STARTS = [1 / 3, 2 / 3, 1]

/** One piece of a solid. On its way, the ball may not come nearer to it than `least`. */
interface Piece {
  readonly gap: DistanceTo
  readonly least: Mm
  /** Its last distance, and from where. */
  seen: { readonly at: XYZ; readonly gap: Mm }
}

/**
 * The distance to a piece, or Infinity if it is not less than `most`. A distance changes at most as much as the ball goes, so mostly the last one
 * says that already.
 */
function gapBelow(piece: Piece, point: XYZ, most: Mm): Mm {
  const { at, gap } = piece.seen
  if (gap - lengthOf(minus(point, at)) > most + EXACT) return Infinity
  piece.seen = { at: point, gap: piece.gap(point) }
  return piece.seen.gap
}

/** The ball may be on this side of a flat border: `way` from its old place, with way x normal >= least. */
interface Border {
  readonly normal: XYZ
  readonly least: Mm
}

/**
 * The nearest place around `at` where a ball of this radius is in nothing, or null. `from` is its radius until now, and `solids` are the distances
 * to the pieces of each solid, see distancesTo(). `near`: only what is deeper than this counts as inside.
 *
 * Seen from one place, each piece is behind a flat border. The nearest place that is on the right side of all borders gives better ones, until nothing
 * changes. That finds one of the places that are nearer than all around them, so the search starts from many sides. It does not look for a place whose
 * straight way only just passes an edge. That can hide the nearest one, mostly from a ball that gets twice as large or more.
 */
export function placeToGrow(at: XYZ, from: Mm, radius: Mm, near: Mm, solids: readonly (readonly DistanceTo[])[]): XYZ | null {
  const farthest = FARTHEST * (radius - from)
  const around = solids.flatMap((gaps): Piece[] => {
    // A ball that is in a solid already may come out of it, but not go deeper.
    const least = gaps.reduce((nearest, gap) => Math.min(nearest, gap(at)), from) - near
    return gaps
      .map((gap): Piece => ({ gap, least, seen: { at, gap: gap(at) } }))
      .filter(({ seen }) => seen.gap < radius + farthest)
  })
  const tightest = around.reduce((most, { least }) => Math.min(most, least), from)
  // Its middle is in a wall or almost on it, and nobody knows its side.
  if (tightest <= near) return null
  // Something round that both ends of such a piece of the way do not touch is at most `near` deep in between.
  const stride = Math.sqrt(8 * tightest * near)
  const free = (point: XYZ): Mm =>
    around.reduce((nearest, piece) => Math.min(nearest, gapBelow(piece, point, nearest)), Infinity) - radius
  const spare = (point: XYZ): Mm =>
    around.reduce((nearest, piece) => Math.min(nearest, gapBelow(piece, point, nearest + piece.least) - piece.least), Infinity)
  /** No place can be nearer than what is missing now. */
  const least = near - free(at)
  let best: XYZ | null = null
  let shortest = farthest + EXACT
  const look = (start: XYZ): void => {
    let place = start
    const borders = new Map<Piece, Border>()
    for (let round = 0; round < ROUNDS; round++) {
      for (const piece of around) {
        const room = gapBelow(piece, place, borders.has(piece) ? Infinity : shortest + radius) - radius
        if (room > shortest && !borders.has(piece)) continue
        const normal = awayFrom(piece.gap, place)
        if (normal) borders.set(piece, { normal, least: dot(normal, minus(place, at)) - room })
      }
      const way = shortestWay([...borders.values()])
      if (!way) return
      const next = plus(at, way)
      const moved = lengthOf(minus(next, place))
      place = next
      if (lengthOf(way) < shortest - EXACT && free(place) >= -EXACT && isClear(at, way, stride, spare)) {
        best = place
        shortest = lengthOf(way)
      }
      if (moved < EXACT) return
    }
  }
  look(at)
  for (const share of STARTS)
    for (const direction of DIRECTIONS) {
      if (shortest <= least) return best
      const way = times(direction, farthest * share)
      if (isClear(at, way, stride, spare)) look(plus(at, way))
    }
  return best
}

/** The direction in which the distance grows. Null where two sides are equally near, so that there is none. */
function awayFrom(piece: DistanceTo, [x, y, z]: XYZ): XYZ | null {
  const way: XYZ = [
    piece([x + APART, y, z]) - piece([x - APART, y, z]),
    piece([x, y + APART, z]) - piece([x, y - APART, z]),
    piece([x, y, z + APART]) - piece([x, y, z - APART]),
  ]
  const length = lengthOf(way)
  return length > APART ? times(way, 1 / length) : null
}

/** Can the ball go this way straight, with something to spare everywhere? */
function isClear(at: XYZ, way: XYZ, stride: Mm, spare: DistanceTo): boolean {
  const length = lengthOf(way)
  for (let gone = 0; ;) {
    const left = spare(plus(at, way, length > 0 ? gone / length : 0))
    if (left < 0) return false
    if (gone >= length) return true
    gone = Math.min(length, gone + Math.max(stride, left))
  }
}

/** The shortest way that no border forbids, or null. In space, at most three borders stop it. */
function shortestWay(borders: readonly Border[]): XYZ | null {
  const chosen: Border[] = []
  for (;;) {
    let best: XYZ | null = null
    const take = (way: XYZ): void => {
      if (best && lengthOf(way) >= lengthOf(best)) return
      if (chosen.every(({ normal, least }) => dot(normal, way) >= least - EXACT)) best = way
    }
    take([0, 0, 0])
    chosen.forEach((a, i) => {
      take(times(a.normal, a.least))
      chosen.slice(0, i).forEach((b, j) => {
        const along = cross(a.normal, b.normal)
        take(meetingOf(a, b, { normal: along, least: 0 }))
        for (const c of chosen.slice(0, j)) take(meetingOf(a, b, c))
      })
    })
    if (!best) return null
    const way: XYZ = best
    // Only the borders that matter are tried together, because the number of threes grows fast.
    const worst = borders.reduce<Border | null>(
      (most, one) => (missing(one, way) > (most ? missing(most, way) : EXACT) ? one : most),
      null,
    )
    if (!worst || chosen.includes(worst)) return way
    chosen.push(worst)
  }
}

const missing = ({ normal, least }: Border, way: XYZ): Mm => least - dot(normal, way)

/** Where three borders meet. Not a number if two of them are parallel, and then nobody takes it. */
function meetingOf(a: Border, b: Border, c: Border): XYZ {
  const [bc, ca, ab] = [cross(b.normal, c.normal), cross(c.normal, a.normal), cross(a.normal, b.normal)]
  const sum = plus(plus(times(bc, a.least), ca, b.least), ab, c.least)
  return times(sum, 1 / dot(a.normal, bc))
}
