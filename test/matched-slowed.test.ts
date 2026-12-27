// Resume the same slide in a table with and without an unrelated wall.
import assert from 'node:assert/strict'
import test from 'node:test'
import { moverIn } from '../src/solver/save.ts'
import type { Saved } from '../src/world/saved.ts'
import { floor, open, R, solid, STEP, wall } from './support.ts'

test('a slide resumes at its saved push limit after a distant edit', () => {
  const slide = solid('slide', wall([[-60, 0], [60, 0]], 4, 0, 60), { grip: 0.3, motion: { is: 'slide', along: [0, 1, 0] } })
  const make = () => open([floor(), slide], [0, -1.1, -9.74])
  const source = make()
  source.put(solid('stop', wall([[-55, 46], [55, 46]], 4, 0, 60)))
  const old = source.add({ at: [0, 4 + R + 0.01, R] })
  function advance(w: ReturnType<typeof make>) {
    w.aim('slide', w.moved('slide') + 100 * STEP)
    w.step()
  }
  for (let i = 0; i < 60; i++) advance(source)
  assert.ok(source.blocked('slide'))
  source.remove('stop')
  source.remove(old)
  source.add({ at: [0, source.moved('slide') + 4 + R + 2, R] })
  const saved = source.save()
  const normal = make()
  normal.load(saved)
  const edited = make()
  edited.put(solid('far', wall([[900, -50], [900, 50]], 4)))
  edited.load(saved, { solidsMayDiffer: true })
  const slowdown = (w: ReturnType<typeof make>) => moverIn((w.save().data as Saved).engine.movers[0]!).slowed
  assert.equal(slowdown(normal), 0)
  assert.equal(slowdown(edited), slowdown(normal))
  for (let i = 1; i <= 30; i++) {
    advance(normal)
    advance(edited)
    assert.equal(edited.moved('slide'), normal.moved('slide'), 'slide at step ' + i)
    assert.deepEqual(edited.balls, normal.balls, 'ball at step ' + i)
  }
})
