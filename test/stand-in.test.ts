// While a pushed solid touches something, it stands in as a small ball at that place, and only one can stand in at a time. A second one overwrites
// where the first one really is, and moves it there. Rooms with bends, because a question about a hop along one once asked for a second one.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, World } from '../src/index.ts'
import type { Ball, SolverWorld } from '../src/solver/world.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { box, LEVEL, MANY, pushed, randomOutline } from './pushed-shapes.ts'
import { dice, floor, open, R, solid, state, wall } from './support.ts'

/** A stand-in gets the radius of the rounded corners, and nothing else ever changes the radius. Counts them, and notes one that begins too early. */
function watchStandIns(world: World): { count: number; tooEarly: number } {
  const { balls } = (world as RunningWorld as unknown as { solver: SolverWorld }).solver
  const seen = { count: 0, tooEarly: 0 }
  let standing: Ball | undefined
  for (const ball of balls) {
    const { outline } = ball
    let { radius } = ball
    // A round one has the same radius in both ways.
    if (!outline || radius === outline.r) continue
    Object.defineProperty(ball, 'radius', {
      enumerable: true,
      get: () => radius,
      set: (value: number) => {
        if (value === outline.r) {
          seen.count++
          if (standing) seen.tooEarly++
          standing = ball
        } else standing = undefined
        radius = value
      },
    })
  }
  return seen
}

test('no pushed solid stands in while another touch is looked at', () => {
  let count = 0
  for (let seed = 0; seed < 6 * MANY; seed++) {
    const d = dice(7000 + seed)
    const bend = (id: string, at: readonly [number, number], start: number) =>
      solid(id, { is: 'arc', at, radius: 95, start, sweep: 90, thick: 10, bottom: 0, top: 80 }, { bounce: d.next() })
    const corners = box(-150, -150, 150, 150)
    const physics = open([floor(), solid('room', wall([...corners, corners[0]!], 5, 0, 80)), bend('one', [55, 55], 0), bend('two', [-55, 55], 90)], LEVEL, 5) // prettier-ignore
    for (let i = 0; physics.solids.length < 9 && i < 200; i++) {
      const { corners: outline, r } = randomOutline(d)
      const it: Solid = pushed(`p${i}`, [d.between(-90, 90), d.between(-90, 90)], outline, { r, mass: d.pick([0.2, 1, 10]) })
      try {
        physics.put(it)
      } catch (error) {
        assert.match(String(error), /inside of/)
        continue
      }
      physics.push(it.id, [d.between(-5, 5), d.between(-5, 5), 0])
    }
    for (let i = 0; physics.balls.length < 5 && i < 200; i++) {
      const at = [d.between(-90, 90), d.between(-90, 90), R] as const
      if (physics.isFree(at, R)) physics.add(state(at, [d.between(-5, 5), d.between(-5, 5), 0]))
    }
    const seen = watchStandIns(physics)
    for (let step = 0; step < 120; step++) {
      physics.step()
      assert.equal(seen.tooEarly, 0, `seed ${7000 + seed}, step ${step}`)
    }
    count += seen.count
  }
  assert.ok(count > 1000, `only ${count} stand-ins, so this has shown nothing`)
})
