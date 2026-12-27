// Queries and shots must see the current fixed geometry without a save to refresh it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type XY } from '../src/index.ts'
import { dice } from './support.ts'

const rail = (id: string, path: XY[]) => ({ id, shapes: [{ is: 'wall', path, thick: 4 }] as const, bounce: 1, grip: 0 })
const left = rail('left', [[-100, 0], [0, 0]])
const right = rail('right', [[0, 0], [100, 0]])

for (const op of ['remove', 'replace', 'switch', 'move']) {
  test('ahead and the next shot see the exposed cap after ' + op, () => {
    const run = (fresh: boolean) => {
      const w = createWorld({ is2D: true })
      w.put(left)
      if (!fresh) {
        w.put(right)
        w.save()
        if (op === 'remove') w.remove('right')
        if (op === 'switch') w.switch('right', false)
      }
      if (op === 'replace') w.put(rail('right', [[300, 0]]))
      if (op === 'move') w.put(rail('right', [[300, 0], [400, 0]]))
      const ahead = w.ahead([8, 50], [0, -100], 13.5)
      assert.equal(ahead?.solid, 'left')
      assert.ok(Math.abs(ahead!.at[1] - Math.sqrt(15.5 ** 2 - 8 ** 2)) < 0.00001)
      const id = w.add({ at: [8, 50], velocity: [0, -24], radius: 13.5 })
      w.step()
      assert.equal(w.hits[0]?.solid, 'left')
      return [ahead, w.ball(id), w.hits]
    }
    assert.deepEqual(run(false), run(true))
  })
}

test('overlapping posts and rails agree with a fresh world after a change', () => {
  const d = dice(23)
  for (let i = 0; i < 6; i++) {
    const x = d.between(-5, 5)
    const run = (fresh: boolean) => {
      const w = createWorld({ is2D: true })
      w.put(left)
      if (!fresh) {
        w.put(right)
        w.step()
        w.remove('right')
      }
      w.put(rail('post', [[0, 0]]))
      w.put(rail('copy', [[0, 0]]))
      const ahead = w.ahead([x, 50], [0, -100], 13.5)
      const id = w.add({ at: [x, 50], velocity: [0, -24], radius: 13.5 })
      w.step()
      return [ahead, w.hits, w.ball(id)]
    }
    assert.deepEqual(run(false), run(true))
  }
})
