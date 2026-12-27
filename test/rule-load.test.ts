// Rule callbacks must see the same step after a load as during uninterrupted play.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'

test('a rule cannot read a stale hit on a different wall after a save', () => {
  const w = createWorld({ is2D: true })
  const wall = (x: number) => ({ is: 'wall', path: [[x, 0], [x + 100, 0]], thick: 4 } as const)
  w.put({ id: 'first', shapes: [wall(0)], bounce: 1, grip: 0 })
  w.put({ id: 'second', shapes: [wall(200)], bounce: 1, grip: 0, decide: () => w.hits.length ? 'pass' : 'bounce' })
  w.add({ at: [50, 30], velocity: [0, -6] })
  const id = w.add({ at: [250, 55], velocity: [0, -6] })
  w.step()
  assert.equal(w.hits[0]?.solid, 'first')
  const saved = w.save()
  w.step()
  const speed = w.ball(id)!.vy
  w.load(saved)
  w.step()
  assert.equal(speed, w.ball(id)!.vy)
  assert.ok(speed > 0)
})
