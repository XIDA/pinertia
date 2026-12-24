// One solid may have several shapes. A ball that passes one of them must still meet the others, also in the same moment of the same step.
// The place between two arcs of one solid is not the inside of one thick wall.
// Each scene is played twice: all shapes in one solid, and each in its own. Both must be the same game, and the judge watches both.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, Shape, Solid, XY } from '../src/index.ts'
import { dice, open, R, solid, state, STEP, wall } from './support.ts'
import { Watch } from '../src/testing/watch.ts'

const SCENES = process.env['LONG'] ? 10_000 : 500
const SECONDS = 0.12
type Dice = ReturnType<typeof dice>
type Decide = NonNullable<Solid['decide']>

const arc = (radius: number, start: number, sweep: number, r: number): Shape => ({ is: 'arc', at: [0, 0], radius, start, sweep, thick: 2 * r, bottom: 0, top: 60 }) // prettier-ignore

/** Shapes with room for a ball between them, or nearly without. Each is a wall for itself. */
function shapesOf(d: Dice): Shape[] {
  const kind = d.pick(['arcs', 'arcs', 'bars', 'mixed'])
  const count = d.pick([2, 2, 3, 4])
  const r = d.between(0.5, 4)
  const sweep = d.pick([360, 360, 90, 200])
  const start = d.between(0, 360)
  const shapes: Shape[] = []
  let far = d.between(40, 90)
  for (let i = 0; i < count; i++) {
    const isArc = kind === 'arcs' || (kind === 'mixed' && i < count - 1)
    if (isArc) shapes.push(arc(far, start, sweep, r))
    // One of several bars, or one beside all arcs. Shapes that touch are one wall, so they may differ from several solids.
    else shapes.push(wall([[-150, far], [150, far]], r)) // prettier-ignore
    far += 2 * r + 2 * R + 8 + d.pick([d.between(0.3, 3), d.between(3, 60)])
  }
  return shapes
}

/** Answers by the place, by the side, or by the speed, so that a ball passes some shapes and not others. */
function decideOf(d: Dice): Decide {
  const edge = d.between(50, 200)
  const side = d.pick([1, -1])
  const outer = ({ place: [x, y] }: Hit): boolean => Math.hypot(x, y) * side > edge * side
  const inward = ({ away, place: [x, y] }: Hit): boolean => (away[0] * x + away[1] * y) * side > 0
  const fast = ({ speed }: Hit): boolean => speed > 2
  const passes = d.pick([outer, outer, inward, fast])
  return (hit) => (passes(hit) ? 'pass' : 'bounce')
}

interface End {
  readonly hits: string
  readonly at: string
  readonly passes: number
}
function play(solids: readonly Solid[], at: XY, velocity: XY): End | string {
  const physics = open(solids)
  try {
    if (!physics.isFree([...at, R], R)) return { hits: '', at: 'no room', passes: 0 }
    physics.add(state([...at, R], [...velocity, 0]))
    const watch = new Watch(physics, solids)
    const hits: string[] = []
    let passes = 0
    for (let k = 0; k < SECONDS / STEP; k++) {
      const fault = watch.step()
      if (fault) return `step ${k}: ${fault}`
      for (const { place, passed } of physics.hits) {
        hits.push(`${passed ? 'passes' : 'hits'} ${place.map((x) => x.toFixed(3)).join(' ')}`)
        if (passed) passes++
      }
    }
    const { x, y } = physics.balls[0]!
    return { hits: hits.join(', '), at: `${x.toFixed(3)} ${y.toFixed(3)}`, passes }
  } finally {
    physics.free()
  }
}

test('a solid of several shapes is the same as several solids, also when it lets the ball through some of them', () => {
  const d = dice(17)
  let played = 0
  let passes = 0
  const wrong: string[] = []
  for (let i = 0; i < SCENES; i++) {
    const shapes = shapesOf(d)
    const more = { decide: decideOf(d), bounce: d.between(0.2, 0.9) }
    const turn = d.between(0, 2 * Math.PI)
    const far = d.between(0, 330)
    const at: XY = [far * Math.cos(turn), far * Math.sin(turn)]
    const speed = d.between(0.5, 20)
    // Mostly toward the middle.
    const way = turn + Math.PI + d.between(-0.6, 0.6)
    const velocity: XY = [speed * Math.cos(way), speed * Math.sin(way)]
    const one = play([solid('all', shapes, more)], at, velocity)
    const many = play(shapes.map((shape, k) => solid(`only${k}`, shape, more)), at, velocity) // prettier-ignore
    if (typeof one === 'string' || typeof many === 'string' || one.hits !== many.hits || one.at !== many.at)
      wrong.push(
        `scene ${i}, ${shapes.map(({ is }) => is).join(' and ')}: one solid: ${JSON.stringify(one)}, several: ${JSON.stringify(many)}`,
      )
    else if (one.at !== 'no room') {
      played++
      passes += one.passes
    }
  }
  assert.deepEqual(wrong.slice(0, 3), [], `${wrong.length} of ${SCENES} scenes`)
  assert.ok(played > SCENES / 2 && passes > SCENES / 2, `${played} played, ${passes} passes`)
})
