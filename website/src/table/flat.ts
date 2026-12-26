// "Leave out the third number, and it is 2D": the same table in two worlds, one in 3D and one in 2D. Both play the same balls. Without a picture.
import { createWorld, STEPS_PER_SECOND, type Solid, type Solid2D, type World, type World2D, type XY } from 'pinertia'
import { Play } from 'pinertia/play'
import type { Sentence } from '../words.ts'

/** The part of the table that is shown, in mm. It is seen from the side, so gravity goes down in the picture. */
export const FLAT_TABLE = { left: -8, right: 488, low: 0, high: 600 } as const
/** Steel balls of the usual size. */
export const RADIUS = 13.5
/** All solids of the 3D world are as high as a ball is thick. */
const TOP = 27
/** A ball starts just above the picture. */
const START = 615
/** Below this height, a ball has left the table. */
const GONE = -30
/** Rows of pegs, each moved by half of a gap, and two bumpers below them. A ball has room between any two. Chosen: a ball hits about six of them, and needs a second. */
const PEGS: readonly XY[] = Array.from({ length: 5 }, (_, row) => Array.from({ length: 7 - (row % 2) }, (_, i): XY => [54 + (row % 2) * 31 + i * 62, 480 - row * 58])).flat()
const BUMPERS: readonly XY[] = [[132, 128], [348, 128]]
/** Straight above a peg or a bumper, a ball would hop on its top for minutes. So none starts nearer than this to such a line, in mm. Chosen. */
const BESIDE = 1

const pegAt = (at: XY): Pick<Solid2D, 'shapes'> & { bounce: number; grip: number } => ({ shapes: [{ is: 'wall', path: [at], thick: 12 }], bounce: 0.6, grip: 0.2 })
/** The solids of the 2D world. */
export const flatSolids = (): Solid2D[] => [
  { id: 'sides', shapes: [{ is: 'wall', path: [[0, 0], [0, 600]], thick: 10 }, { is: 'wall', path: [[480, 0], [480, 600]], thick: 10 }], bounce: 0.5, grip: 0.2 },
  ...PEGS.map((at, i): Solid2D => ({ id: `peg ${i + 1}`, ...pegAt(at) })),
  ...BUMPERS.map((at, i): Solid2D => ({ id: `bumper ${i + 1}`, shapes: [{ is: 'wall', path: [at], thick: 60 }], kick: { speed: 2.2, above: 0.05 }, bounce: 0.5, grip: 0.2 })),
]
/** Those of the 3D world are the same, with a height. */
export const solidSolids = (): Solid[] => flatSolids().map((solid) => ({ ...solid, shapes: solid.shapes.map((shape) => ({ ...shape, top: TOP })) }) as Solid)

/** The code beside the table. What stands between « and » is only in 3D. A test plays both of its forms. */
export const FLAT_CODE = `// x to the right, y up«, z to you»
const world = createWorld({
  gravity: [0, -9.81«, 0»],
})
world.put({
  id: 'peg 1',
  shapes: [{
    is: 'wall', path: [[${PEGS[0]!.join(', ')}]],
    thick: 12«, top: ${TOP}»,
  }],
  bounce: 0.6,
  grip: 0.2,
})
world.add({ at: [60, ${START}«, ${RADIUS}»] })`

/** Where a ball starts that falls from above this place. */
export function startAt(x: number): number {
  const [least, most] = [5 + RADIUS + BESIDE, 480 - 5 - RADIUS - BESIDE]
  const inside = Math.min(most, Math.max(least, x))
  const line = [...PEGS, ...BUMPERS].find(([at]) => Math.abs(at - inside) < BESIDE)
  return line ? line[0] + (inside < line[0] ? -BESIDE : BESIDE) : inside
}

/** What there is to say about both worlds. */
export function flatWords({ compared, differ }: Pick<FlatTable, 'compared' | 'differ'>): Sentence[] {
  if (compared === 0) return [{ key: 'table.flat.first' }]
  return [{ key: 'table.flat.compared', values: { places: compared, differ } }]
}

export class FlatTable {
  readonly solid: World = createWorld({ gravity: [0, -9.81, 0] })
  readonly flat: World2D = createWorld({ gravity: [0, -9.81] })
  /** Each world has its own picture. One of them is shown. */
  readonly solidPlay: Play
  readonly flatPlay: Play<World2D>
  /** So many places of balls were compared, and so many of them differed. */
  compared = 0
  differ = 0

  constructor() {
    for (const one of solidSolids()) this.solid.put(one)
    for (const one of flatSolids()) this.flat.put(one)
    this.solidPlay = new Play(this.solid)
    this.flatPlay = new Play(this.flat)
  }

  /** The same new ball in both worlds, above this place. There is none if the last one is still there. */
  drop(x: number): void {
    const at = startAt(x)
    if (!this.flat.isFree([at, START], RADIUS)) return
    this.flat.add({ at: [at, START] })
    this.solid.add({ at: [at, START, RADIUS] })
  }

  /** Both games go on by the same time, in pieces of one step, so that each step of the one can be compared with the same one of the other. */
  go(seconds: number, onStep?: () => void): void {
    for (let due = seconds; due > 0; due -= 1 / STEPS_PER_SECOND) {
      const time = Math.min(due, 1 / STEPS_PER_SECOND)
      let isStep = false
      this.solidPlay.go(time, (step) => step())
      this.flatPlay.go(time, (step) => (step(), (isStep = true)))
      if (!isStep) continue
      this.compare()
      onStep?.()
    }
  }

  private compare(): void {
    const { solid, flat } = this
    // Both worlds count their balls in the same way, so the same ball has the same number.
    const others = new Map(solid.balls.map((ball) => [ball.id, ball]))
    for (const { id, x, y } of flat.balls) {
      const other = others.get(id)
      others.delete(id)
      this.compared++
      if (other?.x !== x || other.y !== y || other.z !== RADIUS) this.differ++
      if (y > GONE) continue
      flat.remove(id)
      if (other) solid.remove(id)
    }
    // These are only in 3D.
    for (const { id, y } of others.values()) {
      this.compared++
      this.differ++
      if (y <= GONE) solid.remove(id)
    }
  }
}
