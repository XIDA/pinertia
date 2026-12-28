// What a shape that balls push sees of a part: only its outline from above, at the heights where both are. A shape never rises, so a ramp
// is a wall for it from the place where it is higher than the floor.

import { angle, sinCos } from './math.ts'
import type { Corners, Outline } from './outline.ts'
import type { Mover, Part, SolverWorld } from './world.ts'

const middle = { x: 0, y: 0, z: 0 }

/** The place of a part now, also on a mover. Sets `middle`. */
export function middleOf(m: Mover | null, { ox, oy, oz }: Part): typeof middle {
  middle.x = ox
  middle.y = oy
  middle.z = oz
  if (!m) return middle
  let lx = ox
  let ly = oy
  if (m.kind === 'turn') {
    sinCos(m.position)
    lx = ox * angle.cos - oy * angle.sin
    ly = ox * angle.sin + oy * angle.cos
  } else lx += m.position
  middle.x = m.ox + m.xx * lx + m.yx * ly + m.zx * oz
  middle.y = m.oy + m.xy * lx + m.yy * ly + m.zy * oz
  middle.z = m.oz + m.xz * lx + m.yz * ly + m.zz * oz
  return middle
}

/** The middle line of a bar where it is now, and its heights. */
export const bar = { x: 0, y: 0, wayX: 0, wayY: 0, low: 0, high: 0 }

/** Sets `bar`. */
export function barNow(world: SolverWorld, part: Part): void {
  const m = part.mover < 0 ? null : world.movers[part.mover]!
  // It also leaves the `angle` of a mover that turns.
  const { x, y, z } = middleOf(m, part)
  let { xx: wayX, xy: wayY } = part
  if (m) {
    const { xx, xy, xz } = part
    const turns = m.kind === 'turn'
    const lx = turns ? xx * angle.cos - xy * angle.sin : xx
    const ly = turns ? xx * angle.sin + xy * angle.cos : xy
    wayX = m.xx * lx + m.yx * ly + m.zx * xz
    wayY = m.xy * lx + m.yy * ly + m.zy * xz
  }
  bar.x = x
  bar.y = y
  bar.wayX = wayX * part.length
  bar.wayY = wayY * part.length
  bar.low = z - part.halfZ
  bar.high = z + part.halfZ
}

const RATHER_FLAT = 1e-9

/** It moves only across the table. What swings up or sinks down is not there for a shape. */
export const staysLevel = (mover: Mover): boolean =>
  mover.kind === 'slide' ? Math.abs(mover.xz) < RATHER_FLAT : Math.abs(mover.zz) > 1 - RATHER_FLAT

/** Its outline keeps its direction, so the shape meets a straight side with its own straight side. */
export const keepsWay = (world: SolverWorld, part: Part): boolean =>
  part.radius === part.tipRadius && (part.mover < 0 || world.movers[part.mover]!.kind === 'slide')

/** A height where the shape and something from `low` to `high` stand side by side, or NaN. */
export function levelWith(shape: Outline, low: number, high: number): number {
  const from = Math.max(low, shape.low)
  const to = Math.min(high, shape.high)
  return from < to ? (from + to) / 2 : NaN
}

/** A shape glides over what is not higher than this above its lower side. */
const STEP_OVER = 5e-4

/** The piece of a triangle at the heights of the shape, seen from above. No corners if there is none. */
export function pieceOfTriangle(part: Part, { low, high }: Outline): Corners {
  const { ox, oy, oz } = part
  let points: (readonly [x: number, y: number, z: number])[] = [
    [ox, oy, oz],
    [ox + part.xx, oy + part.xy, oz + part.xz],
    [ox + part.yx, oy + part.yy, oz + part.yz],
  ]
  for (const [side, limit] of [
    [1, low + STEP_OVER],
    [-1, high],
  ] as const) {
    // prettier-ignore
    points = points.flatMap((a, i) => {
      const b = points[(i + 1) % points.length]!
      const [inA, inB] = [side * (a[2] - limit), side * (b[2] - limit)]
      const kept = inA > 0 ? [a] : []
      if (inA > 0 === inB > 0) return kept
      const share = inA / (inA - inB)
      return [...kept, [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, limit] as const]
    })
  }
  return { xs: points.map(([x]) => x), ys: points.map(([, y]) => y) }
}
