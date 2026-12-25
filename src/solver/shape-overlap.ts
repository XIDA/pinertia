// Is a shape in a part now? Only for the moments when something appears: a solid is put, a solid is switched on, a shape comes back.

import { FAR } from './constants.ts'
import { gapNow } from './moving.ts'
import { bar, barNow, levelWith, pieceOfTriangle, staysLevel } from './obstacle.ts'
import { cornersOf, grownBy, toCorners, type Outline } from './outline.ts'
import { isInSweep, middleOf } from './shape-time.ts'
import type { Ball, Mover, Part, SolverWorld } from './world.ts'

/** Room between them, below 0 if they overlap. FAR for a part that no shape can touch. */
export function roomBetween(world: SolverWorld, ball: Ball, part: Part): number {
  const shape = ball.outline!
  const mover = part.mover < 0 ? null : world.movers[part.mover]!
  if (part.halfAngle > 0 || (mover && !staysLevel(mover))) return FAR
  if (part.kind === 'flipper') return roomToBar(world, ball, shape, part)
  // The outer side of an arc speaks for its inner side, too.
  if (part.kind === 'cylinder') return part.side === 'outside' ? roomToArc(ball, shape, part, mover) : FAR
  if (part.kind !== 'triangle' || mover) return FAR
  const grown = grownBy(shape, part, () => pieceOfTriangle(part, shape))
  return grown.xs.length ? toCorners(grown, ball.x, ball.y) - shape.r : FAR
}

function roomToBar(world: SolverWorld, ball: Ball, shape: Outline, part: Part): number {
  barNow(world, part)
  const level = levelWith(shape, bar.low, bar.high)
  if (Number.isNaN(level)) return FAR
  const { x, y, wayX, wayY } = bar
  const grown = cornersOf(
    shape.xs.flatMap((own, i) => [0, 1].map((end) => [end * wayX - own, end * wayY - shape.ys[i]!] as const)),
  )
  // The line of the thin end is nowhere too thick. The thick end is found by the corners and by itself.
  let room = toCorners(grown, ball.x - x, ball.y - y) - shape.r - Math.min(part.radius, part.tipRadius)
  shape.xs.forEach((own, i) => {
    room = Math.min(room, gapNow(world, part, ball.x + own, ball.y + shape.ys[i]!, level, shape.r))
  })
  return Math.min(room, toCorners(shape, x - ball.x, y - ball.y) - shape.r - part.radius)
}

/** The middle line of the arc is at half of its thickness. */
function roomToArc(ball: Ball, shape: Outline, part: Part, mover: Mover | null): number {
  const { x, y, z } = mover ? middleOf(mover, part) : { x: part.ox, y: part.oy, z: part.oz }
  if (Number.isNaN(levelWith(shape, z + part.low, z + part.high))) return FAR
  const half = (part.radius - part.innerRadius) / 2
  const line = part.radius - half
  const count = shape.xs.length
  let room = FAR
  const see = (px: number, py: number): void => {
    const d = Math.sqrt(px * px + py * py)
    if (d > 0 && isInSweep(part, mover, 0, px / d, py / d)) room = Math.min(room, Math.abs(d - line))
  }
  for (let i = 0; i < count; i++) {
    const [ax, ay] = [ball.x + shape.xs[i]! - x, ball.y + shape.ys[i]! - y]
    const next = i + 1 === count ? 0 : i + 1
    const [wayX, wayY] = [shape.xs[next]! - shape.xs[i]!, shape.ys[next]! - shape.ys[i]!]
    see(ax, ay)
    const a = wayX * wayX + wayY * wayY
    if (a === 0) continue
    const b = ax * wayX + ay * wayY
    const root = b * b - a * (ax * ax + ay * ay - line * line)
    const cut = root > 0 ? Math.sqrt(root) : 0
    // The nearest place of the side to the middle of the arc, and where the side cuts its line.
    for (const share of [-b / a, (-b - cut) / a, (-b + cut) / a])
      if (share > 0 && share < 1) see(ax + share * wayX, ay + share * wayY)
  }
  // A whole ring can be in the shape. The ends of an open arc are bars of their own.
  if (part.cosHalfAngle <= -1) room = Math.min(room, toCorners(shape, x + line - ball.x, y - ball.y))
  return room - half - shape.r
}
