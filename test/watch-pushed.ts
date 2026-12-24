// Watches the solids that balls push: is one inside of another solid, outside of its area, or somewhere that its speed cannot reach?
// Like watch.ts, it follows the exact way that the solver tells about the inside of a step, with its own geometry (reference.ts).
import type { Mm, World, Shape, Solid, XY, XYZ } from '../src/index.ts'
import { insideStep, type MomentInStep, type PlayingWorld } from '../src/testing/inside-step.ts'
import { reference, seenFrom } from '../src/testing/reference.ts'
import { reachOf } from '../src/testing/watch-bounds.ts'
import { Watch } from '../src/testing/watch.ts'

type Block = Extract<Shape, { is: 'block' }>
type Upright = Extract<Shape, { is: 'wall' | 'arc' | 'block' }>
/** Two that lie on each other may be this deep, in mm. Balls are never deeper either. */
const DEEP = 0.0105
/** A place may be this far from where the speed leads, in mm, as in honest.ts. */
const JUMP = 0.05
/** A side is looked at in this many pieces, and then more exactly around the nearest place. */
const PIECES = 12

interface Pair {
  readonly name: string
  readonly block: Solid
  readonly other: Solid
  readonly shapes: readonly { readonly shape: Upright; readonly distance: (point: XYZ) => Mm }[]
  readonly reach: number
  /** At least so far apart. Less after each move, so that most moments need no exact distance. */
  free: Mm
}

export class WatchPushed {
  readonly watch: Watch
  private readonly pairs: Pair[]
  private readonly blocks: readonly Solid[]
  private readonly off: ReadonlySet<string>
  private fault: string | undefined
  deepest = 0

  constructor(world: World, solids: readonly Solid[], off: ReadonlySet<string> = new Set()) {
    this.off = off
    this.blocks = solids.filter(({ motion }) => motion?.is === 'pushed')
    this.pairs = this.blocks.flatMap((block, i) => {
      const others = solids.filter((other) => !other.sensor && other !== block && !this.blocks.slice(0, i).includes(other))
      return others.flatMap((other) => {
        const shapes = other.shapes
          .filter((shape) => shape.is === 'wall' || shape.is === 'arc' || shape.is === 'block')
          .filter((shape) => (shape.bottom ?? 0) < blockOf(block).top && shape.top > (blockOf(block).bottom ?? 0))
          .flatMap(convex)
          .map((shape) => ({ shape, distance: reference(shape) }))
        const name = `${block.id} and ${other.id}`
        return shapes.length ? [{ name, block, other, shapes, reach: reachOf(other), free: -Infinity }] : []
      })
    })
    this.watch = new Watch(world, solids, DEEP, (world) => this.follow(world), off)
  }

  /** Does one step. Returns what went wrong. */
  step(): string | undefined {
    this.fault = undefined
    const fault = this.watch.step()
    return this.fault ?? fault
  }

  /** After a jump. */
  forget(): void {
    for (const pair of this.pairs) pair.free = -Infinity
  }

  private follow(world: PlayingWorld): readonly MomentInStep[] {
    const trail = insideStep(world)
    for (const [i, end] of trail.entries()) {
      const start = trail[i - 1]
      if (start) this.fault ??= this.jumps(start, end) ?? this.look(start, end)
    }
    return trail
  }

  /** Somewhere that its speed does not lead to, or outside of its area. */
  private jumps(start: MomentInStep, end: MomentInStep): string | undefined {
    for (const { id, motion, shapes } of this.blocks) {
      if (this.off.has(id) || motion?.is !== 'pushed') continue
      const [from, to] = [start.middles!.get(id)!, end.middles!.get(id)!]
      const [speed, lasts] = [end.speeds!.get(id)!, end.after - start.after]
      const off = Math.hypot(to[0] - from[0] - speed[0] * lasts, to[1] - from[1] - speed[1] * lasts)
      if (!(off <= JUMP)) return `${id} jumped ${off.toFixed(3)} mm`
      if (from[0] === to[0] && from[1] === to[1]) continue
      const { corners, round: r } = shapes[0] as Block
      const area = reference({ is: 'block', corners: motion.within, round: 0, bottom: -1e6, top: 1e6 })
      for (const [x, y] of corners) {
        const room = -r - area([x + to[0] - motion.at[0], y + to[1] - motion.at[1], 0])
        if (!(room > -DEEP)) return `${id} is ${-room} mm outside of its area`
      }
    }
    return undefined
  }

  private look(start: MomentInStep, end: MomentInStep): string | undefined {
    for (const pair of this.pairs) {
      const { block, other, reach } = pair
      if (this.off.has(block.id) || this.off.has(other.id)) continue
      const wayOf = ({ id }: Solid): Mm => {
        const [from, to] = [start.middles?.get(id), end.middles?.get(id)]
        const turn = other.id === id ? Math.abs((end.q.get(id) ?? 0) - (start.q.get(id) ?? 0)) * reach : 0
        return (from && to ? Math.hypot(to[0] - from[0], to[1] - from[1]) : 0) + turn
      }
      const way = wayOf(block) + wayOf(other)
      if (way < pair.free || (way === 0 && pair.free > -Infinity)) {
        pair.free -= way
        continue
      }
      // The way in small pieces, with a step as long as the room allows.
      for (let share = 0; ;) {
        pair.free = this.gap(pair, start, end, share)
        if (share === 1) this.deepest = Math.max(this.deepest, -pair.free)
        if (!(pair.free >= -DEEP)) return `${pair.name} are ${(-pair.free).toFixed(4)} mm inside of each other`
        if (share === 1) break
        share = Math.min(1, share + Math.max(pair.free, 0.2) / way)
      }
    }
    return undefined
  }

  private gap({ block, other, shapes }: Pair, start: MomentInStep, end: MomentInStep, share: number): Mm {
    const between = (a: number, b: number): number => a + (b - a) * share
    const middleOf = (id: string): XY | undefined => {
      const [a, b] = [start.middles?.get(id), end.middles?.get(id)]
      return a && b && [between(a[0], b[0]), between(a[1], b[1])]
    }
    const [now, q] = [middleOf(block.id)!, between(start.q.get(other.id) ?? 0, end.q.get(other.id) ?? 0)]
    const at = (block.motion as { at: XYZ }).at
    const otherMiddle = middleOf(other.id)
    const { corners, round: r, bottom = 0, top } = blockOf(block)
    const seenAt = (x: number, y: number, z: Mm): XYZ =>
      seenFrom(other.motion, [x + now[0] - at[0], y + now[1] - at[1], z], q, otherMiddle)
    const far = Math.max(...corners.map(([x, y]) => Math.hypot(x - at[0], y - at[1])))
    let nearest = Infinity
    for (const { shape, distance } of shapes) {
      const z = (Math.max(bottom, shape.bottom ?? 0) + Math.min(top, shape.top)) / 2
      // All of the block is in this circle around its middle.
      const least = distance(seenAt(at[0], at[1], z)) - far
      if (least >= nearest) continue
      if (least > r + 1) {
        nearest = least
        continue
      }
      const placed = corners.map(([x, y]): XY => {
        const seen = seenAt(x, y, z)
        return [seen[0], seen[1]]
      })
      const toOther = ([x, y]: XY): Mm => distance([x, y, z])
      for (const [i, a] of placed.entries()) nearest = Math.min(nearest, nearestOnSide(a, placed[(i + 1) % placed.length]!, toOther)) // prettier-ignore
      // All of the other one can be inside.
      const [x, y] = somewhereOn(shape)
      const area = reference({ is: 'block', corners: placed, round: 0, bottom: -1e6, top: 1e6 })
      if (area([x, y, z]) < 0) return -Infinity
    }
    return nearest - r
  }
}

const blockOf = ({ shapes }: Solid): Block => shapes[0] as Block

function somewhereOn(shape: Upright): XY {
  if (shape.is === 'wall') return shape.path[0]!
  if (shape.is === 'block') return shape.corners[0]!
  const angle = (shape.start * Math.PI) / 180
  return [shape.at[0] + shape.radius * Math.cos(angle), shape.at[1] + shape.radius * Math.sin(angle)]
}

/** Pieces without a dent. An arc has one, so it is looked at more closely, see PIECES. */
function convex(shape: Upright): Upright[] {
  if (shape.is !== 'wall' || shape.path.length < 3) return [shape]
  const { path, thick, thickEnd = thick } = shape
  return path.slice(1).map((b, i) => ({ ...shape, path: [path[i]!, b], thickEnd: i === path.length - 2 ? thickEnd : thick }))
}

/** The least distance of all places of a straight side. */
function nearestOnSide(a: XY, b: XY, distance: (at: XY) => Mm): Mm {
  const at = (share: number): Mm => distance([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share])
  const all = Array.from({ length: PIECES + 1 }, (_, i) => at(i / PIECES))
  const best = Math.min(...all)
  // Farther away than the way between two of these places, so nothing nearer can hide there.
  if (best > Math.hypot(b[0] - a[0], b[1] - a[1]) / PIECES + 1) return best
  const place = all.indexOf(best)
  let [low, high] = [Math.max(0, place - 1) / PIECES, Math.min(PIECES, place + 1) / PIECES]
  for (let i = 0; i < 25; i++) {
    const [left, right] = [low + (high - low) / 3, high - (high - low) / 3]
    if (at(left) < at(right)) high = right
    else low = left
  }
  return Math.min(best, at((low + high) / 2))
}
