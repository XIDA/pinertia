// A solid that decides may have several shapes. Between two of them, a ball has left the first one, so the second one asks again.
// The space between two round walls does not count as the inside of one thick wall.
// Each shot is played twice, with one solid for both shapes and with a solid for each. Both must be the same.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, Mm, Shape, XY } from '../src/index.ts'
import { ballOf, dice, open, R, solid, state, STEP, wall } from './support.ts'
import { reference } from '../src/testing/reference.ts'
import { Watch } from '../src/testing/watch.ts'

const SHOTS = process.env['LONG'] ? 5000 : 150
type Dice = ReturnType<typeof dice>

/** Around the top of the center: from 45 to 135 degrees, or a full circle. */
const round = (at: XY, radius: Mm, r: Mm, sweep: number): Shape => ({ is: 'arc', at, radius, start: sweep < 360 ? 45 : 0, sweep, thick: 2 * r, bottom: 0, top: 60 }) // prettier-ignore

/** Half of it, in mm. In a thick wall, a ball can be between both sides and touch none. */
const thickness = (d: Dice): Mm => d.pick([d.between(0.5, 5), d.between(14, 20)])

/** The outer and the inner shape. A ball fits between them, everywhere. If it touches both at once, it passes both or none. */
const KINDS: Record<string, (d: Dice, sweep: number) => [outer: Shape, inner: Shape]> = {
  'two arcs around one center': (d, sweep) => {
    const [r, radius] = [thickness(d), d.between(50, 100)]
    return [round([0, 0], radius + 2 * (r + R) + d.between(1, 80), r, sweep), round([0, 0], radius, r, sweep)]
  },
  'two arcs with two centers': (d, sweep) => {
    const [r, radius, x, y] = [thickness(d), d.between(50, 100), d.between(-20, 20), d.between(-20, 20)]
    return [round([x, y], radius + 2 * (r + R) + d.between(30, 80), r, sweep), round([0, 0], radius, r, sweep)]
  },
  'a bar and an arc': (d, sweep) => {
    const [r, radius] = [thickness(d), d.between(50, 100)]
    const y = radius + 2 * (r + R) + d.between(1, 80)
    return [wall([[-400, y], [400, y]], r, 0, 60), round([0, 0], radius, r, sweep)] // prettier-ignore
  },
}

function play(shapes: readonly Shape[], isOne: boolean, passes: readonly boolean[], start: ReturnType<typeof state>) {
  const gaps = shapes.map(reference)
  const decide = ({ place }: Hit): 'pass' | 'bounce' => {
    const [first, second] = gaps.map((gap) => Math.abs(gap(place)))
    return passes[first! < second! ? 0 : 1] ? 'pass' : 'bounce'
  }
  const solids = isOne ? [solid('both', shapes, { decide })] : shapes.map((shape, i) => solid(`shape${i}`, shape, { decide }))
  const physics = open(solids)
  physics.add(start)
  const watch = new Watch(physics, solids)
  const hits: string[] = []
  let fault: string | undefined
  const speed = Math.hypot(start.velocity[0], start.velocity[1])
  for (let k = 0; k < 0.5 / speed / STEP && !fault; k++) {
    fault = watch.step()
    for (const { passed, place } of physics.hits) hits.push(`${passed ? 'passes' : 'hits'} ${place.map((x) => x.toFixed(4))}`)
  }
  const { x, y, z } = ballOf(physics)
  physics.free()
  return { hits, fault, end: [x, y, z].map((at) => at.toFixed(4)).join() }
}

for (const [kind, make] of Object.entries(KINDS)) {
  for (const sweep of [90, 360]) {
    for (const way of ['inward', 'outward']) {
      test(`${kind}, ${sweep} degrees, ${way}: one solid is the same as two`, () => {
        const faults: string[] = []
        let second = 0
        for (let i = 0; i < SHOTS; i++) {
          const d = dice(700_000 + i)
          const shapes = make(d, sweep)
          const isInward = way === 'inward'
          // The first shape lets the ball pass, the other one mostly not.
          const passes = isInward ? [true, d.pick([false, false, true])] : [d.pick([false, false, true]), true]
          const [speed, angle] = [d.between(1, 24.8), ((90 + d.between(-25, 25)) * Math.PI) / 180]
          const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
          const [from, sign] = isInward ? [320, -1] : [0, 1]
          const beside = d.between(-10, 10)
          const at: XY = [from * cos - beside * sin, from * sin + beside * cos]
          const start = state([...at, R], [sign * speed * cos, sign * speed * sin, 0])
          const one = play(shapes, true, passes, start)
          const two = play(shapes, false, passes, start)
          if (two.fault) faults.push(`shot ${i}, two solids: ${two.fault}`)
          if (one.fault) faults.push(`shot ${i}, one solid: ${one.fault}`)
          else if (one.end !== two.end || one.hits.join() !== two.hits.join())
            faults.push(`shot ${i}: one solid ${one.hits.join(', ')}, two solids ${two.hits.join(', ')}`)
          if (two.hits.length > 1) second++
        }
        assert.deepEqual(faults.slice(0, 4), [], `${faults.length} of ${SHOTS} shots`)
        assert.ok(second > SHOTS * 0.9, `only ${second} of ${SHOTS} balls met both shapes`)
      })
    }
  }
}
