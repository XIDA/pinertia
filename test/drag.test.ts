// `world.drag`: all balls lose their speed as in air, by the law of the formula, in 3D and in 2D, and what they lie on holds them as before.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, slope, type World } from '../src/index.ts'
import { insideStep, Watch } from '../src/testing.ts'
import { ballOf, dice, energyOf, floor, near, open, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const free = (drag: number, speed: number): World => {
  const world = open()
  world.drag = drag
  world.add(state(STILL, [speed, 0, 0], [0, 0, 700]))
  return world
}
const go = (world: World, seconds: number, after?: () => void): World => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) (world.step(), after?.())
  return world
}

test('a free ball comes speed / drag far, and never turns around, however strong the drag is', () => {
  for (const drag of [0.1, 0.6, 5, 60, 240, 480, 1000, 1e6, 1e77]) {
    const world = free(drag, 2)
    const steps = Math.round(Math.min(60, 40 / drag + 1) / STEP)
    go(world, steps * STEP, () => assert.ok(ballOf(world).vx >= 0))
    const left = 2000 / (1 + drag * STEP) ** steps
    assert.ok(near(ballOf(world).x, (2000 - left) / drag, 1e-6), `${drag}: ${ballOf(world).x}`)
    assert.equal(Math.round(ballOf(world).sz * 1e6) / 1e6, 700, `${drag}: its spin stays, whatever the way is`)
  }
})

test('after one second, exp(-drag) of the speed is left', () => {
  assert.ok(near(ballOf(go(free(0.6, 2), 1)).vx, 2 * Math.exp(-0.6), 0.001))
  assert.equal(ballOf(go(free(0, 2), 1)).vx, 2)
})

test('a ball that falls gets no faster than gravity / drag, also by its own gravity and together with a force', () => {
  for (const drag of [2, 30, 240, 1000]) {
    const world = open([], [0, -9.81, 0], 3)
    world.drag = drag
    world.add(state(STILL))
    world.add({ ...state([100, 0, 0]), gravity: [0, -3, 0] })
    world.add({ ...state([200, 0, 0]), gravity: STILL, tag: 'pulled' })
    world.force = ({ tag }) => (tag === 'pulled' ? [0, -6, 0] : null)
    go(world, 30 / drag + 0.2)
    const from = world.balls
    go(world, 0.5)
    for (const [i, pull] of [9.81, 3, 6].entries()) {
      const speed = (from[i]!.y - world.balls[i]!.y) / 500
      assert.ok(near(speed, pull / drag, 1e-6), `${drag}: ${speed}, not ${pull / drag}`)
    }
  }
})

test('a ball that rolls on a floor feels 5/7 of it, because its spin drives it on, and it makes no hits', () => {
  const world = open([floor(-500, -500, 5000, 500)], [0, 0, -9.81])
  world.drag = 0.6
  world.add(state([0, 0, R], [1, 0, 0], [0, (1000 / R) * (180 / Math.PI), 0]))
  go(world, 1, () => assert.deepEqual(world.hits, []))
  assert.ok(near(ballOf(world).vx, Math.exp((-5 / 7) * 0.6), 0.002), `${ballOf(world).vx}`)
})

test('what lies stays silent, also on a lift that goes up evenly through strong air', () => {
  const plate = solid('lift', wall([[-60, 0], [60, 0]], 5, 0, 50), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const count = (drag: number): number => {
    const world = open([plate], [0, -9.81, 0])
    world.drag = drag
    world.add(state([0, 5 + R, 25]))
    let hits = 0
    go(world, 0.3)
    // Slowly faster, up to 1 m/s: a lift that starts at once would throw the ball.
    for (let i = 0; i < 240; i++) {
      world.aim('lift', world.moved('lift') + 1000 * STEP * Math.min(1, i / 120))
      world.step()
      if (i > 120) hits += world.hits.length
    }
    assert.ok(near(ballOf(world).y - world.moved('lift'), 5 + R, 0.2), `it is still on it with ${drag}`)
    return hits
  }
  assert.deepEqual([0, 0.6, 10, 60].map(count), [0, 0, 0, 0])
})

test('without drag, or with 0, every bit is as before, and an own ball is no other', () => {
  const game = (drag?: number): string => {
    const world = open([floor(), solid('ring', wall([[-200, -200], [200, -200], [200, 200], [-200, 200], [-200, -200]]))], SLOPE, 6) // prettier-ignore
    if (drag !== undefined) world.drag = drag
    for (let i = 0; i < 6; i++) world.add(state([i * 40 - 100, 0, R], [i - 3, 2, 0]))
    go(world, 2)
    return JSON.stringify(world.balls)
  }
  assert.equal(game(0), game())
  assert.notEqual(game(0.1), game())
})

test('it is in the save, and `load` brings it back with the same bits', () => {
  const world = open([floor()], SLOPE, 4)
  world.drag = 0.7
  for (let i = 0; i < 4; i++) world.add(state([i * 40, 0, R], [i, 1, 0]))
  go(world, 0.3)
  const saved = JSON.parse(JSON.stringify(world.save())) as ReturnType<World['save']>
  const other = open([floor()], STILL, 4)
  other.load(saved)
  assert.equal(other.drag, 0.7)
  assert.deepEqual(go(other, 1).balls, go(world, 1).balls)
})

test('a held ball loses nothing, and a pushed solid neither', () => {
  const crate = solid('crate', { is: 'block', corners: [[80, -20], [120, -20], [120, 20], [80, 20]], round: 2, top: 40 }, { motion: { is: 'pushed', at: [100, 0, 0], mass: 1, brake: 0, within: [[-900, -900], [900, -900], [900, 900], [-900, 900]] } }) // prettier-ignore
  const world = open([crate])
  world.drag = 5
  const ball = world.add(state(STILL, [0, 1, 0]))
  world.push('crate', [0.5, 0, 0])
  world.hold(ball, true)
  go(world, 0.5)
  assert.equal(world.where('crate').velocity[0], 0.5)
  world.hold(ball, false)
  world.step()
  assert.ok(near(ballOf(world).vy, 1 / (1 + 5 * STEP), 1e-9))
})

test('no crowd gets energy from it, and the judge sees no fault, also with presses inside of a step', () => {
  const d = dice(8)
  for (const drag of [0.6, 20, 300, 1000]) {
    const room = solid(
      'room',
      wall(
        [
          [-200, -200],
          [200, -200],
          [200, 200],
          [-200, 200],
          [-200, -200],
        ],
        5,
        0,
        60,
      ),
      { bounce: 0.9 },
    )
    const bat = solid('bat', wall([[0, -100], [70, -100]], 6, 0, 40), { motion: { is: 'hinge', at: [0, -100, 0], stops: [-20, 30], tipSpeed: { up: 5 } } }) // prettier-ignore
    const world = open([floor(-300, -300, 300, 300), room, bat], slope(6.5), 12)
    world.drag = drag
    for (let i = 0; i < 12; i++) world.add(state([-150 + 40 * (i % 6), 20 + 60 * Math.floor(i / 6), R], [d.between(-3, 3), d.between(-3, 3), 0])) // prettier-ignore
    const watch = new Watch(world)
    for (let i = 0; i < 480; i++) {
      if (i % 40 === 0) world.power('bat', i % 80 === 0, d.between(0, STEP))
      assert.equal(watch.step(), undefined, `step ${i} with ${drag}`)
    }
    // Now without anything that gives energy.
    world.power('bat', false)
    go(world, 0.3)
    let before = energyOf(world, slope(6.5))
    for (let i = 0; i < 24; i++) {
      const now = energyOf(go(world, 20 * STEP), slope(6.5))
      assert.ok(now <= before + 1e-4, `from ${before} to ${now} J/kg with ${drag}`)
      before = now
    }
  }
})

test('the judge knows that a press cuts the step, and that the air takes speed again after it', () => {
  const bat = solid('bat', wall([[0, -100], [70, -100]]), { motion: { is: 'hinge', at: [0, -100, 0], stops: [-20, 30], tipSpeed: { up: 5 } } }) // prettier-ignore
  const world = open([bat])
  world.drag = 60
  world.add(state([0, 100, 0], [3, 0, 0]))
  world.power('bat', true, STEP / 2)
  assert.equal(new Watch(world, { inside: insideStep }).step(), undefined)
})

test('a 2D world has it, with the bits of a level 3D world', () => {
  const flat = createWorld({ gravity: [0, -2] })
  const level = createWorld({ gravity: [0, -2, 0] })
  flat.drag = level.drag = 0.9
  flat.put({ id: 'post', shapes: [{ is: 'wall', path: [[0, -60]], thick: 30 }], bounce: 0.6, grip: 0.3 })
  level.put({ id: 'post', shapes: [{ is: 'wall', path: [[0, -60]], thick: 30, bottom: -50, top: 50 }], bounce: 0.6, grip: 0.3 })
  flat.add({ at: [3, 60], velocity: [0, -1] })
  level.add({ at: [3, 60, 0], velocity: [0, -1, 0] })
  for (let i = 0; i < 240; i++) {
    flat.step()
    level.step()
    const [{ x, y, vx, vy }, other] = [flat.balls[0]!, level.balls[0]!]
    assert.deepEqual([x, y, vx, vy], [other.x, other.y, other.vx, other.vy])
  }
  assert.equal(flat.drag, 0.9)
})

test('what is no number from 0 on is refused, and nothing changes it in the middle of a step', () => {
  for (const world of [createWorld(), createWorld({ is2D: true })]) {
    assert.equal(world.drag, 0)
    for (const wrong of [-1, NaN, Infinity, 1e78, '0.6', null, undefined, [0, 1]])
      assert.throws(() => (world.drag = wrong as number), /^PinertiaError: drag: it is [^\n]+\nFix: [^\n]*0 or more/, `${wrong}`)
    assert.equal(world.drag, 0)
  }
  const world = open()
  world.add(state(STILL))
  world.force = () => ((world.drag = 1), null)
  assert.throws(() => world.step(), { code: 'change-in-step' })
})
