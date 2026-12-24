// The game may not change anything while it is asked about a hit: the solver would not know, and a ball could go through a wall. It gets a clear error, and nothing happens.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, XYZ } from '../src/index.ts'
import { floor, open, R, solid, state, wall } from './support.ts'

const FAST: XYZ = [18, 0, 0]
const ways: Record<string, { start: XYZ; act: (physics: World) => void }> = {
  push: { start: [0, 100, R], act: (physics) => physics.push(2, FAST) },
  place: { start: [-200, 100, R], act: (physics) => physics.place(2, state([0, 100, R], FAST)) },
}

for (const [name, { start, act }] of Object.entries(ways))
  test(`\`${name}\` for another ball inside of \`decide\` is an error, and no ball goes through the wall`, () => {
    let asked = false
    const decide = (): 'bounce' => {
      if (!asked)
        assert.throws(
          () => act(physics),
          new RegExp(`^PinertiaError: ask: its \`decide\` calls \`${name}\`[^]*Fix: .*after \`step\``),
        )
      asked = true
      return 'bounce'
    }
    const ask = solid('ask', wall([[-50, -100], [50, -100]]), { decide }) // prettier-ignore
    const thin = solid('thin', wall([[20, 50], [20, 150]], 2)) // prettier-ignore
    const physics: World = open([floor(), ask, thin], [0, 0, -9.81], 2)
    physics.add(state([0, -60, R], [0, -10, 0]))
    physics.add(state(start))
    let didAct = false
    for (let step = 0; step < 24; step++) {
      physics.step()
      const { x } = physics.balls[1]!
      assert.ok(x < 20, `step ${step}: the ball is at x ${x}, behind the wall`)
      if (!asked || didAct) continue
      assert.ok(Math.abs(x - start[0]) < 1e-6, 'the call inside of `decide` changed nothing')
      act(physics)
      didAct = true
    }
    assert.ok(didAct)
  })

test('after an error inside of `decide`, the game can change things again', () => {
  const bad = solid('bad', wall([[-50, -100], [50, -100]]), { decide: () => physics.remove(1) as never }) // prettier-ignore
  const physics: World = open([floor(), bad], [0, 0, -9.81], 2)
  const ball = physics.add(state([0, -70, R], [0, -10, 0]))
  assert.throws(() => {
    for (let step = 0; step < 24; step++) physics.step()
  }, /decide` calls `remove`/)
  physics.remove(ball)
  assert.equal(physics.balls.length, 0)
})

test('a place that is free for a new ball takes each new ball, whatever its tag', () => {
  const physics = open([floor()], [0, 0, -9.81], 2)
  physics.add({ ...state([0, 0, R]), tag: 'ghost', ignores: [''] })
  const at: XYZ = [5, 0, R]
  if (physics.isFree(at, R)) assert.doesNotThrow(() => physics.add({ ...state(at), tag: 'red' }))
})
