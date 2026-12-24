// Judges the jump of a ball that gets another size, with the geometry of the judge (watch.ts).
import type { BallSize, World, Ball, Solid, XYZ } from '../src/index.ts'
import { reference, seenFrom } from '../src/testing/reference.ts'

/** The middle of a ball that is this near to a solid is in it, also in a floor without thickness. */
const IN_THE_MIDDLE = 0.1

/** Gives a ball another size and returns what went wrong. Without room, nothing may change. `most`: how deep a ball may lie, in mm. */
export function changeWatched(
  physics: World,
  solids: readonly Solid[],
  ball: number,
  size: BallSize,
  most: number,
): string | undefined {
  const find = (): Ball => physics.balls.find(({ id }) => id === ball)!
  const old = find()
  physics.change(ball, size)
  const now = find()
  for (const { id, shapes, motion, sensor } of solids) {
    if (sensor) continue
    const all = shapes.map(reference)
    const own = (point: XYZ): number => Math.min(...all.map((distance) => distance(point)))
    const seen = ({ x, y, z }: Ball): XYZ =>
      seenFrom(motion, [x, y, z], motion ? physics.moved(id) : 0, motion?.is === 'carried' ? physics.where(id).at : undefined)
    if (isInMiddle(own, seen(old), seen(now))) return `ball ${ball} went through ${id}`
    const deep = now.radius - own(seen(now))
    if (deep > most) return `ball ${ball} is ${deep.toFixed(4)} mm inside of ${id}`
  }
  return undefined
}

/** Does the straight way between two places lead through the solid? */
function isInMiddle(own: (point: XYZ) => number, from: XYZ, to: XYZ): boolean {
  const line = to.map((x, i) => x - from[i]!) as unknown as XYZ
  const length = Math.hypot(...line)
  for (let done = 0; done < length;) {
    const share = done / length
    const room = own([from[0] + line[0] * share, from[1] + line[1] * share, from[2] + line[2] * share])
    if (room < IN_THE_MIDDLE) return true
    done += Math.max(IN_THE_MIDDLE, room)
  }
  return false
}
