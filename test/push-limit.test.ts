// The limit of the push of a part that the game leads: what it must not slow down.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Solid, type Solid2D, type World, type XY } from '../src/index.ts'
import { crowds } from '../src/crowds.ts'
import { solverOf } from './crowd-scenes.ts'
import { flipper, floor, open, R, SLOPE, solid, state, STEP, wall } from './support.ts'

test('a gate goes on with its full speed while a flipper far away throws two balls', () => {
  const gate = solid('gate', wall([[-300, 400], [-300, 460]], 4), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
  const shelf = solid('shelf', wall([[-320, 396], [-100, 440]], 5)) // prettier-ignore
  const physics = open([floor(), shelf, gate, flipper('bat', 0, 0, 1)], SLOPE, 3)
  physics.add(state([-300 + 4 + R + 0.1, 410 + R, R]))
  physics.add(state([30, 9 + R + 0.1, R]))
  physics.add(state([30, 9 + 3 * R + 0.2, R]))
  const step = 0.1 * STEP * 1000
  let thrown = 0
  for (let i = 0; i < 200; i++) {
    if (i === 100) physics.power('bat', true)
    const q = physics.moved('gate')
    physics.aim('gate', q + step)
    physics.step()
    assert.ok(
      Math.abs(physics.moved('gate') - q - step) < 1e-9,
      `step ${i}: the gate went ${physics.moved('gate') - q} mm, not ${step}`,
    )
    thrown = Math.max(thrown, ...physics.balls.map(({ vx, vy }) => Math.hypot(vx, vy)))
  }
  assert.ok(thrown > 1, `the flipper threw the balls with ${thrown} m/s only`)
})

/** A flat part, 60 mm to the right and `left` mm to the left, that pushes one ball against a post until the post goes away. */
function behindPost(motion: Solid['motion'], left: number, gravity: number, slope: number, grip: number, mass: number) {
  const angle = (slope * Math.PI) / 180
  const g = [0, -9.81 * gravity * Math.sin(angle), -9.81 * gravity * Math.cos(angle)] as const
  const part = solid('part', wall([[-left, 0], [60, 0]], 4, 0, 60), { grip, motion }) // prettier-ignore
  const post = solid('post', wall([[-55, 19 + 2 * R], [55, 19 + 2 * R]], 4, 0, 60)) // prettier-ignore
  const physics = open([{ ...floor(-400, -300, 400, 900), grip }, part, post], g)
  physics.add({ ...state([0, 4 + R + 0.01, R]), mass })
  return physics
}

/** Moves the part by `way` for each step, always from where it is. Returns which share of its way it came. */
function shareOfWay(physics: World, way: number, steps: number): number {
  const from = physics.moved('part')
  for (let i = 0; i < steps; i++) {
    physics.aim('part', physics.moved('part') + way)
    physics.step()
  }
  return (physics.moved('part') - from) / (way * steps)
}

for (const grip of [0, 0.3, 0.8])
  test(`a stopped gate starts again with grip ${grip}, for each gravity, slope, and weight of the ball`, () => {
    for (const gravity of [0.2, 1, 3])
      for (const slope of [3, 6.5, 20, 90])
        for (const mass of [0.008, 0.8]) {
          const speed = 0.1
          const physics = behindPost({ is: 'slide', along: [0, 1, 0] }, 60, gravity, slope, grip, mass)
          shareOfWay(physics, speed * STEP * 1000, 60)
          assert.ok(physics.blocked('part'), 'the ball between gate and post stops the gate')
          physics.remove('post')
          const share = shareOfWay(physics, speed * STEP * 1000, 240)
          assert.ok(share > 0.95, `${gravity} g, ${slope} degrees, ${mass} kg: it came ${share} of its way`)
        }
  })

for (const [gravity, slope, speed] of [
  [0.2, 6.5, 0.1],
  [1, 20, 0.3],
] as const)
  // prettier-ignore
  test(`a stopped arm starts again at ${gravity} g and ${slope} degrees while the ball slides along it`, () => {
    const physics = behindPost({ is: 'turn', at: [-300, 0, 0] }, 300, gravity, slope, 0, 0.08)
    const way = ((speed * STEP * 1000) / 300) * (180 / Math.PI)
    const before = shareOfWay(physics, way, Math.ceil(4.32 / speed))
    assert.ok(before < 0.8, `the ball between arm and post stops the arm, but it came ${before} of its way`)
    physics.remove('post')
    const share = shareOfWay(physics, way, Math.ceil(24 / speed))
    assert.ok(share > 0.9, `it came ${share} of its way`)
  })

for (const [grip, count, speed] of [
  [0.2, 3, 0.05],
  [0.5, 3, 0.1],
  [0.8, 1, 0.1],
  [0.95, 3, 0.1],
] as const)
  // prettier-ignore
  test(`a stopped gate pushes ${count} balls on along a rail with grip ${grip}, for each gravity and slope`, () => {
    for (const gravity of [0.2, 1, 3])
      for (const slope of [3, 6.5, 15, 30, 45, 90]) {
        const angle = (slope * Math.PI) / 180
        const g = [0, -9.81 * gravity * Math.sin(angle), -9.81 * gravity * Math.cos(angle)] as const
        const part = solid('part', wall([[0, -17], [0, 60]], 4), { grip, motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
        const rail = solid('rail', wall([[-50, -25], [450, -25]], 4), { grip }) // prettier-ignore
        const place = (n: number): number => 4 + R + 0.01 + n * (2 * R + 0.02)
        const x = place(count - 1) + R + 12
        const post = solid('post', wall([[x, -8], [x, 40]], 4)) // prettier-ignore
        const physics = open([{ ...floor(), grip }, part, rail, post], g, count)
        for (let n = 0; n < count; n++) physics.add(state([place(n), -21 + R + 0.01, R]))
        shareOfWay(physics, speed * STEP * 1000, Math.round(10 / (speed * STEP * 1000)) + 60)
        physics.remove('post')
        const share = shareOfWay(physics, speed * STEP * 1000, 300)
        assert.ok(share > 0.95, `${gravity} g, ${slope} degrees: it came ${share} of its way`)
      }
  })

test('a gate that had stopped starts again on a steep table with nearly full grip', () => {
  const [grip, angle, gravity] = [0.99, 0.391, 8.207]
  const part = solid('part', wall([[0, -17], [0, 60]], 4), { grip, motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
  const rail = solid('rail', wall([[-50, -25], [450, -25]], 4), { grip }) // prettier-ignore
  const post = solid('post', wall([[36, -8], [36, 40]], 4)) // prettier-ignore
  const physics = open([{ ...floor(), grip }, part, rail, post], [0, -gravity * Math.sin(angle), -gravity * Math.cos(angle)])
  physics.add(state([17.51, -7.49, R]))
  shareOfWay(physics, 0.1657, 24)
  assert.ok(physics.blocked('part'), 'the ball between gate and post stops the gate')
  physics.remove('post')
  const share = shareOfWay(physics, 0.1657, 600)
  // The ball slips, so the gate waits now and then.
  assert.ok(share > 0.5, `it came ${share} of its way`)
})

for (const jamFirst of [true, false])
  test(`a gate starts again while another one far away is jammed for ever${jamFirst ? '' : ', with the balls in the other order'}`, () => {
    const [grip, motion] = [0.99, { is: 'slide', along: [1, 0, 0] }] as const
    const part = solid('part', wall([[0, -17], [0, 60]], 4), { grip, motion }) // prettier-ignore
    const rail = solid('rail', wall([[-50, -25], [450, -25]], 4), { grip }) // prettier-ignore
    const post = solid('post', wall([[36, -8], [36, 40]], 4)) // prettier-ignore
    const jam = solid('jam', wall([[-250, -20], [-250, 60]], 4), { grip: 0, motion }) // prettier-ignore
    const end = solid('end', wall([[-215, -20], [-215, 60]], 4), { grip: 0 }) // prettier-ignore
    const [angle, gravity] = [1.1298, 6.893]
    const slope = [0, -gravity * Math.sin(angle), -gravity * Math.cos(angle)] as const
    const physics = open([{ ...floor(), grip }, jam, end, part, rail, post], slope, 2)
    const jammed = { ...state([-232.5, 0, 20]), gravity: [0, 0, 0] as const, mass: 1 }
    const lying = state([17.51, -7.49, R])
    for (const ball of jamFirst ? [jammed, lying] : [lying, jammed]) physics.add(ball)
    const go = (): number => {
      physics.aim('jam', physics.moved('jam') + 1)
      return shareOfWay(physics, 0.1994, 1)
    }
    for (let i = 0; i < 24; i++) go()
    physics.remove('post')
    let share = 0
    for (let i = 0; i < 600; i++) share += go() / 600
    assert.ok(share > 0.5, `it came ${share} of its way`)
  })

test('a gate in a jam goes on with the same bits after a load at each step', () => {
  const [grip, angle, gravity] = [0.99, 1.1298, 6.893]
  const build = (): World => {
    const part = solid('part', wall([[0, -17], [0, 60]], 4), { grip, motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
    const rail = solid('rail', wall([[-50, -25], [450, -25]], 4), { grip }) // prettier-ignore
    const post = solid('post', wall([[36, -8], [36, 40]], 4)) // prettier-ignore
    return open([{ ...floor(), grip }, part, rail, post], [0, -gravity * Math.sin(angle), -gravity * Math.cos(angle)])
  }
  const world = build()
  world.add(state([17.51, -7.49, R]))
  shareOfWay(world, 0.1994, 24)
  for (let more = 0; more < 10; more++) {
    const saved = JSON.parse(JSON.stringify(world.save()))
    const loaded = build()
    loaded.load(saved)
    assert.deepEqual(JSON.parse(JSON.stringify(loaded.save())), saved)
    const twin = build()
    twin.load(saved)
    for (const one of [loaded, twin]) one.remove('post')
    shareOfWay(twin, 0.1994, 5)
    twin.load(JSON.parse(JSON.stringify(twin.save())))
    shareOfWay(twin, 0.1994, 15)
    shareOfWay(loaded, 0.1994, 20)
    assert.deepEqual(twin.save(), loaded.save())
    shareOfWay(world, 0.1994, 1)
  }
})

test('a part pushes balls with an own gravity as hard as on a table with this gravity', () => {
  const [table, pull] = [[0, -0.9, -24] as const, [2.2, -9.9, 23.1] as const]
  // Not written as numbers: 23.1 - 24 is not exactly -0.9, and balls that hit each other make such a difference large.
  const own = [table[0] + pull[0], table[1] + pull[1], table[2] + pull[2]] as const
  const run = (gravity: readonly [number, number, number], force: World['force']) => {
    const part = solid('part', wall([[-150, 0], [150, 0]], 4, 0, 60), { grip: 0.1, motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
    const post = solid('post', wall([[-150, 45], [150, 105]], 4, 0, 60), { grip: 0.1 }) // prettier-ignore
    const physics = open([{ ...floor(-400, -300, 400, 900), grip: 0.1 }, part, post], gravity, 3)
    physics.force = force
    for (const x of [-40, -10, 20]) physics.add(state([x, 4 + R + 0.01, R]))
    const ways: number[] = []
    for (let i = 0; i < 240; i++) {
      physics.aim('part', physics.moved('part') + 0.75)
      physics.step()
      ways.push(physics.moved('part'))
    }
    return ways
  }
  assert.deepEqual(
    run(table, () => pull),
    // A force of nothing, because the whole push comes at the start of a step if there is a force, and else half of it.
    run(own, () => [1e-30, 0, 0]),
  )
})

test('a gate that leans over the balls starts again in whatever order the game has added them', () => {
  const lean = (55 * Math.PI) / 180
  const at = (t: number): [number, number] => [17.5 * (1 - Math.cos(lean)) + t * Math.sin(lean), -7.5 + 17.5 * Math.sin(lean) + t * Math.cos(lean)] // prettier-ignore
  for (const isTurned of [false, true])
    for (const order of [
      [0, 1, 2],
      [2, 1, 0],
    ]) {
      const solids = [
        { ...floor(), grip: 0.99 },
        solid('gate', wall([at(-40), at(75)], 4), { grip: 0.99, motion: { is: 'turn', at: [0, 300, 0] } }),
        solid('rail', wall([[-100, -25], [450, -25]], 4), { grip: 0.99 }), // prettier-ignore
        solid('post', wall([[90.04, -8], [90.04, 40]], 4)), // prettier-ignore
      ]
      const world = open(isTurned ? solids.reverse() : solids, [0, -9.81 * Math.sin(1.22), -9.81 * Math.cos(1.22)], 3)
      world.ballGrip = 1
      for (const i of order) world.add(state([17.65 + 27.02 * i, -7.49, R]))
      const go = (steps: number): number => {
        const before = world.moved('gate')
        for (let i = 0; i < steps; i++) {
          world.aim('gate', world.moved('gate') + 0.0745)
          world.step()
        }
        return (world.moved('gate') - before) / (0.0745 * steps)
      }
      go(24)
      world.remove('post')
      const share = go(600)
      assert.ok(share > 0.5, `it came ${share} of its way, balls ${order}, solids turned around: ${isTurned}`)
    }
})

test('a jam in one world changes no bit of a crowd in another one', () => {
  const motion = { is: 'slide', along: [1, 0, 0] } as const
  const play = (jams: boolean): string => {
    const world = createWorld({ crowds, gravity: [0, 0, -9.81] })
    world.put({ ...floor(), grip: 1, motion })
    world.put(solid('end', wall([[-200, 557.5], [200, 557.5]], 4), { grip: 0, bounce: 0 })) // prettier-ignore
    for (let i = 0; i < 21; i++) world.add(state([0, i * 27, R], [1, 0.01, 0]))
    world.step()
    const jam = open([solid('gate', wall([[0, -30], [0, 30]], 4), { motion }), solid('stop', wall([[35, -30], [35, 30]], 4))]) // prettier-ignore
    jam.add(state([17.5, 0, 20]))
    if (jams) jam.aim('gate', 1)
    jam.step()
    assert.equal(jam.blocked('gate'), jams)
    world.aim('floor', 1)
    world.step()
    return JSON.stringify(world.save())
  }
  assert.equal(play(true), play(false))
})

test('two gates that close like a wedge shoot no ball faster because the balls slip in a jam', () => {
  // The most in units of the speed of a gate, measured before balls could slip.
  for (const [degrees, grip, count, most] of [
    [18, 0.2, 2, 2.75],
    [20, 0.99, 3, 1.97],
    [18, 0.99, 3, 2.11],
    [8, 0.99, 1, 0.44],
  ] as const) {
    // prettier-ignore
    const [cos, sin, end] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180), 17.5 + 27 * (count - 1)]
    const at = (t: number): [number, number] => [end + 17.5 * cos + t * sin, -17.5 * sin + t * cos]
    const left = solid('left', wall([[0, -300], [0, 300]], 4), { grip, motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
    const world = open([left, solid('right', wall([at(-300), at(300)], 4), { grip, motion: { is: 'slide', along: [-1, 0, 0] } })], undefined, count) // prettier-ignore
    for (let i = 0; i < count; i++) world.add(state([17.5 + i * 27, 0, 20]))
    for (let step = 0; step < 10; step++) {
      for (const id of ['left', 'right']) world.aim(id, world.moved(id) + 1)
      world.step()
      for (const { vx, vy, vz } of world.balls) {
        const speed = Math.hypot(vx, vy, vz) / 0.24
        assert.ok(speed < most, `${count} balls, ${degrees} degrees: ${speed} times as fast as a gate after step ${step}`)
      }
    }
  }
})

test('a gate on a steep table goes on after a jam, and the jam does not solve again and again', () => {
  // `solves`: in 100 steps of the jam, measured before balls could slip.
  const scenes = [
    { degrees: 80, masses: [0.16, 0.08, 0.04], post: 89.64, press: 0.05, steps: 35, solves: 380 },
    { degrees: 30, masses: [0.08, 0.08, 0.08], post: 89.74, press: 0.2, steps: 50, solves: 100 },
  ]
  for (const { degrees, masses, post, press, steps, solves } of scenes) {
    const slope = (degrees * Math.PI) / 180
    const world = open([
      { ...floor(), grip: 1 },
      solid('gate', wall([[0, -47.5], [0, 67.5]], 4), { grip: 1, motion: { is: 'slide', along: [1, 0, 0] } }),
      solid('rail', wall([[-100, -25], [450, -25]], 4), { grip: 1 }),
      solid('post', wall([[post, -8], [post, 40]], 4)),
    ], [0, -9.81 * Math.sin(slope), -9.81 * Math.cos(slope)], 3) // prettier-ignore
    world.ballGrip = 1
    for (const i of [2, 1, 0]) world.add({ ...state([17.65 + 27.02 * i, -7.49, R]), mass: masses[2 - i]! })
    const { solver } = world as unknown as { solver: { jointSolves: number } }
    const go = (by: number, count: number): number => {
      const before = world.moved('gate')
      for (let i = 0; i < count; i++) {
        world.aim('gate', world.moved('gate') + by)
        world.step()
      }
      return world.moved('gate') - before
    }
    go(press, steps)
    const before = solver.jointSolves
    go(press, 100)
    assert.ok(world.blocked('gate'))
    assert.ok(solver.jointSolves - before <= solves, `${solver.jointSolves - before} solves in 100 steps of a jam`)
    world.remove('post')
    const way = go(0.05, 1200)
    assert.ok(way > 30, `at ${degrees} degrees, the gate came ${way} of 60 mm`)
  }
})

test('on a steep table, a gate pushes three balls on after a jam, and does not lock them again', () => {
  const world = open([
    { ...floor(), grip: 1 },
    solid('gate', wall([[0, -47.5], [0, 67.5]], 4), { grip: 1, motion: { is: 'slide', along: [1, 0, 0] } }),
    solid('rail', wall([[-100, -25], [450, -25]], 4), { grip: 1 }),
    solid('post', wall([[89.34, -8], [89.34, 40]], 4)),
  ].reverse(), [0, -9.81 * Math.sin(Math.PI / 3), -9.81 * Math.cos(Math.PI / 3)], 3) // prettier-ignore
  world.ballGrip = 1
  for (const i of [2, 1, 0]) world.add(state([17.65 + 27.02 * i, -7.49, R]))
  const go = (by: number, count: number): void => {
    for (let i = 0; i < count; i++) {
      world.aim('gate', world.moved('gate') + by)
      world.step()
    }
  }
  go(0.3, 24)
  assert.ok(world.blocked('gate'))
  world.remove('post')
  const before = world.moved('gate')
  go(0.125, 1200)
  const way = world.moved('gate') - before
  assert.ok(way > 100, `the gate came ${way} of 150 mm`)
})

test('a slow gate pushes a row of balls on after a jam, but on a steep table and with several masses it only creeps', () => {
  const scenes = [
    { grip: 0.999, ballGrip: 0.1, degrees: 10, masses: [0.08, 0.08, 0.08], post: 89.84, press: 0.05, steps: 48, goes: 0.65 },
    // It goes 0.25 of its way with 0.18.0.
    {
      grip: 0.99,
      ballGrip: 1,
      degrees: 40,
      masses: [0.16, 0.08, 0.04, 0.16, 0.08],
      post: 144.08,
      press: 0.025,
      steps: 36,
      goes: 0.09,
    },
  ]
  for (const { grip, ballGrip, degrees, masses, post, press, steps, goes } of scenes) {
    const slope = (degrees * Math.PI) / 180
    const solids = [
      { ...floor(), grip },
      solid('gate', wall([[0, -47.5], [0, 67.5]], 4), { grip, motion: { is: 'slide', along: [1, 0, 0] } }),
      solid('rail', wall([[-100, -25], [450, -25]], 4), { grip }),
      solid('post', wall([[post, -8], [post, 40]], 4)),
    ] // prettier-ignore
    if (masses.length === 3) solids.reverse()
    const world = open(solids, [0, -9.81 * Math.sin(slope), -9.81 * Math.cos(slope)], masses.length)
    world.ballGrip = ballGrip
    masses.forEach((mass, i) => world.add({ ...state([17.65 + 27.02 * i, -7.49, R]), mass }))
    const go = (count: number): number => {
      const before = world.moved('gate')
      for (let i = 0; i < count; i++) {
        world.aim('gate', world.moved('gate') + press)
        world.step()
      }
      return world.moved('gate') - before
    }
    go(steps)
    world.remove('post')
    const way = go(2400)
    assert.ok(way > goes * 2400 * press, `with ${masses.length} balls, the gate came ${way} of ${2400 * press} mm`)
  }
})

test('a gate that leans over seven balls goes on after a jam, also while one of them falls the last hair to the rail', () => {
  const lean = (38 * Math.PI) / 180
  const face = (t: number): XY => [17.5 * (1 - Math.cos(lean)) + t * Math.sin(lean), 17.5 * Math.sin(lean) + t * Math.cos(lean)]
  const side = (id: string, path: readonly XY[], more = {}) =>
    ({ id, shapes: [{ is: 'wall', thick: 8, path }], grip: 1, bounce: 0.4, ...more }) as const
  // How a jam ends depends on the last digits, so the first ball starts at a few places, a millionth of a millimeter apart.
  for (let start = 0; start < 6; start++) {
    const world = createWorld({ gravity: [0, -0.5] })
    world.ballGrip = 1
    world.put(side('gate', [face(-40), face(65)], { motion: { is: 'turn', at: [0, 300] } }))
    world.put(side('rail', [[-100, -17.5], [800, -17.5]])) // prettier-ignore
    world.put(side('post', [[198.12, -10], [198.12, 40]], { grip: 0.2 })) // prettier-ignore
    for (let i = 0; i < 7; i++) world.add({ at: [17.65 + i * 27.02 + (i === 0 ? start * 1e-6 : 0), 0.01] })
    const go = (way: number, count: number): number => {
      const before = world.moved('gate')
      for (let i = 0; i < count; i++) {
        world.aim('gate', world.moved('gate') + way)
        world.step()
      }
      return world.moved('gate') - before
    }
    go(0.2, 24)
    world.remove('post')
    const turned = go(0.02, 1200)
    assert.ok(turned > 0.4 * 24, `start ${start}: it turned by ${turned} of 24 degrees`)
  }
})

test('a gate that leans over a ball and comes down on it goes on after a jam', () => {
  interface Jam {
    readonly motion: NonNullable<Solid2D['motion']>
    /** The gate leans so far over the ball, and goes so far down, in degrees. */
    readonly lean: number
    readonly down: number
    readonly gravity: XY
    readonly balls: number
    readonly grip: number
    readonly post: number
    /** So far it goes in each step before and after the post is gone. */
    readonly press: number
    readonly pace: number
  }
  const jam: Jam = { motion: { is: 'slide', along: [Math.cos(Math.PI / 6), -0.5] }, lean: 35, down: 30, gravity: [0, 0], balls: 1, grip: 1, post: 35.8, press: 1, pace: 0.2 } // prettier-ignore
  const jams: Jam[] = [
    jam,
    { ...jam, motion: { is: 'carried', at: [0, 0] } },
    { ...jam, motion: { is: 'turn', at: [180, 300] }, gravity: [0, -0.01], press: 0.15, pace: 0.02 },
    { ...jam, balls: 2, grip: 0.95, post: 63.02, press: 0.3, pace: 0.1 },
    // Gravity presses the balls back against the gate.
    { ...jam, motion: { is: 'slide', along: [1, 0] }, lean: 20, down: 0, gravity: [-0.5, -0.5], balls: 2, grip: 0.95, post: 63.02, press: 0.5, pace: 0.3 }, // prettier-ignore
  ]
  for (const { motion, lean, down, gravity, balls, grip, post, press, pace } of jams) {
    const [sine, cosine] = [Math.sin((lean * Math.PI) / 180), Math.cos((lean * Math.PI) / 180)]
    const face = (t: number): XY => [17.5 * (1 - cosine) + t * sine, 17.5 * sine + t * cosine]
    const world = createWorld({ gravity })
    world.ballGrip = 1
    const put = (id: string, path: readonly XY[], more = {}): void =>
      world.put({ id, shapes: [{ is: 'wall', thick: 8, path }], grip, bounce: 0.4, ...more })
    put('gate', [face(-150), face(250)], { motion })
    put('rail', [[-100, -17.5], [1600, -17.5]]) // prettier-ignore
    put('post', [[post, -10], [post, 40]], { grip: 0.2 }) // prettier-ignore
    for (let i = 0; i < balls; i++) world.add({ at: [17.65 + 27.02 * i, 0.01] })
    const wayOf = (): number =>
      motion.is === 'carried' ? world.where('gate').at[0] / Math.cos((down * Math.PI) / 180) : world.moved('gate')
    const go = (way: number, count: number): number => {
      const before = wayOf()
      for (let i = 0; i < count; i++) {
        const to = wayOf() + way
        if (motion.is === 'carried')
          world.carry('gate', { at: [to * Math.cos((down * Math.PI) / 180), -to * Math.sin((down * Math.PI) / 180)], angle: 0 }) // prettier-ignore
        else world.aim('gate', to)
        world.step()
      }
      return wayOf() - before
    }
    go(press, 24)
    assert.ok(world.blocked('gate'))
    world.remove('post')
    const way = go(pace, 400)
    assert.ok(way > 0.45 * 400 * pace, `${motion.is}, ${lean} degrees: it went by ${way} of ${400 * pace}`)
  }
})

test('a gate that stops again after a try without friction counts its ball as squeezed', () => {
  const [slope, grip, post] = [(50 * Math.PI) / 180, 0.95, 225.14]
  const solids = [
    { ...floor(), grip },
    solid('gate', wall([[0, -47.5], [0, 67.5]], 4), { grip, motion: { is: 'slide', along: [1, 0, 0] } }),
    solid('rail', wall([[-100, -25], [450, -25]], 4), { grip }),
    solid('post', wall([[post, -8], [post, 40]], 4)),
  ] // prettier-ignore
  const world = open(solids, [0, -9.81 * Math.sin(slope), -9.81 * Math.cos(slope)], 8)
  world.ballGrip = 0.5
  for (let i = 7; i >= 0; i--) world.add({ ...state([17.65 + 27.02 * i, -7.49, R]), mass: 0.08 })
  let jams = 0
  for (let i = 1; i <= 60; i++) {
    if (i === 25) world.remove('post')
    world.aim('gate', world.moved('gate') + 0.1)
    world.step()
    if (!world.blocked('gate')) continue
    jams++
    const squeezed = solverOf(world).balls.map((ball) => ball.squeezedBy)
    assert.deepEqual(squeezed, [-1, -1, -1, -1, -1, -1, -1, 0], `step ${i}`)
  }
  assert.ok(jams > 9, `it jammed in ${jams} steps`)
})

test('a belt adds no more than its own speed to what gravity gives a ball, also when the solver tries it without friction', () => {
  const [still, moving] = [0, 0.025].map((way) => {
    const world = open([
      { ...floor(), grip: 1, motion: { is: 'slide', along: [1, 0, 0] } },
      solid('rail', wall([[-200, -17.5], [200, -17.5]], 4), { grip: 0.2 }),
    ], [0, -0.1, -0.1]) // prettier-ignore
    world.add(state([0, 0, R], [0, 0, 0], [0, 90, 0]))
    world.step()
    world.gravity = [2, -1, -1]
    return Array.from({ length: 20 }, () => {
      world.aim('floor', world.moved('floor') + way)
      world.step()
      return world.balls[0]!.vx
    })
  })
  const most = 0.025 * 0.24
  moving!.forEach((speed, step) =>
    assert.ok(speed < still![step]! + most, `step ${step}: ${speed} m/s, and ${still![step]} m/s on a belt at rest`),
  )
})

test('a gate that comes down on balls and leans goes on after a jam, also if a ball in front of it must go much faster than the gate', () => {
  // Along the rail, such a ball goes up to 1.7 times as fast as the gate, and that takes 3 times the work of a ball that goes with it.
  const scenes = [
    { lean: 50, down: 45, count: 2, press: 0.5, go: 0.1, grip: 0.99, post: 36 },
    { lean: 50, down: 60, count: 2, press: 0.5, go: 0.1, grip: 0.95, post: 36 },
    { lean: 54, down: 60, count: 1, press: 0.1, go: 0.025, grip: 1, post: 35.8 },
    { lean: 55, down: 50, count: 1, press: 0.1, go: 0.1, grip: 0.99, post: 36 },
    { lean: 54, down: 40, count: 2, press: 0.3, go: 0.025, grip: 1, post: 36 },
    { lean: 48, down: 0, count: 1, press: 0.04, go: 0.005, grip: 0.95, post: 35.8, isTurn: true },
    { lean: 54, down: 0, count: 3, press: 0.02, go: 0.02, grip: 0.99, post: 36, isTurn: true },
  ]
  for (const { lean, down, count, press, go, grip, post, isTurn } of scenes) {
    const world = createWorld({ gravity: [0, 0] })
    const [cos, sin] = [Math.cos((lean * Math.PI) / 180), Math.sin((lean * Math.PI) / 180)]
    const at = (along: number): XY => [17.5 * (1 - cos) + along * sin, 17.5 * sin + along * cos]
    const along: XY = [Math.cos((down * Math.PI) / 180), -Math.sin((down * Math.PI) / 180)]
    const wallOf = (id: string, path: XY[], own: number, motion?: Solid2D['motion']): void =>
      world.put({ id, shapes: [{ is: 'wall', path, thick: 8 }], bounce: 0.4, grip: own, ...(motion && { motion }) })
    wallOf('gate', [at(-150), at(250)], grip, isTurn ? { is: 'turn', at: [240, 300] } : { is: 'slide', along })
    wallOf('rail', [[-100, -17.5], [1600, -17.5]], grip) // prettier-ignore
    const x = post + 27.02 * (count - 1)
    wallOf('post', [[x, -10], [x, 40]], 0.2) // prettier-ignore
    world.ballGrip = 1
    for (let i = 0; i < count; i++) world.add({ at: [17.65 + 27.02 * i, 0.01] })
    const move = (by: number, steps: number): void => {
      for (let i = 0; i < steps; i++) {
        world.aim('gate', world.moved('gate') + by)
        world.step()
      }
    }
    move(press, 24)
    assert.ok(world.blocked('gate'))
    world.remove('post')
    const start = world.moved('gate')
    move(go, 400)
    const share = (world.moved('gate') - start) / (400 * go)
    assert.ok(share > 0.1, `${lean} degrees, ${count} balls: the gate went only ${100 * share}% of its way`)
  }
})

test('a gate that leans and has little grip still goes on after a jam, although a ball in front of it goes up to three times as fast', () => {
  const scenes = [
    { lean: 54, down: 30, count: 2, grip: 0.5, pull: 0, press: 0.5, go: 1 },
    { lean: 68, down: 30, count: 1, grip: 0.1, pull: 0.01, press: 1, go: 0.2 },
    { lean: 70, down: 60, count: 3, grip: 0.1, pull: 0, press: 0.1, go: 0.5 },
  ]
  for (const { lean, down, count, grip, pull, press, go } of scenes) {
    const world = createWorld({ gravity: [0, -pull] })
    const [cos, sin] = [Math.cos((lean * Math.PI) / 180), Math.sin((lean * Math.PI) / 180)]
    const at = (along: number): XY => [17.5 * (1 - cos) + along * sin, 17.5 * sin + along * cos]
    const along: XY = [Math.cos((down * Math.PI) / 180), -Math.sin((down * Math.PI) / 180)]
    const side = (id: string, path: XY[], more = {}): void =>
      world.put({ id, shapes: [{ is: 'wall', thick: 8, path }], grip, bounce: 0.4, ...more })
    side('gate', [at(-150), at(250)], { motion: { is: 'slide', along } })
    side('rail', [[-100, -17.5], [1600, -17.5]]) // prettier-ignore
    const post = 36 + 27.02 * (count - 1)
    side('post', [[post, -10], [post, 40]], { grip: 0.2 }) // prettier-ignore
    world.ballGrip = 1
    for (let i = 0; i < count; i++) world.add({ at: [17.65 + 27.02 * i, 0.01] })
    const move = (by: number, steps: number): void => {
      for (let i = 0; i < steps; i++) {
        world.aim('gate', world.moved('gate') + by)
        world.step()
      }
    }
    move(press, 24)
    world.remove('post')
    const start = world.moved('gate')
    move(go, 400)
    const share = (world.moved('gate') - start) / (400 * go)
    assert.ok(share > 0.04, `${lean} degrees, ${count} balls: the gate went only ${100 * share}% of its way`)
  }
})

test('a ball in a slot that a gate makes narrower keeps its way along the slot when the gate has to stop', () => {
  const world = createWorld({ gravity: [0, 0] })
  const side = (id: string, x: number, more = {}): void =>
    world.put({ id, shapes: [{ is: 'wall', thick: 8, path: [[x, -100], [x, 100]] }], grip: 0.1, bounce: 0, ...more }) // prettier-ignore
  side('gate', -17.5, { motion: { is: 'slide', along: [1, 0] } })
  side('end', 17.5)
  // At this speed, the work of the gate is at its limit up to the last digit. The limit once changed by that digit, and the ball lost three quarters of its way.
  world.add({ at: [0, 0], mass: 0.1, velocity: [0, 0.2644800000000002] })
  world.aim('gate', 0.19)
  world.step()
  assert.ok(world.blocked('gate'))
  assert.ok(Math.abs(world.balls[0]!.y - 1.064) < 1e-9, `the ball went ${world.balls[0]!.y} mm along the slot`)
})

test('a try without friction gives the balls no more than the gate gave, and what takes them out of overlaps', () => {
  const scenes = [
    { lean: 50, down: 10, press: 1, post: 36 },
    { lean: 65, down: 0, press: 1, post: 35.4 },
    { lean: 68, down: 0, press: 0.3, post: 35.8 },
  ]
  for (const { lean, down, press, post } of scenes) {
    const world = createWorld({ gravity: [0, 0] })
    const [cos, sin] = [Math.cos((lean * Math.PI) / 180), Math.sin((lean * Math.PI) / 180)]
    const at = (along: number): XY => [17.5 * (1 - cos) + along * sin, 17.5 * sin + along * cos]
    const along: XY = [Math.cos((down * Math.PI) / 180), -Math.sin((down * Math.PI) / 180)]
    const side = (id: string, path: XY[], more = {}): void =>
      world.put({ id, shapes: [{ is: 'wall', thick: 8, path }], grip: 1, bounce: 0, ...more })
    side('gate', [at(-150), at(250)], { motion: { is: 'slide', along } })
    side('rail', [[-100, -17.5], [1600, -17.5]]) // prettier-ignore
    side('post', [[post + 135.1, -10], [post + 135.1, 40]], { grip: 0.2 }) // prettier-ignore
    world.ballGrip = 1
    world.ballBounce = 0
    for (let i = 0; i < 6; i++) world.add({ at: [17.65 + 27.02 * i, 0.01] })
    const solver = solverOf((world as unknown as { world: World }).world)
    const energy = (): number =>
      solver.balls.reduce(
        (sum, { mass, inverseInertia, vx, vy, vz, wx, wy, wz }) =>
          sum + (mass * (vx * vx + vy * vy + vz * vz) + (wx * wx + wy * wy + wz * wz) / inverseInertia) / 2,
        0,
      )
    for (let i = 0; i < 24; i++) {
      const [before, solves] = [energy(), solver.jointSolves]
      world.aim('gate', world.moved('gate') + press)
      world.step()
      // Only steps of one solve and its tries, without a hit: there, this is all that gives energy.
      if (solver.jointSolves - solves > 3 || world.hits.length) continue
      const overlaps = solver.contacts.reduce(
        (sum, { live, push, wantedSpeed }) => sum + (live ? Math.max(0, push * wantedSpeed) : 0),
        0,
      )
      const extra = energy() - before - solver.movers[0]!.workBefore - overlaps
      assert.ok(extra < 1e-9, `${lean} degrees, step ${i}: the balls got ${extra} J from nothing`)
    }
  }
})

test('a try without friction counts also what a second part takes from the balls', () => {
  // The gate pushes 14 balls, and the post at the other end goes back slowly, so the balls push it.
  const world = createWorld({ gravity: [0, 0] })
  const [cos, sin] = [Math.cos(Math.PI / 9), Math.sin(Math.PI / 9)]
  const at = (along: number): XY => [17.5 * (1 - cos) + along * sin, 17.5 * sin + along * cos]
  const side = (id: string, path: XY[], more = {}): void =>
    world.put({ id, shapes: [{ is: 'wall', thick: 8, path }], grip: 0.8, bounce: 0, ...more })
  const motion = { is: 'slide', along: [1, 0] } as const
  side('gate', [at(-150), at(250)], { motion })
  side('rail', [[-100, -17.5], [1600, -17.5]]) // prettier-ignore
  side('post', [[387.06, -10], [387.06, 40]], { grip: 0.2, motion }) // prettier-ignore
  world.ballGrip = 1
  world.ballBounce = 0
  const masses = [1, 0.25, 4, 0.25, 4, 4, 4, 0.25, 1, 1, 4, 0.25, 1, 0.25]
  masses.forEach((mass, i) => world.add({ at: [17.65 + 27.02 * i, 0.01], mass }))
  const solver = solverOf((world as unknown as { world: World }).world)
  const energy = (): number =>
    solver.balls.reduce(
      (sum, { mass, inverseInertia, vx, vy, vz, wx, wy, wz }) =>
        sum + (mass * (vx * vx + vy * vy + vz * vz) + (wx * wx + wy * wy + wz * wz) / inverseInertia) / 2,
      0,
    )
  for (let i = 0; i < 9; i++) {
    world.aim('gate', world.moved('gate') + 2)
    world.step()
  }
  const before = energy()
  const [gate, post] = [world.moved('gate'), world.moved('post')]
  world.aim('gate', gate + 1)
  world.aim('post', post + 0.01)
  world.step()
  const speedOf = { 0: (world.moved('gate') - gate) * 0.24, 2: (world.moved('post') - post) * 0.24 }
  let given = 0
  for (const { live, part, nx, push, rubX, wantedSpeed } of solver.contacts) {
    if (!live) continue
    given += Math.max(0, push * wantedSpeed)
    if (part === 0 || part === 2) given += speedOf[part] * (nx * push + rubX)
  }
  const extra = energy() - before - given
  assert.ok(extra < 1e-9, `the balls got ${extra} J from nothing`)
})

test('a press of a flipper far away, in the middle of a step, lets no gate shoot a ball out of a wedge', () => {
  // The press cuts the step. In its second part, a gate that had stopped in the first one had no limit for its ball: 0.48 and 0.57 m/s.
  for (const lean of [60, 70]) {
    const [sin, cos] = [Math.sin((lean * Math.PI) / 180), Math.cos((lean * Math.PI) / 180)]
    const face = (way: number): XY => [17.5 * (1 - cos) + way * sin, 17.5 * sin + way * cos]
    const world = createWorld({ gravity: [-5, -5] })
    const put = (id: string, path: XY[], motion?: Solid2D['motion']): void =>
      world.put({ id, shapes: [{ is: 'wall', path, thick: 8 }], bounce: 0, grip: 1, ...(motion && { motion }) })
    put('gate', [face(-150), face(250)], { is: 'slide', along: [cos, -sin] })
    put('rail', [[-200, -17.5], [400, -17.5]]) // prettier-ignore
    put('bat', [[500, 300], [580, 300]], { is: 'hinge', at: [500, 300], stops: [-25, 25], tipMass: 0.3, tipSpeed: { up: 9, down: 3 } }) // prettier-ignore
    const id = world.add({ at: [17.5, 0] })
    for (let i = 0; i < 20; i++) world.step()
    world.gravity = [0, 0]
    // 1 mm in a step is 0.24 m/s.
    world.aim('gate', 1)
    world.power('bat', true, 1 / 480)
    world.step()
    const { vx, vy } = world.ball(id)!
    assert.ok(Math.hypot(vx, vy) < 1.21 * 0.24, `leans ${lean} degrees: ${Math.hypot(vx, vy)} m/s`)
  }
})
