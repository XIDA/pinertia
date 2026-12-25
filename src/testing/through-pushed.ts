// Finds a moving solid that went into one that balls push, where the solver lets them through each other: see 'pushed' in api.ts.
import type { Solid } from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'
import { gapTo } from './reference.ts'

/** Chosen: less deep than this in the pushed solid does not count, in mm. So a lift may come up to its lower side. */
const DEEP = 0.5
/** Smaller boxes are not cut. Half of `DEEP`, so what is found is truly in it. */
const SMALL = DEEP / 2
/** As the solver sees it: how far from level or upright a direction is, for its length. */
const LEVEL = 1e-9

export interface Through {
  readonly pushed: Solid
  readonly mover: Solid
  /** Are they in each other? `q` says where the mover stands, and `middle` where the pushed one is. */
  readonly areIn: (q: number, middle: XY) => boolean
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
  const areIn = (q: number, middle: XY): boolean => {
    const ends = (axis: 0 | 1): XY => {
      const all = corners.map((corner) => corner[axis] - at[axis] + middle[axis])
      return [Math.min(...all) - round, Math.max(...all) + round]
    }
    // Nothing of a box is farther from its middle than half of its longest line. So most boxes are done with one look.
    const look = (box: readonly XY[]): boolean => {
      const point = box.map(([low, high]) => (low + high) / 2) as unknown as XYZ
      const half: Mm = Math.hypot(...box.map(([low, high]) => high - low)) / 2
      if (toPushed(point, 0, middle) > half - DEEP || toMover(point, q) > half) return false
      if (half <= SMALL) return true
      const long = box.reduce((most, [low, high], i) => (high - low > box[most]![1] - box[most]![0] ? i : most), 0)
      return [0, 1].some((end) =>
        look(box.map((side, i) => (i !== long ? side : end ? [point[i]!, side[1]] : [side[0], point[i]!]))),
      )
    }
    return look([ends(0), ends(1), [bottom, top]])
  }
  return { pushed, mover, areIn }
}

/** Does it rise, sink, or swing up on its way? */
function pushesNobody({ motion }: Solid): boolean {
  if (motion?.is === 'slide') return Math.abs(motion.along[2]) >= LEVEL * Math.hypot(...motion.along)
  if (motion?.is !== 'turn' && motion?.is !== 'hinge') return false
  const [x, y, z] = motion.axis ?? [0, 0, 1]
  return Math.abs(z) <= (1 - LEVEL) * Math.hypot(x, y, z)
}
