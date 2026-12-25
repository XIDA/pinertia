// A direction with three or four digits is not exactly 1 long. The world makes it exact, or each bounce on a solid that moves along it would change the speed.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, type Motion, type Solid, type XYZ } from '../src/index.ts'
import { gapTo } from '../src/testing/reference.ts'
import { Watch } from '../src/testing/watch.ts'
import { ballOf, near, open, R, solid, state, STILL, wall } from './support.ts'

const HALF = Math.SQRT1_2
const ROUNDED: readonly [given: XYZ, exact: XYZ][] = [
  [[1.0009, 0, 0], [1, 0, 0]], // prettier-ignore
  [[0.7075, 0.7075, 0], [HALF, HALF, 0]], // prettier-ignore
  [[0.707, 0.707, 0], [HALF, HALF, 0]], // prettier-ignore
  [[0.577, 0.577, 0.577], [Math.sqrt(1 / 3), Math.sqrt(1 / 3), Math.sqrt(1 / 3)]], // prettier-ignore
]
const slide = (along: XYZ): Motion => ({ is: 'slide', along })
const turn = (axis: XYZ): Motion => ({ is: 'turn', at: [0, 0, 0], axis })
const hinge = (axis: XYZ): Motion => ({ is: 'hinge', at: [0, 0, 0], stops: [0, 30], axis })
/** Two walls that face each other, as one solid. */
const lane = (motion: Motion): Solid =>
  solid('lane', [wall([[-40, -900], [-40, 900]], 5, -400, 400), wall([[40, -900], [40, 900]], 5, -400, 400)], { bounce: 1, grip: 0, motion }) // prettier-ignore

for (const [name, motion] of Object.entries({ slide, turn, hinge }))
  test(`a ball between two walls with a rounded direction of a ${name} keeps its speed`, () => {
    for (const [given] of ROUNDED) {
      const solids = [lane(motion(given))]
      const world = open(solids)
      world.add(state([0, 0, 0], [3, 0, 0]))
      const watch = new Watch(world, { solids })
      for (let step = 0; step < 240; step++) assert.equal(watch.step(), undefined, `${given}, step ${step}`)
      const { vx, vy, vz } = ballOf(world)
      // A hinge without a coil gives way and takes some of the speed. It never gives any.
      const speed = Math.hypot(vx, vy, vz)
      if (name === 'hinge') assert.ok(speed < 3 + 1e-9, `${given}: ${speed} m/s`)
      else assert.ok(near(speed, 3, 1e-9), `${given}: ${speed} m/s`)
    }
  })

test('the solver, the questions, and the judge see a solid with a rounded direction in the same place', () => {
  for (const [given, exact] of ROUNDED)
    for (const motion of [slide, turn]) {
      const bar = (along: XYZ): Solid => solid('bar', wall([[-300, 200], [300, 200]]), { motion: motion(along) }) // prettier-ignore
      const [world, right] = [open([bar(given)]), open([bar(exact)])]
      for (let step = 0; step < 100; step++)
        for (const one of [world, right]) {
          one.aim('bar', one.moved('bar') + 1)
          one.step()
        }
      for (const at of [
        [0, 150, 20],
        [250, 300, 60],
        [-200, 100, 10],
      ] as XYZ[]) {
        // prettier-ignore
        const room = right.room(at, 0)
        assert.ok(near(world.room(at, 0), room, 1e-9), `${given}: ${world.room(at, 0)} and not ${room} mm`)
        assert.ok(near(gapTo(bar(given))(at, 100), room, 1e-6), `the judge says ${gapTo(bar(given))(at, 100)} and not ${room} mm`)
      }
    }
})

test('a direction that is exact but for rounding stays as it is, so a table can be put again', () => {
  for (const angle of [0, 10, 45, 123.4]) {
    const along: XYZ = [Math.cos(angle), Math.sin(angle), 0]
    const world = open([solid('door', wall([[0, 0], [9, 0]]), { motion: slide(along) })]) // prettier-ignore
    assert.deepEqual(world.solids[0]!.motion, slide(along))
  }
  for (const [given] of ROUNDED) {
    const world = open([lane(slide(given))])
    const next = createWorld()
    for (const one of world.solids) next.put(one)
    assert.deepEqual(next.solids, world.solids)
    next.load(world.save())
  }
  assert.deepEqual(STILL, [0, 0, 0])
  assert.ok(R > 0)
})
