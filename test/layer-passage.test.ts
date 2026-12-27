// A layer change must use the changing ball's own passage state.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'
import type { Saved } from '../src/world/saved.ts'

test('a step in another world cannot change saved contacts after a layer change', () => {
  const rail = (id: string, x: number) => ({
    id, shapes: [{ is: 'wall', path: [[x, 0], [x + 100, 0]], thick: 4 }] as const, bounce: 0, grip: 0,
  })
  function run(interrupt: boolean) {
    const w = createWorld({ gravity: [0, -9.81] })
    w.put(rail('left', -100))
    w.put({ ...rail('right', 0), decide: () => 'pass' })
    const id = w.add({ at: [0.1, 20], radius: 13.5, velocity: [0, -2] })
    const other = createWorld({ is2D: true })
    other.put(rail('remote', 0))
    other.add({ at: [40, 50], velocity: [0, -24], radius: 13.5 })
    w.step()
    const before = w.save()
    if (interrupt) {
      other.step()
      assert.equal(other.hits[0]?.solid, 'remote')
    }
    assert.equal(w.change(id, { layer: 1 }), true)
    return { before, after: w.save() }
  }
  const alone = run(false)
  const interrupted = run(true)
  assert.equal((alone.before.data as Saved).engine.contacts.length, 1)
  assert.equal((alone.after.data as Saved).engine.contacts.length, 1)
  assert.deepEqual(interrupted.before, alone.before)
  assert.deepEqual(interrupted.after, alone.after)
})
