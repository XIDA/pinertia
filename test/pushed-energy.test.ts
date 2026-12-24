// A hit between a ball and a pushed solid never adds energy, with any grip, and also on a slanted edge, where the solid cannot give way as
// the ball does. With several things at once, too.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Solid, XYZ } from '../src/index.ts'
import { MANY, pushed, randomOutline } from './pushed-shapes.ts'
import { dice, energyOf, floor, open, R, STILL } from './support.ts'

const LOW = 20
const HIGH = 40

/** Of the ball and of the pushed solid, for 1 kg of ball. */
function energyWith(physics: World, weight: number): number {
  const [vx, vy] = physics.where('it').velocity
  return energyOf(physics, STILL) + 0.5 * weight * (vx * vx + vy * vy)
}

/** A ball flies at a solid from a random side, also from above and below. Returns what each hit added, as a share of the energy before. */
function gains(
  count: number,
  others: readonly Solid[],
  heights: readonly [number, number],
): readonly [seed: number, gain: number][] {
  const found: [number, number][] = []
  for (let seed = 0; seed < count; seed++) {
    const d = dice(seed)
    const { corners, r } = randomOutline(d)
    const weight = d.pick([0.2, 1, 10, d.between(0.2, 10)])
    const more = { bounce: d.pick([1, 1, 0, d.next()]), grip: d.pick([1, 0, d.next()]) }
    const physics = open([...others.map((other) => ({ ...other, bounce: more.bounce, grip: more.grip })), pushed('it', [0, 0], corners, { r, from: LOW, to: HIGH, weight, more })]) // prettier-ignore
    physics.push('it', [d.between(-1, 1), d.between(-1, 1), 0])
    const angle = d.between(0, 2 * Math.PI)
    const at: XYZ = [75 * Math.cos(angle), 75 * Math.sin(angle), d.between(...heights)]
    if (!physics.isFree(at, R)) continue
    const goal: XYZ = [d.between(-25, 25), d.between(-25, 25), d.between(LOW, HIGH)]
    const speed = d.between(1, 8)
    const way = goal.map((to, i) => to - at[i]!) as unknown as XYZ
    const velocity = way.map((part) => (part / Math.hypot(...way)) * speed) as unknown as XYZ
    physics.add({ at, velocity, spin: [d.between(-4000, 4000), d.between(-4000, 4000), d.between(-4000, 4000)] })
    let [before, met] = [energyWith(physics, weight), 0]
    for (let k = 0; k < 24; k++) {
      physics.step()
      const now = energyWith(physics, weight)
      met += physics.hits.length
      if (now > before * (1 + 1e-9)) found.push([seed, now / before - 1])
      before = now
    }
    if (met === 0) misses++
  }
  return found
}
let misses = 0

test('one hit never adds energy', () => {
  const count = 1500 * MANY
  const found = gains(count, [], [-40, 100])
  assert.ok(misses < count * 0.6, `${misses} of ${count} balls hit nothing`)
  assert.deepEqual(found, [], `${found.length} hits gave energy, at most ${Math.max(...found.map(([, gain]) => gain))}`)
})

test('neither does a ball that the solid presses on the floor', () => {
  const found = gains(1500 * MANY, [floor()], [R, 40])
  assert.deepEqual(found, [], `${found.length} hits gave energy, at most ${Math.max(...found.map(([, gain]) => gain))}`)
})
