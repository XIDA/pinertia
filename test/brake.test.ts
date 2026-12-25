// The loss while rolling: how far a ball rolls, where it lies still, and that it never gets energy from it.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Sensor, Solid, XYZ } from '../src/index.ts'
import { partsOf, WORLD_AXES } from '../src/world/shapes.ts'
import { ballOf, dice, energyOf, floor, near, open, R, SLOPE, sensor, solid, state, STEP, wall } from './support.ts'

const LEVEL: XYZ = [0, 0, -9.81]
/** With a grip of 0.5, because friction slows the ball: with 0.2, a brake above 0.2 would slow no more. */
const ground = (brake: number, more: Partial<Solid> = {}): Solid => ({
  ...floor(-3000, -3000, 9000, 3000),
  brake,
  grip: 0.5,
  ...more,
})
/** Spin of a ball that rolls with `v` m/s, in degrees per second. */
const rolling = (v: number): number => ((v / (R / 1000)) * 180) / Math.PI
const speedOf = (physics: World): number => Math.max(...physics.balls.map(({ vx, vy, vz }) => Math.hypot(vx, vy, vz)))
function steps(physics: World, seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds / STEP; i++) {
    physics.step()
    each?.()
  }
}

test('on a level floor, a ball rolls as far and as long as theory says, and then lies still', () => {
  for (const brake of [0.01, 0.07, 0.3])
    for (const v of [0.3, 1]) {
      const physics = open([ground(brake)], LEVEL)
      physics.add(state([0, 0, R], [v, 0, 0], [0, rolling(v), 0]))
      const slower = brake * 9.81
      steps(physics, v / slower / 2)
      assert.ok(near(ballOf(physics).vx, v / 2, 2 * slower * STEP), `brake ${brake}: ${ballOf(physics).vx} at half time`)
      steps(physics, v / slower / 2 + 2 * STEP)
      const { x, y, vx, sy } = ballOf(physics)
      const way = ((v * v) / slower / 2) * 1000
      assert.ok(near(x, way, 1000 * v * STEP) && near(y, 0, 0.01), `brake ${brake}, ${v} m/s: ${x} instead of ${way} mm`)
      assert.ok(Math.abs(vx) < 1e-9 && Math.abs(sy) < 1e-9, `${vx} m/s, ${sy} degrees per second`)
      steps(physics, 5)
      assert.ok(near(ballOf(physics).x, x, 1e-6), 'it lies still')
    }
})

test('on a slope, a ball rests if the brake is larger than the slope, and else rolls away as theory says', () => {
  // 5/7 of the tangent, 0.0814.
  const holds = ((5 / 7) * 1.11) / 9.74
  for (const brake of [0.04, holds - 0.001, holds + 0.001, 0.3])
    for (const up of [0, 0.5]) {
      const physics = open([ground(brake)], SLOPE)
      physics.add(state([0, 2000, R], [0, up, 0], [-rolling(up), 0, 0]))
      steps(physics, 2)
      const { y, vy } = ballOf(physics)
      steps(physics, 1)
      if (brake > holds) assert.ok(near(ballOf(physics).y, y, 1e-6), `brake ${brake}: ${ballOf(physics).y - y} mm`)
      else assert.ok(near(ballOf(physics).vy - vy, brake * 9.74 - (5 / 7) * 1.11, 0.001), `${ballOf(physics).vy - vy} m/s`)
    }
})

test('a spin on the spot ends', () => {
  const physics = open([ground(0.01)], LEVEL)
  physics.add(state([0, 0, R], [0, 0, 0], [0, 0, 3600]))
  const time = (20 * Math.PI) / ((3.5 * 0.01 * 9.81) / (R / 1000))
  steps(physics, time / 2)
  assert.ok(near(ballOf(physics).sz, 1800, 10), `${ballOf(physics).sz}`)
  steps(physics, time / 2 + 2 * STEP)
  assert.equal(ballOf(physics).sz, 0)
})

test('a ball that lies still stops turning on the spot, and rolls as far as before', () => {
  const turning = (spinBrake: number, more: Partial<Solid> = {}) => {
    const physics = open([{ ...ground(0), spinBrake, ...more }], LEVEL)
    physics.add(state([0, 0, R], [0, 0, 0], [0, 0, 1080]))
    return physics
  }
  const [ends, never, slides] = [turning(0.002), turning(0), turning(0.002, { grip: 0 })]
  for (const physics of [ends, never, slides]) steps(physics, 2)
  const lost = ((3.5 * 0.002 * 9.81) / (R / 1000)) * (180 / Math.PI)
  assert.ok(near(ballOf(ends).sz, 1080 - 2 * lost, 3), `${ballOf(ends).sz}`)
  steps(ends, 2)
  assert.equal(ballOf(ends).sz, 0)
  assert.ok(near(ballOf(never).sz, 1080, 1e-6))
  assert.ok(near(ballOf(slides).sz, 1080, 1e-6), 'without grip, nothing holds it')

  const rolls = (spinBrake: number) => {
    const physics = open([{ ...ground(0), spinBrake }], SLOPE)
    physics.add(state([0, 0, R], [0.3, 1, 0], [-rolling(1), rolling(0.3), 0]))
    steps(physics, 1)
    return ballOf(physics)
  }
  const [braked, without] = [rolls(0.002), rolls(0)]
  assert.ok(near(braked.x, without.x, 1e-9) && near(braked.y, without.y, 1e-9))
})

test('while a ball rolls, the stronger of the two brakes ends its turn on the spot, and not their sum', () => {
  const lost = (brake: number, spinBrake: number, more: readonly Solid[] = []): number => {
    const physics = open([{ ...ground(brake), spinBrake }, ...more], LEVEL)
    physics.add(state([0, 0, R], [1, 0, 0], [0, rolling(1), 3600]))
    steps(physics, 0.2)
    assert.ok(ballOf(physics).vx > 0.5, 'it still rolls')
    return 3600 - ballOf(physics).sz
  }
  // The torque of the brake over the inertia of a solid sphere, as above.
  const theory = (share: number): number => ((0.2 * 3.5 * share * 9.81) / (R / 1000)) * (180 / Math.PI)
  // Beside a smooth wall that it touches, all contacts are solved together.
  const rail = solid('rail', wall([[-500, -R - 5], [500, -R - 5]], 5, 0, 60), { grip: 0 }) // prettier-ignore
  for (const more of [[], [rail]])
    for (const [brake, spinBrake] of [
      [0.05, 0],
      [0.05, 0.02],
      [0.05, 0.05],
      [0.02, 0.05],
      [0, 0.05],
    ] as const) {
      // prettier-ignore
      const [is, should] = [lost(brake, spinBrake, more), theory(Math.max(brake, spinBrake))]
      assert.ok(
        near(is, should, 0.02 * should),
        `brake ${brake}, spinBrake ${spinBrake}: it lost ${is} and not ${should} degrees per second`,
      )
    }
})

test('the side wall of a road does not have the spin brake of the road', () => {
  const parts = partsOf(solid('road', { is: 'road', path: [[0, 0, 0], [0, 300, 40], [200, 500, 40]], width: 60, side: 20 }, { spinBrake: 0.002 }), WORLD_AXES) // prettier-ignore
  const walls = parts.filter(({ zz }) => Math.abs(zz) < 0.5)
  assert.equal(walls.length, 8)
  assert.ok(walls.every(({ spinBrake }) => spinBrake === 0))
  assert.equal(parts.filter(({ spinBrake }) => spinBrake === 0.002).length, 4)
})

test('without grip, a brake does nothing, because no friction can slow the ball', () => {
  const physics = open([ground(0.3, { grip: 0 })], LEVEL)
  physics.add(state([0, 0, R], [1, 0, 0], [0, rolling(1), 0]))
  steps(physics, 1)
  assert.ok(near(ballOf(physics).vx, 1, 1e-12), `${ballOf(physics).vx} m/s`)
})

test('without grip, a brake does nothing to a ball that also touches a wall', () => {
  const smooth = solid('rail', wall([[-5, -500], [-5, 500]], 5, 0, 60), { grip: 0 }) // prettier-ignore
  for (const more of [{ brake: 0.05 }, { spinBrake: 0.05 }]) {
    const physics = open([{ ...ground(0), ...more, grip: 0 }, smooth], [-1, 0, -9.81])
    physics.add(state([R, 0, R], [0, 0, 0], [3600, 0, 1800]))
    steps(physics, 2)
    const { sx, sz } = ballOf(physics)
    assert.ok(near(sx, 3600, 1e-6) && near(sz, 1800, 1e-6), `${Object.keys(more)}: ${sx} and ${sz}`)
  }
})

test('ice ends the turn of a ball as the floor under it, unless it says something else', () => {
  const ice = (more: Partial<Sensor>) => sensor('ice', ground(0).shapes, { brake: 0, ...more })
  const left = (floorSpin: number, more: Partial<Sensor>) => {
    const physics = open([{ ...ground(0.05), spinBrake: floorSpin }, ice(more)], LEVEL)
    physics.add(state([0, 0, R], [0, 0, 0], [0, 0, 1080]))
    steps(physics, 2)
    return ballOf(physics).sz
  }
  const slower = 1080 - (2 * 3.5 * 0.002 * 9.81 * 180) / Math.PI / (R / 1000)
  assert.ok(near(left(0.002, {}), slower, 3))
  assert.ok(near(left(0, { spinBrake: 0.002 }), slower, 3))
  assert.ok(near(left(0.002, { spinBrake: 0 }), 1080, 1e-6))
})

test('one ball never gets energy, in any throw, with any brake', () => {
  const random = dice(5)
  for (let i = 0; i < 60; i++) {
    const brake = random.pick([0.01, 0.1, 0.5, 1])
    const more = { brake, grip: random.between(0.05, 1), bounce: random.between(0, 0.8) }
    const bowl = solid(
      'bowl',
      { is: 'arc', at: [0, 300], radius: 300, start: 180, sweep: 180, thick: 10, bottom: -200, top: 200 },
      more,
    )
    const [solids, gravity]: [Solid[], XYZ] = i % 2 ? [[ground(brake, more)], SLOPE] : [[bowl], [0, -9.81, 0]]
    const physics = open(solids, gravity)
    const spin = random.direction().map((x) => x * random.between(0, 9000)) as unknown as XYZ
    const at: XYZ = i % 2 ? [0, 0, R + random.between(0, 50)] : [random.between(-150, 150), 200, 0]
    physics.add(state(at, [random.between(-2, 2), random.between(-1, 1), 0], spin))
    let least = energyOf(physics, gravity)
    steps(physics, 3, () => {
      const now = energyOf(physics, gravity)
      // In a round bowl, the sum swings by up to 0.001 between two moments of a step, and by up to 0.036 without a brake.
      assert.ok(now < least + 0.002, `throw ${i}, brake ${brake}: ${now - least} J/kg more`)
      least = Math.min(least, now)
    })
  }
})

test('a jam of six balls comes to rest and stays there', () => {
  const cup = solid('cup', wall([[-300, 400], [-30, 0], [30, 0], [300, 400]], 5, 0, 60)) // prettier-ignore
  // The energy of half a step of gravity, for the 6 balls. Nobody can say whether a ball that just came to a wall has it still.
  const halfPush = (6 * ((9.81 * STEP) / 2) ** 2) / 2
  const pairs = [[0.5, 0.2, 1e-6], [0.92, 0.15, halfPush]] as const // prettier-ignore
  for (const [bounce, friction, most] of pairs)
    for (const [gravity, brake] of [SLOPE, LEVEL, [0, -4, -9] as XYZ].flatMap((pull) =>
      [0.01, 0.12, 0.4].map((b) => [pull, b] as const),
    )) {
      const physics = open([ground(brake), cup], gravity, 6)
      physics.ballBounce = bounce
      physics.ballGrip = friction
      for (let i = 0; i < 6; i++) {
        const at: XYZ = [((i % 3) - 1) * 40, 60 + R + Math.floor(i / 3) * 40 + (i % 2) * 7, R]
        physics.add(state(at, [(i - 2) * 0.2, 0.1 * i - 0.5, 0], [100 * i, 0, 500 * i]))
      }
      let last = energyOf(physics, gravity)
      steps(physics, 8, () => {
        const now = energyOf(physics, gravity)
        assert.ok(now <= last + most, `${now - last} J/kg more`)
        last = now
      })
      const places = physics.balls
      assert.ok(speedOf(physics) < 1e-9, `gravity ${gravity}, brake ${brake}: still ${speedOf(physics)} m/s`)
      steps(physics, 10)
      for (const [i, { x, y }] of physics.balls.entries())
        assert.ok(Math.hypot(x - places[i]!.x, y - places[i]!.y) < 1e-6, `ball ${i} creeps`)
    }
})

test('a pile that turns on the spot comes to rest, never gets energy, and no ball turns around', () => {
  for (let k = 0; k < 20; k++) {
    const { between } = dice(k)
    const corner = solid('corner', wall([[-200, 200], [0, 0], [200, 200]], 5, 0, 60), { grip: 0.3 }) // prettier-ignore
    const physics = open([{ ...ground(0), spinBrake: 0.004 }, corner], SLOPE, 3)
    for (let i = 0; i < 3; i++) physics.add(state([0, 30 + i * 30, R], [0, 0, 0], [0, 0, between(-2000, 2000)]))
    // Half a step of gravity is 0.0002 J for each ball, and nobody can say whether a ball that just came to rest has it still.
    let least = energyOf(physics)
    steps(physics, 6, () => {
      const now = energyOf(physics)
      assert.ok(now <= least + 3e-4, `${k}: ${now - least} J more`)
      least = Math.min(least, now)
    })
    assert.ok(
      physics.balls.every(({ sz }) => Math.abs(sz) < 1),
      `${k}: ${physics.balls.map(({ sz }) => sz)}`,
    )
    assert.equal(physics.hits.length + physics.ballHits.length, 0)
  }
})

test('a saved game goes on with the same bits', () => {
  // They lie in a corner, so the brake also works in the joint solve.
  const build = () => open([{ ...ground(0.05), spinBrake: 0.1 }, solid('rail', wall([[-500, -5], [500, -5]], 5, 0, 60))], SLOPE, 3) // prettier-ignore
  const physics = build()
  for (const x of [0, 30, 70]) physics.add(state([x, 60, R], [0.4 - x / 100, -0.5, 0], [0, 0, 900]))
  steps(physics, 0.4)
  const other = build()
  other.load(JSON.parse(JSON.stringify(physics.save())))
  steps(physics, 1)
  steps(other, 1)
  assert.deepEqual(other.balls, physics.balls)
})

test('a brake that cannot work is refused', () => {
  assert.throws(() => open([ground(1.5)]), /brake is 1.5[^]*Fix:/)
  assert.throws(() => open([{ ...ground(0), spinBrake: -1 }]), /spinBrake is -1[^]*Fix:/)
  const at: XYZ = [0, 0, 0]
  const bat = solid('bat', wall([[0, 0], [72, 0]], 9, 5, 30), { brake: 0.1, motion: { is: 'hinge', at, axis: [0, 0, 1], stops: [-25, 25], tipSpeed: { up: 9, down: 3 }, tipWeight: 0.3 } }) // prettier-ignore
  assert.throws(() => open([bat]), /a hinge solid cannot have a `brake`[^]*Fix:/)
  assert.throws(() => open([{ ...bat, brake: 0, spinBrake: 0.1 }]), /a hinge solid cannot have a `spinBrake`[^]*Fix:/)
})

test('a floor and a road end a turn on the spot, however their solid can move', () => {
  const shapes = { floor: ground(0).shapes, road: [{ is: 'road', path: [[-300, 0, 0], [300, 0, 0]], width: 100, side: 30 }] } as const // prettier-ignore
  const motions = { fixed: undefined, lift: { is: 'slide', along: [0, 0, 1] }, wheel: { is: 'turn', at: [0, 0, 0] }, seesaw: { is: 'turn', at: [0, 0, 0], axis: [1, 0, 0] } } as const // prettier-ignore
  for (const [shape, its] of Object.entries(shapes))
    for (const [name, motion] of Object.entries(motions)) {
      const one = solid('it', its, { grip: 0.4, spinBrake: 0.002, ...(motion ? { motion } : {}) })
      const physics = open([one], [0, 0, -9.81])
      physics.add(state([0, 0, R], [0, 0, 0], [0, 0, 1080]))
      steps(physics, 5)
      assert.ok(Math.abs(ballOf(physics).sz) < 1, `${name} ${shape}: still ${ballOf(physics).sz} degrees a second`)
    }
})
