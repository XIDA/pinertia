// A floor may have more corners than it needs: on its straight sides, or one of them twice. It is the same floor, for a ball and for the judge.
// And the judge always ends, whatever it is asked.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XY, XYZ } from '../src/index.ts'
import { gapTo, Watch } from '../src/testing.ts'
import { played } from './played.ts'
import { floor, near, open, R, SLOPE, solid, state } from './support.ts'

const level = (...outline: XY[]): Solid => solid('floor', { is: 'floor', z: 0, outline }) // prettier-ignore
const leaning = (...outline: XY[]): Solid =>
  solid('floor', { is: 'floor', outline: outline.map(([x, y]): XYZ => [x, y, x * 0.1 + y * 0.2]) })

const PLAIN: XY[] = [[-100, -100], [100, -100], [100, 100], [-100, 100]] // prettier-ignore
const OUTLINES: Record<string, XY[]> = {
  'after the first corner': [[-100, -100], [0, -100], [100, -100], [100, 100], [-100, 100]],
  'before the first corner': [[-100, -100], [100, -100], [100, 100], [-100, 100], [-100, 0]],
  'as the first corner': [[0, -100], [100, -100], [100, 100], [-100, 100], [-100, -100]],
  'many on one side': [[-100, -100], [-50, -100], [0, -100], [50, -100], [100, -100], [100, 100], [-100, 100]],
  'on all sides': [[0, -100], [100, -100], [100, 0], [100, 100], [0, 100], [-100, 100], [-100, 0], [-100, -100]],
} // prettier-ignore
/** Only a floor that leans takes them. */
const TWICE: Record<string, XY[]> = {
  'the first corner again at the end': [...PLAIN, PLAIN[0]!],
  'the first corner twice': [PLAIN[0]!, ...PLAIN],
}

for (const [build, outlines] of [
  [level, OUTLINES],
  [leaning, { ...OUTLINES, ...TWICE }],
] as const)
  // prettier-ignore
  for (const [name, outline] of Object.entries(outlines))
    test(`a ${build === level ? 'level' : 'leaning'} floor with corners on a line is the same floor: ${name}`, () => {
      const [plain, more] = [build(...PLAIN), build(...outline)]
      const worlds = [plain, more].map((one) => open([one], SLOPE))
      const watch = new Watch(worlds[1]!, [more])
      const [exact, seen] = [gapTo(plain), gapTo(more)]
      for (const at of [[0, 0, 20], [0, -100, 5], [0, -120, 0], [-130, 10, -9], [20, 30, -40]] as const) {
        assert.ok(near(seen(at), exact(at), 1e-9))
        assert.ok(near(worlds[1]!.room(at, 1), exact(at) - 1, 1e-9))
      } // prettier-ignore
      // It bounces, rolls, and falls over the side.
      const ids = worlds.map((world) => world.add(state([10, 20, 60], [0.05, 0, 0])))
      let hits = 0
      for (let step = 0; step < 200; step++) {
        worlds[0]!.step()
        assert.equal(watch.step(), undefined)
        const [one, other] = worlds.map((world, i) => world.ball(ids[i]!)!)
        assert.ok(near(one!.x, other!.x, 0.01) && near(one!.y, other!.y, 0.01) && near(one!.z, other!.z, 0.01), `step ${step}`)
        hits += worlds[1]!.hits.length
      }
      assert.ok(hits > 1)
    })

test('a floor that is no more than a line is refused', () => {
  for (const one of [level([0, 0], [1e6, 0], [5e5, 1e-7]), leaning([0, 0], [1e5, 0], [5e4, 1e-7])])
    assert.throws(() => open([one]), /has no area|lies on one line/)
})

test('a wall of a road that nobody sees is refused', () => {
  const road = (side: number): Solid => solid('road', { is: 'road', path: [[0, 0, 0], [0, 100, 0]], width: 40, side }) // prettier-ignore
  assert.throws(() => open([road(1e-200)]), /side of the road is 1e-200[^]*Fix: use 0, or at least 0.001/)
  open([road(0)])
  open([road(0.001)])
})

test('a judge that cannot say how far a ball is from a solid says so, and does not try for ever', () => {
  const at = { balls: { 1: [0, 0, R] as const } }
  const broken = solid('broken', { is: 'floor', z: 0, outline: [[0, 0], [NaN, 0], [9, 9]] }) // prettier-ignore
  assert.match(played([broken], at, at).watch.step()!, /nobody knows how far ball 1 is from broken/)
  const slide = (q: number) => played([{ ...floor(), motion: { is: 'slide', along: [0, 0, 1] } }], { ...at, q: 0 }, { ...at, q })
  for (const q of [NaN, Infinity, -1e300]) assert.match(slide(q).watch.step()!, /ball 1 .*floor/)
})

test('a judge does not follow a ball for hours', () => {
  const wall = solid('wall', { is: 'floor', z: 0, outline: [[-1e12, -50], [1e12, -50], [1e12, 50], [-1e12, 50]] }) // prettier-ignore
  assert.match(played([wall], { balls: { 1: [0, 0, R] } }, { balls: { 1: [1e11, 0, R] } }).watch.step()!, /too far to follow/)
})
