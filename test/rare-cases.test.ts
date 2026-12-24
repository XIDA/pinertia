// Rare cases that need care: a hit on a raised flipper, a round wall, a motor that nothing needs, and steps that end early.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { ballOf, dice, flipper, floor, open, R, SLOPE, solid, state, STEP, wall } from './support.ts'

/** The state of the solver. The interface hides it, but two of the faults need a limit or a part that no game can make. */
const worldOf = (physics: World): SolverWorld => (physics as unknown as { solver: SolverWorld }).solver

test('a raised flipper that is hit gives way as far as its motor allows, at any moment of a step', () => {
  const [tip, along, speed, bounce, tipSpeed] = [0.081, 0.055, 8, 0.5, 9]
  const angle = 25 * (Math.PI / 180)
  const up = [-Math.sin(angle), Math.cos(angle)] as const
  // By hand, for a flipper as heavy as a ball: the turning speed after the hit, and the way until the motor has stopped it.
  const inertia = tip * tip
  const push = ((1 + bounce) * speed) / (1 + (along * along) / inertia)
  const turning = (push * along) / inertia
  const motor = (tipSpeed / tip) ** 2 / (4 * angle)
  const wanted = ((turning * turning) / (2 * motor)) * (180 / Math.PI)

  for (let k = 0; k < 8; k++) {
    const bat = { ...flipper('bat', 0, 0, 1, { tipWeight: 1, tipSpeed: { up: tipSpeed, down: 3 } }), bounce, grip: 0 }
    const physics = open([bat])
    physics.power('bat', true)
    for (let i = 0; i < 60; i++) physics.step()
    const far = 9 + R + 20 + (k / 8) * speed * 1000 * STEP
    const [x, y] = [along * 1000 * up[1] + up[0] * far, -along * 1000 * up[0] + up[1] * far]
    physics.add(state([x, y, 17], [-up[0] * speed, -up[1] * speed, 0]))
    let lowest = 25
    for (let i = 0; i < 40; i++) {
      physics.step()
      lowest = Math.min(lowest, physics.moved('bat'))
    }
    // It is seen only 240 times a second, so the lowest place can be missed by up to 0.8 degrees, but never passed.
    const way = 25 - lowest
    assert.ok(way < wanted + 0.05 && way > wanted - 0.8, `hit ${k}: ${way.toFixed(2)} instead of ${wanted.toFixed(2)} degrees`)
    physics.free()
  }
})

test('a ball that left a round wall bounces there like a new ball', () => {
  const ring = solid('ring', { is: 'arc', at: [0, 0], radius: 255, start: 0, sweep: 360, thick: 10, bottom: -50, top: 50 }, { grip: 0 })
  for (let speed = 2; speed < 9; speed += 0.5) {
    const after: number[][] = []
    for (const isNew of [false, true]) {
      const physics = open([ring])
      let id = physics.add(state([0, -(250 - R), 0], [speed, 0, 0]))
      for (let i = 0; i < 20; i++) physics.step()
      const { x, y } = ballOf(physics)
      const far = Math.hypot(x, y)
      physics.push(id, [-x / far, -y / far, 0])
      physics.step()
      const ball = ballOf(physics)
      if (isNew) {
        physics.remove(id)
        id = physics.add(state([ball.x, ball.y, ball.z], [ball.vx, ball.vy, ball.vz], [ball.sx, ball.sy, ball.sz]))
      }
      const hasTurned = (): boolean => Math.hypot(ballOf(physics).vx - ball.vx, ballOf(physics).vy - ball.vy) > 1e-6
      for (let i = 0; i < 200 && !hasTurned(); i++) physics.step()
      assert.ok(hasTurned(), 'it never came back to the wall')
      after.push([ballOf(physics).vx, ballOf(physics).vy])
      physics.free()
    }
    const [old, fresh] = after as [number[], number[]]
    const apart = Math.hypot(old[0]! - fresh[0]!, old[1]! - fresh[1]!)
    assert.ok(apart < 1e-6, `at ${speed} m/s the bounce differs by ${apart.toFixed(4)} m/s`)
  }
})

test('a part that code moves needs no motor: a leftover motor makes no wrong numbers', () => {
  for (let i = 0; i < 24; i++) {
    const d = dice(i + 7)
    // Three balls in zigzag, in a shaft that is `loose` mm wider than a ball, lie on a plunger.
    const loose = d.between(0.5, 17)
    const sides = [-1, 1].map((side) => solid(`side${side}`, wall([[side * (R + loose / 2 + 5.5), -40], [side * (R + loose / 2 + 5.5), 400]]))) // prettier-ignore
    const plunger = solid('plunger', wall([[-R, 0], [R, 0]], 2, 0, 36), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
    const physics = open([floor(), ...sides, plunger], SLOPE, 3)
    const higher = Math.sqrt(4 * R * R - loose * loose) + 0.01
    for (let k = 0; k < 3; k++) physics.add(state([((k % 2 ? 1 : -1) * loose) / 2, 2 + R + 0.05 + k * higher, R]))
    // No game can give both. With stops, the push of the motor may not be divided by the weight of the part, which is endless.
    Object.assign(worldOf(physics).movers[0]!, { pushOn: 15, pushOff: -15, low: 0, high: 0.03 })
    const fast = d.pick([0.05, 0.3, 1, 3])
    let way = 0
    for (let k = 0; k < 400; k++) {
      if (k % 12 === 0) way = d.between(-fast, fast)
      // Up to 5 mm more than the stop: then the part arrives there in the middle of a step.
      physics.aim('plunger', Math.max(-5, Math.min(35, physics.moved('plunger') + way)))
      physics.step()
      for (const { x, vx, vy, vz } of physics.balls)
        assert.ok(Number.isFinite(x + vx + vy + vz), `shaft ${i}, step ${k}: ${x}, ${vx}, ${vy}, ${vz}`)
    }
    physics.free()
  }
})

test('a step that gives up gives no speed for the time that did not pass', () => {
  const physics = open([floor()], [0, 0, -9.81])
  physics.add(state([0, 0, R + 10]))
  const world = worldOf(physics)
  world.maxEvents = 0
  let fastest = 0
  for (let i = 0; i < 240; i++) {
    physics.step()
    fastest = Math.max(fastest, Math.abs(ballOf(physics).vz))
    assert.ok(ballOf(physics).z > R - 0.001, `step ${i}: the ball is in the floor`)
  }
  assert.ok(world.stepsGivenUp > 200, 'no step gave up')
  // A fall of 10 mm.
  assert.ok(fastest < Math.sqrt(2 * 9.81 * 0.01) + 0.01, `the ball has ${fastest.toFixed(2)} m/s`)
})

test('a ball that waits in a jam gets no spin', () => {
  const lane = solid('lane', wall([[0, 70], [90, 70]]), { grip: 0.8 }) // prettier-ignore
  let waits = 0
  for (let x = 30; x < 70; x += 2.5) {
    const physics = open([{ ...flipper('bat', 0, 0, 1, { tipWeight: 1 }), grip: 0.8 }, lane, { ...floor(), grip: 0.8 }], SLOPE)
    physics.add(state([x, 45, R]))
    const world = worldOf(physics)
    // So few contacts for a step that the ball often waits while the flipper presses it against the wall.
    world.maxEvents = 3
    physics.power('bat', true)
    const spin = (): number => Math.hypot(ballOf(physics).sx, ballOf(physics).sy, ballOf(physics).sz)
    for (let i = 0; i < 240; i++) {
      const before = spin()
      physics.step()
      if (!world.balls[0]!.held) continue
      waits++
      assert.ok(spin() < before + 1e-6, `x ${x}, step ${i}: ${before.toFixed(0)} to ${spin().toFixed(0)} degrees a second`)
    }
    physics.free()
  }
  assert.ok(waits > 100, `the ball waited only ${waits} times`)
})
