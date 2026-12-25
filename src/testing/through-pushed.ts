// Finds a moving solid that went into one that balls push, where the solver lets them through each other: see 'pushed' in api.ts.
import type { Solid } from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'
import { gapTo } from './reference.ts'
import { reachOf } from './watch-bounds.ts'

/** Chosen: deeper than this in the pushed solid always counts, in mm, and what only touches it never does. So a lift may come up to its lower side. Between
 * the two, it depends on where the boxes are cut. */
const DEEP = 0.5
/** Chosen: smaller boxes are not cut. Half of `DEEP`, so what is found is truly in it. */
const SMALL = DEEP / 2
/** As the solver sees it: how far from level or upright a direction is, for its length. */
const LEVEL = 1e-9

export interface Through {
  readonly pushed: Solid
  readonly mover: Solid
  /** Are they in each other? `q` says where the mover stands, and `middle` where the pushed one is. */
  readonly areIn: (q: number, middle: XY) => boolean
  /** How far the mover goes at most for 1 mm or 1 degree. */
  readonly reach: number
  /** Chosen: half of the smallest side of the pushed solid, in mm. Who looks once on each such way sees all that goes through its middle. */
  readonly stride: Mm
}

/** Each solid that balls push, with each moving one that cannot push it. */
export function throughPushed(solids: readonly Solid[]): Through[] {
  return solids.flatMap((pushed) => solids.flatMap((mover) => pairOf(pushed, mover) ?? []))
}

function pairOf(pushed: Solid, mover: Solid): Through | undefined {
  const [block] = pushed.shapes
  if (block?.is !== 'block' || pushed.motion?.is !== 'pushed') return undefined
  const shapes = pushesNobody(mover) ? mover.shapes : mover.shapes.filter(({ is }) => is === 'floor' || is === 'road')
  if (!mover.motion || !shapes.length) return undefined
  const [toPushed, toMover] = [gapTo(pushed), gapTo({ ...mover, shapes })]
  const { corners, round, bottom = 0, top } = block
  const { at } = pushed.motion
  const ends = (axis: 0 | 1): XY => {
    const all = corners.map((corner) => corner[axis] - at[axis])
    return [Math.min(...all) - round, Math.max(...all) + round]
  }
  const sides = [ends(0), ends(1), [bottom, top]] as const
  const areIn = (q: number, middle: XY): boolean => {
    // Nothing of a box is farther from its middle than half of its longest line. So most boxes are done with one look.
    const look = (box: readonly XY[]): boolean => {
      const point = box.map(([low, high]) => (low + high) / 2) as unknown as XYZ
      const half: Mm = Math.hypot(...box.map(([low, high]) => high - low)) / 2
      if (toMover(point, q) > half || toPushed(point, 0, middle) > half - DEEP) return false
      if (half <= SMALL) return true
      const long = box.reduce((most, [low, high], i) => (high - low > box[most]![1] - box[most]![0] ? i : most), 0)
      return [0, 1].some((end) =>
        look(box.map((side, i) => (i !== long ? side : end ? [point[i]!, side[1]] : [side[0], point[i]!]))),
      )
    }
    // What is nearer to one of its sides than `DEEP` does not count, so nobody has to look there.
    const inner = sides.map(([low, high], i): XY => [low + DEEP + (middle[i] ?? 0), high - DEEP + (middle[i] ?? 0)])
    return inner.every(([low, high]) => low <= high) && look(inner)
  }
  const stride = Math.max(DEEP, Math.min(...sides.map(([low, high]) => high - low)) / 2)
  return { pushed, mover, areIn, reach: reachOf(mover), stride }
}

/** Does it rise, sink, or swing up on its way? */
function pushesNobody({ motion }: Solid): boolean {
  if (motion?.is === 'slide') return Math.abs(motion.along[2]) >= LEVEL * Math.hypot(...motion.along)
  if (motion?.is !== 'turn' && motion?.is !== 'hinge') return false
  const [x, y, z] = motion.axis ?? [0, 0, 1]
  return Math.abs(z) <= (1 - LEVEL) * Math.hypot(x, y, z)
}
