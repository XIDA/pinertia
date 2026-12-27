// At the moment of a contact with a part, a shape stands in as a small ball without spin at the place that touches. So everything that
// works for balls works for shapes: bounce, curves, flippers that give way, the joint solve.

import { distanceNow } from './moving.ts'
import { bar, barNow, keepsWay, levelWith, pieceOfTriangle } from './obstacle.ts'
import { grownBy, nearest, piece, toCorners, touchedPiece, type Corners, type Outline } from './outline.ts'
import { away, FIRST_END, middleOf, MIDDLE, toBody } from './shape-time.ts'
import { surface } from './shapes.ts'
import { no } from '../base/errors.ts'
import type { Ball, Part, SolverWorld } from './world.ts'

/** Where the shape really is, while it stands in. */
const real = { x: 0, y: 0, z: 0, radius: 0 }
/** Of a part whose own distance does not fit, because a shape sees only a piece of it. */
const seen = { nx: 0, ny: 0, gap: 0 }
/** What a shape touches is found by the direction `nearest`, and lies in the middle of the shared piece of both sides. */
const place = { x: 0, y: 0 }

/** Can this shape touch the part with this corner? Only a save can say something else. */
export function canTouchWith(world: SolverWorld, part: Part, { xs }: Outline, corner: number): boolean {
  const isBar = part.kind === 'flipper'
  if (corner === MIDDLE) return !isBar || keepsWay(world, part)
  return xs[corner] !== undefined || (isBar && (corner === FIRST_END || corner === FIRST_END - 1))
}

/** Nothing happens to a real ball. Undo it with standBack() before anything else moves or searches. */
export function standAt(world: SolverWorld, ball: Ball, part: Part, corner: number): void {
  const shape = ball.outline
  if (!shape) return
  const { x, y } = ball
  if (part.kind === 'triangle') {
    const corners = pieceOfTriangle(part, shape)
    seen.gap =
      toCorners(
        grownBy(shape, part, () => corners),
        x,
        y,
      ) - shape.r
    seen.nx = nearest.nx
    seen.ny = nearest.ny
    middleOfTouch(shape, x, y, corners, 0, 0)
    return stand(ball, place.x, place.y, levelWith(shape, shape.low, shape.high))
  }
  if (part.kind === 'cylinder') {
    const mover = part.mover < 0 ? null : world.movers[part.mover]!
    const { x: ox, y: oy, z: oz } = mover ? middleOf(mover, part) : { x: part.ox, y: part.oy, z: part.oz }
    const level = levelWith(shape, oz + part.low, oz + part.high)
    if (corner >= 0) return stand(ball, x + shape.xs[corner]!, y + shape.ys[corner]!, level)
    toCorners(shape, ox - x, oy - y)
    return stand(ball, x + nearest.x, y + nearest.y, level)
  }
  barNow(world, part)
  const level = levelWith(shape, bar.low, bar.high)
  if (corner <= FIRST_END) {
    const end = FIRST_END - corner
    toCorners(shape, bar.x + end * bar.wayX - x, bar.y + end * bar.wayY - y)
    return stand(ball, x + nearest.x, y + nearest.y, level)
  }
  if (corner >= 0) return stand(ball, x + shape.xs[corner]!, y + shape.ys[corner]!, level)
  const line = { xs: [0, bar.wayX], ys: [0, bar.wayY] }
  if (!keepsWay(world, part))
    no(
      'lost-number',
      'A touch of a pushed solid',
      'nobody knows with which corner it touches a turning part',
      'report it with a save from before this step: this is a fault of the engine',
    )
  toCorners(
    grownBy(shape, part, () => line),
    x - bar.x,
    y - bar.y,
  )
  middleOfTouch(shape, x, y, line, bar.x, bar.y)
  stand(ball, place.x, place.y, level)
}

function stand(ball: Ball, x: number, y: number, z: number): void {
  real.x = ball.x
  real.y = ball.y
  real.z = ball.z
  real.radius = ball.radius
  ball.x = x
  ball.y = y
  // Without a height where both are, they do not touch, and the gap to the top or bottom says so.
  ball.z = Number.isNaN(z) ? ball.z : z
  ball.radius = ball.outline!.r
}

export function standBack(ball: Ball): void {
  if (!ball.outline) return
  ball.x = real.x
  ball.y = real.y
  ball.z = real.z
  ball.radius = real.radius
}

/** Room between the part and a ball, or for a shape that stands in at this part. Sets `surface`. */
export function gapThere(world: SolverWorld, part: Part, ball: Ball): number {
  if (!ball.outline || part.kind !== 'triangle') return distanceNow(world, part, ball.x, ball.y, ball.z) - ball.radius
  surface.nx = seen.nx
  surface.ny = seen.ny
  surface.nz = 0
  surface.onPart = true
  surface.nest = 0
  surface.isWholeRim = false
  return seen.gap
}

/** The same without standing in before. */
export function gapToPart(world: SolverWorld, part: Part, ball: Ball, corner: number): number {
  if (!ball.outline) return distanceNow(world, part, ball.x, ball.y, ball.z) - ball.radius
  standAt(world, ball, part, corner)
  const gap = gapThere(world, part, ball)
  standBack(ball)
  return gap
}

/** Sets `place` to the middle of the piece along which the sides of both touch, on the edge of the shape. `nearest` points to the shape. */
function middleOfTouch(shape: Corners, x: number, y: number, other: Corners, otherX: number, otherY: number): void {
  const { nx, ny } = nearest
  touchedPiece(other, otherX, otherY, nx, ny)
  // Seen from the other side, `along` counts backward.
  const [from, to] = [piece.from, piece.to]
  touchedPiece(shape, x, y, -nx, -ny)
  const along = (Math.max(from, -piece.to) + Math.min(to, -piece.from)) / 2
  place.x = -piece.level * nx - along * ny
  place.y = -piece.level * ny + along * nx
}

/** Result of meet(): the direction from the second to the first one, and where they touch. */
export const meeting = { nx: 0, ny: 0, nz: 0, x: 0, y: 0, z: 0 }

/** The gap between two of them, at least one of them a shape. Sets `meeting`. */
export function meet(a: Ball, b: Ball): number {
  if (!a.outline) {
    const gap = meet(b, a)
    meeting.nx = -meeting.nx
    meeting.ny = -meeting.ny
    meeting.nz = -meeting.nz
    return gap
  }
  if (!b.outline) {
    const gap = toBody(a, b.x, b.y, b.z) - b.radius
    const { nx, ny, nz } = away
    meeting.nx = -nx
    meeting.ny = -ny
    meeting.nz = -nz
    meeting.x = b.x - nx * b.radius
    meeting.y = b.y - ny * b.radius
    meeting.z = b.z - nz * b.radius
    return gap
  }
  const [shape, other] = [a.outline, b.outline]
  const gap =
    toCorners(
      grownBy(shape, other.grown, () => other),
      a.x - b.x,
      a.y - b.y,
    ) -
    shape.r -
    other.r
  const { nx, ny } = nearest
  middleOfTouch(shape, a.x, a.y, other, b.x, b.y)
  meeting.nx = nx
  meeting.ny = ny
  meeting.nz = 0
  meeting.x = place.x - nx * shape.r
  meeting.y = place.y - ny * shape.r
  meeting.z = levelWith(shape, other.low, other.high)
  // One above the other does not touch.
  return Number.isNaN(meeting.z) ? Infinity : gap
}
