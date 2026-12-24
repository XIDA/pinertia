// The boxes around solids save time and garbage. They may never change an answer.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XYZ } from '../src/index.ts'
import { boxAround, isFarFrom } from '../src/world/box.ts'
import { reference } from '../src/testing/reference.ts'
import { dice, floor, open, R, solid, state, wall } from './support.ts'

const solids: Solid[] = [
  floor(-200, -200, 200, 300),
  solid('bend', { is: 'arc', at: [0, 100], radius: 150, start: 20, sweep: 140, thick: 10, bottom: 0, top: 60 }),
  solid('thinner', { ...wall([[-100, 0], [40, 60]], 12, 3, 30), thickEnd: 8 } as Solid['shapes'][number]), // prettier-ignore
  solid('road', { is: 'road', path: [[80, -100, 0], [120, 60, 50], [20, 160, 80]], width: 50, side: 25 }), // prettier-ignore
  solid('two', [wall([[-150, 200], [-150, 250]], 2, 0, 90), wall([[150, -150]], 20)]), // prettier-ignore
]

test('a solid is farther away than its box says', () => {
  const d = dice(5)
  let [far, near] = [0, 0]
  for (const { id, shapes } of solids) {
    const box = boxAround(shapes)
    const exact = shapes.map(reference)
    for (let i = 0; i < 3000; i++) {
      const at: XYZ = [d.between(-400, 400), d.between(-400, 500), d.between(-50, 200)]
      const nearest = Math.min(...exact.map((distance) => distance(at)))
      const distance = d.between(0, 300)
      if (!isFarFrom(box, at, distance)) near++
      else {
        far++
        assert.ok(nearest > distance - 1e-9, `${id} at ${at.join()}`)
      }
      assert.ok(!isFarFrom(box, at, Math.max(0, nearest) + 1e-9), `${id} at ${at.join()}`)
    }
  }
  assert.ok(far > 3000 && near > 3000, `${far} far and ${near} near`)
})

test('room and touching are the same as for each solid alone', () => {
  const d = dice(6)
  const all = open(solids)
  const alone = solids.map((one) => open([one]))
  for (let i = 0; i < 4000; i++) {
    const at: XYZ = [d.between(-300, 300), d.between(-300, 400), d.between(0, 120)]
    assert.equal(all.room(at, R), Math.min(...alone.map((physics) => physics.room(at, R))))
  }
  let touched = 0
  for (let i = 0; i < 4000; i++) {
    // Down to the surface below, so that most of them touch something.
    const at: XYZ = [d.between(-190, 190), d.between(-190, 290), d.between(0, 120)]
    const near: XYZ = [at[0], at[1], at[2] - all.room(at, R)]
    if (!all.isFree(near, R)) continue
    const id = all.add(state(near))
    const expected = solids.filter((_, k) => alone[k]!.room(near, R) < 0.5).map((one) => one.id)
    if (expected.length) touched++
    assert.deepEqual([...all.touching(id)].sort(), expected.sort())
    all.remove(id)
  }
  assert.ok(touched > 200, `only ${touched} touched something`)
})
