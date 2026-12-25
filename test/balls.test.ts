// Balls that are added, held, pushed, pulled, and taken away.
import assert from 'node:assert/strict'
import test from 'node:test'
import { type XYZ } from '../src/index.ts'
import {
  ballOf,
  dice,
  floor,
  isPut,
  near,
  open,
  post,
  R,
  run,
  SLOPE,
  sensor,
  solid,
  state,
  STEP,
  STILL,
  wall,
} from './support.ts'
import { refusesTakenPlaces } from './taken-places.ts'

const DOWN: XYZ = [0, 0, -9.81]
const line = solid('wall', wall([[0, -50], [0, 50]])) // prettier-ignore

test('a ball with spin starts to roll, however it came to its place', () => {
  for (const how of ['added', 'placed', 'held and let go'] as const) {
    const physics = open([floor()], DOWN)
    const spinning = state([0, 200, R], STILL, [0, 5729.58, 0])
    const id = physics.add(how === 'added' ? spinning : state([0, 300, 60]))
    if (how === 'held and let go') physics.hold(id, true)
    if (how !== 'added') physics.place(id, spinning)
    physics.hold(id, false)
    run(physics, 120)
    // A solid ball keeps 2/7 of its spin.
    assert.ok(near(ballOf(physics).vx, (100 * R * 2) / 7 / 1000, 0.002), `${how}: ${ballOf(physics).vx} m/s`)
  }
})

test('a ball follows its own force and the gravity of the table', () => {
  const physics = open()
  const id = physics.add(state(STILL, [0.5, 0.2, 0]))
  physics.force = (ball) => (ball.x < 100 ? [3, 0, 0] : [0, 0, 2])
  const [at, speed] = [
    [0, 0, 0],
    [0.5, 0.2, 0],
  ]
  for (let k = 0; k < 48 * 100; k++) {
    if (at[0]! < 100) speed[0]! += (3 * STEP) / 100
    else speed[2]! += (2 * STEP) / 100
    for (const i of [0, 1, 2]) at[i]! += (speed[i]! * 1000 * STEP) / 100
  }
  run(physics, 48)
  const ball = physics.balls.find((one) => one.id === id)!
  assert.ok(Math.hypot(ball.x - at[0]!, ball.y - at[1]!, ball.z - at[2]!) < 4, `${ball.x}, ${ball.y}, ${ball.z} instead of ${at}`)
  physics.force = null
  physics.gravity = [-1, 0, 0]
  run(physics, 240)
  assert.ok(near(ballOf(physics).vx, ball.vx - 1, 1e-9))
})

test('a magnet that holds a ball at a wall makes no hits and never fires a bumper', () => {
  for (const pull of [13, 24, 40, 80]) {
    const asked: number[] = []
    const side = wall([[0, -200], [0, 200]], 10) // prettier-ignore
    const physics = open([floor(), solid('bumper', side, { decide: ({ speed }) => (asked.push(speed), 'bounce') })], DOWN)
    physics.force = () => [-pull, 0, 0]
    physics.add(state([10 + R, 0, R]))
    const heard = run(physics, 240).filter((hit) => hit.solid === 'bumper')
    assert.equal(heard.length, 0, `${pull} m/s²: ${heard.length} hits`)
    assert.ok(asked.length > 0 && Math.max(...asked) <= 0.05, `${pull} m/s²: the bumper hears ${Math.max(...asked)} m/s`)
    // Under a strong force the ball trembles by a part of a millimeter, which nobody sees.
    assert.ok(near(ballOf(physics).x, 10 + R, 0.7))
  }
})

test('a held ball comes free only where nothing is', () => {
  const physics = open([], STILL, 2)
  const id = physics.add(state([0, 0, 20]))
  assert.equal(physics.hold(id, true), true)
  physics.put(line)
  assert.equal(physics.hold(id, false), false)
  physics.step()
  assert.ok(ballOf(physics).held && ballOf(physics).x === 0)
  physics.switch('wall', false)
  assert.equal(physics.hold(id, false), true)
  assert.equal(physics.switch('wall', true), false)
  assert.equal(isPut(physics, line), false)
  physics.hold(id, true)
  assert.equal(physics.switch('wall', true), true)
  assert.throws(() => physics.place(id, state([1, 0, 20])), /wall is there/)
  physics.place(id, state([60, 0, 20]))
  assert.equal(physics.hold(id, false), true)
  physics.push(id, [-3, 0, 0])
  run(physics, 10)
  assert.ok(ballOf(physics).vx > 0, 'it bounces off the wall')
})

test('a ball can be held inside of a gate that it passes, and goes on', () => {
  const physics = open([{ ...line, decide: () => 'pass' }])
  const id = physics.add(state([60, 0, 20], [-3, 0, 0]))
  while (ballOf(physics).x > 2) physics.step()
  assert.deepEqual(physics.touching(id), [])
  physics.hold(id, true)
  assert.equal(physics.hold(id, false), true)
  run(physics, 10)
  assert.ok(ballOf(physics).x < -60 && ballOf(physics).vx === -3)
})

test('a ball inside of a gate that it passes can be put there again, and is stopped by the gate after it has left', () => {
  const physics = open([{ ...line, decide: ({ away }) => (away[0] > 0 ? 'pass' : 'bounce') }], STILL, 2)
  const id = physics.add(state([60, 0, 20], [-3, 0, 0]))
  while (ballOf(physics).x > 2) physics.step()
  const { x } = ballOf(physics)
  const isFree = (at: XYZ): boolean[] => [physics.isFree(at, R), physics.isFree(at, R, id), physics.room(at, R, id) >= 0]
  assert.deepEqual(isFree([x, 0, 20]), [false, true, true])
  physics.place(id, state([x + 1, 0, 20], [-1, 0, 0]))
  run(physics, 60)
  assert.ok(ballOf(physics).x < -100 && ballOf(physics).vx === -1, 'it goes on through the gate')
  assert.deepEqual(isFree([x, 0, 20]), [false, false, false], 'it has left')
  assert.throws(() => physics.place(id, state([x, 0, 20])), { code: 'place-taken' })
  physics.push(id, [3, 0, 0])
  run(physics, 60)
  assert.equal(ballOf(physics).vx < 0, true, 'from this side, the gate is closed')
  // Outside of the gate, it has forgotten that it passed.
  physics.place(id, state([60, 0, 20], [-3, 0, 0]))
  while (ballOf(physics).x > 2) physics.step()
  physics.place(id, state([-60, 0, 20], [3, 0, 0]))
  run(physics, 60)
  assert.ok(ballOf(physics).x < -60)
})

test('touching names what a ball lies on, in the order of put', () => {
  const corner = solid('corner', wall([[-60, 0], [60, 0]])) // prettier-ignore
  const gone = { ...corner, id: 'switched off' }
  const physics = open([corner, gone, sensor('zone', post(0, 20, 30)), floor()], DOWN)
  physics.switch('switched off', false)
  const id = physics.add(state([0, 5 + R, R]))
  physics.step()
  assert.deepEqual(physics.touching(id), ['corner', 'floor'])
  physics.hold(id, true)
  assert.deepEqual(physics.touching(id), [])
})

test('room is the free space around a place, and an empty table has no floor', () => {
  const physics = open()
  assert.equal(physics.room([0, 0, 0], R), Infinity)
  physics.put(solid('ring', { is: 'arc', at: [0, 0], radius: 100, start: 0, sweep: 360, thick: 20, bottom: 0, top: 40 }))
  assert.ok(near(physics.room([0, 0, 20], R), 90 - R, 1e-9))
  assert.ok(near(physics.room([100, 0, 20], R), -10 - R, 1e-9), 'inside of the wall')
  assert.ok(near(physics.room([0, 160, 20], R), 50 - R, 1e-9))
})

test('a fast ball climbs a ramp above another ball, and a slow one rolls back', () => {
  const ramp = solid('ramp', { is: 'road', path: [[150, 200, 0], [150, 400, 70], [150, 640, 70]], width: 50, side: 25 }) // prettier-ignore
  const physics = open([floor(), ramp], SLOPE, 3)
  const fast = physics.add(state([150, 150, R], [0, 2.6, 0]))
  const below = physics.add(state([150, 520, R]))
  const find = (id: number) => physics.balls.find((ball) => ball.id === id)!
  let [highest, passed] = [0, false]
  for (let k = 0; k < 240 && find(fast).z > highest - 30; k++) {
    physics.step()
    highest = Math.max(highest, find(fast).z)
    if (near(find(fast).y, find(below).y, 20) && find(fast).z - find(below).z > 40) passed = true
  }
  assert.ok(highest > 78 && passed, `${highest} mm high`)
  const slow = physics.add(state([150, 170, R], [0, 0.9, 0]))
  const steps = run(physics, 240)
  assert.ok(find(slow).y < 180 && steps.some((hit) => hit.ball === slow))
})

test('balls and solids come and go while the game runs', () => {
  const d = dice(3)
  const round = solid('round', { is: 'arc', at: [0, 700], radius: 250, start: 0, sweep: 180, thick: 10, bottom: 0, top: 60 })
  const sides = solid('sides', [wall([[-250, 0], [-250, 700]], 5, 0, 60), wall([[250, 700], [250, 0]], 5, 0, 60)]) // prettier-ignore
  const physics = open([floor(), round, sides, solid('bumper', post(0, 600, 25), { decide: () => 1.5 })], SLOPE, 5)
  let extra = 0
  for (let k = 0; k < 2000; k++) {
    if (k % 20 === 0 && physics.balls.length < 5 && physics.room([-150, 640, R], R) > 0) {
      if (physics.balls.every((ball) => Math.hypot(ball.x + 150, ball.y - 640) > 30))
        physics.add(state([-150, 640, R], [d.between(-1, 1), d.between(0, 1), 0]))
    }
    if (k % 75 === 74 && physics.balls.length > 0) physics.remove(d.pick(physics.balls).id)
    if (k % 100 === 0 && isPut(physics, solid('extra', post(d.between(-50, 50), 800, 5)))) extra++
    if (k % 100 === 50 && k < 1950) physics.remove('extra')
    if (k % 100 === 50) isPut(physics, solid('extra', post(0, 800, 5)))
    physics.step()
    for (const { id, x, y, z } of physics.balls) {
      assert.ok(Math.abs(x) < 250 && y < 950 && z > R - 1 && z < 200, `step ${k}: ball at ${x}, ${y}, ${z}`)
      if (y < 40) physics.remove(id)
    }
  }
  assert.ok(extra > 5)
})

test('no ball is put into another ball, and `isFree` says so before', () => refusesTakenPlaces())
