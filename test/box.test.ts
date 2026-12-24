// The boxes around solids save time and garbage. They may never change an answer.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XY, XYZ } from '../src/index.ts'
import { boxAround, isFarFrom } from '../src/world/box.ts'
import { gapTo, reference } from '../src/testing/reference.ts'
import { dice, floor, near, open, R, solid, state, wall } from './support.ts'

const solids: Solid[] = [
  floor(-200, -200, 200, 300),
  solid('bend', { is: 'arc', at: [0, 100], radius: 150, start: 20, sweep: 140, r: 5, from: 0, to: 60 }),
  solid('thinner', { ...wall([[-100, 0], [40, 60]], 12, 3, 30), rEnd: 4 } as Solid['shapes'][number]), // prettier-ignore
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
    all.take(id)
  }
  assert.ok(touched > 200, `only ${touched} touched something`)
})

test('a place inside of several solids is as deep as in the deepest one, in whatever order they came', () => {
  const posts = [solid('thin', wall([[0, 0]], 5, 0, 60)), solid('thick', wall([[0, 0]], 40, 0, 60))]
  for (const order of [posts, posts.toReversed()]) assert.equal(open(order).room([0, 0, 30], 1), -31)

  const d = dice(8)
  let [deep, moved] = [0, 0]
  for (let seed = 0; seed < 300; seed++) {
    const crowd = Array.from({ length: 5 }, (_, k) => {
      const at = (): XY => [d.between(-50, 50), d.between(-50, 50)]
      return solid(`${k}`, wall(d.next() < 0.5 ? [at()] : [at(), at()], d.between(5, 40), 0, d.between(40, 90)))
    })
    const [one, other] = [open(crowd), open(crowd.toReversed())]
    const exact = crowd.map((each) => gapTo(each))
    for (let i = 0; i < 20; i++) {
      const at: XYZ = [d.between(-90, 90), d.between(-90, 90), d.between(5, 60)]
      const gaps = exact.map((gap) => gap(at))
      const room = one.room(at, 1)
      assert.equal(room, other.room(at, 1))
      assert.ok(near(room, Math.min(...gaps) - 1, 1e-6))
      if (gaps.filter((gap) => gap < 0).length > 1) deep++
      const [place, same] = [one, other].map((world) => world.fit(at, 6, 3))
      assert.equal(place === null, same === null)
      if (place && same)
        assert.ok(
          place.every((x, k) => near(x, same[k]!, 1e-5)),
          `${place} and ${same}`,
        )
      if (place && place.some((x, k) => x !== at[k])) moved++
    }
  }
  assert.ok(deep > 500 && moved > 50, `${deep} were in several solids, and ${moved} moved`)
})
