// Skipping pair work with one ball must not lose the first collision or repeat it after removal.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'

test('one ball, a first hit, then one ball again', () => {
  const w = createWorld({ is2D: true })
  w.add({ at: [0, 0] })
  w.step()
  const other = w.add({ at: [28, 0], velocity: [-1, 0] })
  w.step()
  assert.equal(w.ballHits.length, 1)
  w.remove(other)
  w.step()
  assert.equal(w.ballHits.length, 0)
})
