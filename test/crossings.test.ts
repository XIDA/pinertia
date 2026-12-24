// `hits` has only bounces. What goes through something is in `crossings`: sensors, and solids that let a ball pass.
import assert from 'node:assert/strict'
import test from 'node:test'
import { near, open, run, sensor, solid, state, STEP, wall } from './support.ts'

test('a ball that passes a gate and a sensor, and bounces from a wall, is in the right list each time', () => {
  // Two walls of one gate, a sensor behind them, and a wall that sends the ball back.
  const physics = open([
    solid('wall', wall([[-60, 60], [60, 60]], 5), { bounce: 1 }), // prettier-ignore
    solid('gate', [wall([[-60, 0], [60, 0]], 1), wall([[-60, 10], [60, 10]], 1)], { decide: () => 'pass' }), // prettier-ignore
    sensor('eye', wall([[-60, 20], [60, 20]], 1)), // prettier-ignore
  ])
  // It needs one step for all of it.
  physics.add(state([0, -20, 20], [0, 24, 0]))
  physics.step()
  assert.deepEqual(physics.hits.map(({ solid: id }) => id), ['wall']) // prettier-ignore
  const seen = physics.crossings.map(({ what, solid: id }) => `${what} ${id}`)
  assert.deepEqual(seen.slice(0, 3), ['pass gate', 'enter eye', 'leave eye'])
  const [pass, enter, leave] = physics.crossings
  assert.ok(pass!.after < enter!.after && enter!.after < leave!.after && leave!.after < physics.hits[0]!.after)
  // Its lower edge is at -1, and the ball has a radius of 13.5.
  assert.ok(near(pass!.after, (20 - 1 - 13.5) / 24000, 1e-9) && near(pass!.speed, 24, 1e-9) && near(pass!.place[1], -1, 1e-9))
  assert.deepEqual([pass, enter, leave].map((one) => Math.round(one!.away[1])), [-1, -1, 1]) // prettier-ignore
  assert.ok(!('what' in physics.hits[0]!) && !('passed' in physics.hits[0]!))
  const saved = physics.save()
  physics.step()
  physics.load(saved)
  assert.deepEqual([physics.hits, physics.crossings], [[], []], 'a save holds no events')
})

test('a pass is reported at any speed, and `decide` hears the same hit as always', () => {
  let heard = 0
  const physics = open([solid('gate', wall([[-60, 0], [60, 0]], 1), { decide: () => (heard++, 'pass') })]) // prettier-ignore
  physics.add(state([0, -14.51, 20], [0, 0.02, 0]))
  let passes = 0
  const hits = run(physics, Math.ceil(1 / STEP), () => (passes += physics.crossings.length))
  assert.deepEqual([hits.length, passes, heard], [0, 1, 1])
})

test('`remove` takes solids and balls, and a number as a text says what is wrong', () => {
  const physics = open([solid('post', wall([[0, 0]])), solid('7', wall([[100, 0]]))])
  const id = physics.add(state([200, 0, 20]))
  assert.throws(
    () => physics.remove(String(id)),
    new RegExp(
      `^PinertiaError: ${id}: this solid does not exist\\.\\nFix: the id of a ball is a number, ${id} and not '${id}'\\.$`,
    ),
  )
  physics.remove(id)
  physics.remove('7')
  physics.remove('post')
  assert.deepEqual([physics.balls, physics.solids], [[], []])
  assert.throws(() => physics.remove('nobody'), /nobody: this solid does not exist[^]*Fix: use one of/)
  assert.throws(() => physics.remove(id), /Fix:/)
})
