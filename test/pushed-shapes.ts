// Helpers for tests with solids that balls push: outlines, an area, and random ones.
import type { Mm, Solid, XY, XYZ } from '../src/index.ts'
import { cos, RADIANS, sin } from '../src/base/math.ts'
import { dice, solid } from './support.ts'

/** On a level table. The brake of a shape needs gravity. */
export const LEVEL: XYZ = [0, 0, -9.81]

/** LONG=1 plays this many times as many scenes. */
export const MANY = process.env['LONG'] ? 15 : 1

export const box = (left: Mm, low: Mm, right: Mm, high: Mm): XY[] => [
  [left, low],
  [right, low],
  [right, high],
  [left, high],
]
/** Everywhere that a test needs. */
export const WIDE = box(-1000, -1000, 1000, 1000)
/** Corners on a circle, at even angles. */
export const round = (corners: number, radius: Mm, from = 0.3): XY[] =>
  Array.from({ length: corners }, (_, i): XY => {
    const angle = from / RADIANS + (i * 360) / corners
    return [radius * cos(angle), radius * sin(angle)]
  })

export interface PushedOptions {
  readonly r?: Mm
  readonly from?: Mm
  readonly to?: Mm
  readonly mass?: number
  readonly brake?: number
  readonly within?: readonly XY[]
  readonly more?: Partial<Solid>
}

/** With its middle at (x, y). The corners count from there. */
export function pushed(id: string, [x, y]: XY, corners: readonly XY[], options: PushedOptions = {}): Solid {
  const { r = 5, from = 0, to = 40, mass = 1, brake = 0, within = WIDE, more } = options
  const placed = corners.map(([cornerX, cornerY]): XY => [cornerX + x, cornerY + y])
  const at: XYZ = [x, y, 0]
  return solid(
    id,
    { is: 'block', corners: placed, round: r, bottom: from, top: to },
    { motion: { is: 'pushed', at, mass, brake, within }, ...more },
  )
}

/** A circle, a capsule, a rectangle, or a polygon, up to about 50 mm from its middle. */
export function randomOutline(d: ReturnType<typeof dice>): { readonly corners: XY[]; readonly r: Mm } {
  const angle = d.between(0, 6)
  const end = d.between(8, 35)
  return d.pick([
    { corners: [[0, 0]], r: d.between(8, 40) },
    { corners: round(2, end, angle), r: d.between(4, 15) },
    { corners: box(-end, -d.between(6, 30), end, d.between(6, 30)), r: d.between(2, 12) },
    { corners: round(d.pick([3, 4, 5, 6, 8]), end + 5, angle), r: d.between(2, 12) },
  ])
}
