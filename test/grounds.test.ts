// Sand, grass, and ice: areas that change only the brake of the floor under them.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Sensor, Solid, XY, XYZ } from '../src/index.ts'
import { ballOf, floor, near, open, R, run, SLOPE, solid, state, STEP, wall } from './support.ts'

const LEVEL: XYZ = [0, 0, -9.81]
const table = (brake: number): Solid => ({ ...floor(-3000, -3000, 9000, 3000), brake, grip: 0.5 })
const ground = (id: string, x0: number, x1: number, brake: number, z = 0, y1 = 500): Sensor =>
  ({ id, sensor: true, brake, shapes: [{ is: 'floor', outline: [[x0, -500], [x1, -500], [x1, y1], [x0, y1]], z }] }) // prettier-ignore
const rolling = (v: number): XYZ => [0, ((v / (R / 1000)) * 180) / Math.PI, 0]
/** How much slower a rolling ball gets in a tenth of a second, as a brake. Not from the first step on: it only holds half of the push. */
function brakeNow(physics: World): number {
  physics.step()
  const before = ballOf(physics).vx
  run(physics, 0.1 / STEP)
  return (before - ballOf(physics).vx) / 0.1 / 9.81
}
function roll(solids: readonly (Solid | Sensor)[], x = 0): World {
  const physics = open(solids, LEVEL)
  physics.add(state([x, 0, R], [2, 0, 0], rolling(2)))
  return physics
}

test('where a ground lies, only its brake counts, a larger or a smaller one, in any order', () => {
  const [grass, ice, stone] = [ground('grass', 500, 1000, 0.2), ground('ice', 1000, 1500, 0), table(0.02)]
  for (const solids of [
    [stone, grass, ice],
    [ice, grass, stone],
  ]) {
    for (const [x, brake] of [
      [0, 0.02],
      [500 - 250, 0.02],
      [510, 0.2],
      [1010, 0],
      [1510, 0.02],
    ] as const)
      // prettier-ignore
      assert.ok(near(brakeNow(roll(solids, x)), brake, 0.0005), `at ${x}`)
  }
})

test('a ball rolls over the edge of a ground without a hit, a hop, or an event', () => {
  const physics = roll([table(0), ground('grass', 100, 400, 0.05)])
  for (let i = 0; i < 1 / STEP; i++) {
    physics.step()
    assert.deepEqual(physics.hits, [])
    assert.ok(near(ballOf(physics).z, R, 1e-6))
  }
  assert.ok(ballOf(physics).x > 1000)
  assert.deepEqual(physics.touching(1), ['floor'])
})

test('a ground lies only on the floor of its own height', () => {
  const above = ground('grass', -400, 1400, 0.2, 60)
  assert.ok(near(brakeNow(roll([table(0), above])), 0, 1e-6))
  const upstairs: Solid = { ...solid('upstairs', { is: 'floor', z: 60, outline: [[-400, -400], [1400, -400], [1400, 400], [-400, 400]] }), grip: 0.5 } // prettier-ignore
  const physics = open([table(0), upstairs, above], LEVEL)
  physics.add(state([0, 0, 60 + R], [2, 0, 0], rolling(2)))
  assert.ok(near(brakeNow(physics), 0.2, 0.0005))
})

test('a ground can be switched off and on, replaced, and removed, and a saved game knows it', () => {
  const build = () => open([table(0), ground('grass', -500, 5000, 0.1)], LEVEL)
  const physics = build()
  physics.add(state([0, 0, R], [2, 0, 0], rolling(2)))
  assert.ok(near(brakeNow(physics), 0.1, 0.0005))
  assert.ok(physics.switch('grass', false))
  assert.ok(near(brakeNow(physics), 0, 1e-6))
  const other = build()
  other.load(JSON.parse(JSON.stringify(physics.save())))
  for (const one of [physics, other]) {
    assert.ok(near(brakeNow(one), 0, 1e-6))
    assert.ok(one.switch('grass', true), 'a ball that is there does not stop it')
    assert.ok(near(brakeNow(one), 0.1, 0.0005))
  }
  assert.deepEqual(other.balls, physics.balls)
  physics.put(ground('grass', -500, 5000, 0.03))
  assert.ok(near(brakeNow(physics), 0.03, 0.0005))
  physics.remove('grass')
  assert.ok(near(brakeNow(physics), 0, 1e-6))
})

test('a ball that lay on grass in a corner rolls away as soon as the grass is gone', () => {
  // In a corner, the brake of the last step is the first guess for the next one.
  const rail = solid('rail', wall([[-5, -500], [-5, 500]], 5, 0, 60), { grip: 0 }) // prettier-ignore
  const grass = ground('grass', -100, 400, 0.4)
  const physics = open([table(0), rail, grass], [-0.5, SLOPE[1], SLOPE[2]])
  physics.add(state([R, 0, R]))
  run(physics, 1 / STEP)
  assert.ok(near(ballOf(physics).y, 0, 1e-6), 'it lies there')
  physics.switch('grass', false)
  run(physics, 0.5 / STEP)
  assert.ok(near(ballOf(physics).vy, (5 / 7) * SLOPE[1] * 0.5, 0.01), `${ballOf(physics).vy} m/s`)
})

test('two grounds may touch at a long edge whose corner is rounded', () => {
  const of = (id: string, outline: readonly XY[]): Sensor => ({
    ...ground(id, 0, 1, 0.1),
    shapes: [{ is: 'floor', z: 0, outline }],
  })
  const below = of('below', [[0, 0], [1000, 333], [1000, 0]]) // prettier-ignore
  // 233 is rounded from 233.1, so its corner lies 0.095 mm inside of the other one.
  const above = of('above', [[0, 0], [700, 233], [1000, 333], [0, 900]]) // prettier-ignore
  open([table(0), below, above])
  const deeper = of('deeper', [[0, 0], [700, 232.8], [1000, 333], [0, 900]]) // prettier-ignore
  assert.throws(() => open([table(0), below, deeper]), /deeper: this ground lies on the ground below[^]*Fix:/)
})

test('grounds that cannot work are refused', () => {
  const grass = ground('grass', 0, 500, 0.1)
  const refused = (solids: readonly (Solid | Sensor)[], why: RegExp) => assert.throws(() => open([table(0), ...solids]), why)
  refused([grass, ground('sand', 400, 900, 0.2)], /sand: this ground lies on the ground grass[^]*Fix:/)
  refused([ground('sand', 100, 200, 0.2, 0, 0), grass], /grass: this ground lies on the ground sand[^]*Fix:/)
  open([table(0), grass, ground('sand', 500, 900, 0.2), ground('high', 0, 500, 0.2, 60)])
  const three: XY[] = [[400, 600], [600, 400], [600, 600]] // prettier-ignore
  open([table(0), grass, { ...grass, id: 'beside', shapes: [{ is: 'floor', z: 0, outline: three }] }])
  refused([{ ...grass, shapes: [wall([[0, 0]], 50)] }], /has a shape that is no floor[^]*Fix:/)
  refused([{ ...grass, motion: { is: 'slide', along: [1, 0, 0] } }], /a ground cannot move[^]*Fix:/)
})
