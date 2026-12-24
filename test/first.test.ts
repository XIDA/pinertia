// The interface, through one small world.
import assert from 'node:assert/strict'
import test from 'node:test'
import { type BallState, type World, type Sensor, type Solid, type XYZ, createWorld, STEPS_PER_SECOND } from '../src/index.ts'

const still: XYZ = [0, 0, 0]
const at = (place: XYZ, velocity: XYZ = still): BallState => ({ at: place, velocity, spin: still })
const floor: Solid = {
  id: 'floor',
  shapes: [
    {
      is: 'floor',
      outline: [
        [-500, -500],
        [500, -500],
        [500, 500],
        [-500, 500],
      ],
      z: 0,
    },
  ],
  bounce: 0.3,
  grip: 0.2,
}
const post: Solid = {
  id: 'bumper/ring',
  shapes: [{ is: 'wall', path: [[0, 0]], thick: 50, bottom: 0, top: 40 }],
  bounce: 0.5,
  grip: 0.2,
}
const bat: Solid = {
  id: 'flipper/bat',
  shapes: [
    {
      is: 'wall',
      path: [
        [0, 0],
        [70, 0],
      ],
      thick: 18,
      bottom: 3,
      top: 30,
    },
  ],
  bounce: 0.3,
  grip: 0.2,
  motion: { is: 'hinge', at: still, stops: [-25, 25], tipSpeed: { up: 5, down: 2 }, tipWeight: 0.3 },
}

function open(...solids: (Solid | Sensor)[]): World {
  const physics = createWorld({ maxBalls: 4 })
  physics.gravity = [0, 0, -9.81]
  for (const solid of [floor, ...solids]) physics.put(solid)
  return physics
}
function run(physics: World, steps: number): string[] {
  const seen: string[] = []
  for (let i = 0; i < steps; i++) {
    physics.step()
    seen.push(...physics.hits.map((hit) => `hit ${hit.solid}`), ...physics.crossings.map(({ what, solid }) => `${what} ${solid}`))
  }
  return seen
}

test('a ball that falls on a level floor comes to rest on it', () => {
  const physics = open()
  physics.add(at([30, -20, 100]))
  assert.ok(run(physics, 3 * STEPS_PER_SECOND).includes('hit floor'))
  const { x, y, z, vx, vy, vz, radius } = physics.balls[0]!
  assert.ok(Math.abs(z - radius) < 0.001, `its middle is at height ${z}`)
  assert.ok(Math.hypot(vx, vy, vz) < 0.001, `it still moves with ${[vx, vy, vz]}`)
  assert.deepEqual([x, y], [30, -20], 'it fell straight')
})

test('a solid with a rule throws the ball away at the speed of its answer, or lets it through', () => {
  for (const [answer, speed] of [
    [3, 3],
    ['pass', -1],
  ] as const) {
    const physics = open({ ...post, decide: () => answer })
    physics.add(at([0, 45, 13.5], [0, -1, 0]))
    assert.ok(run(physics, 12).includes(answer === 'pass' ? 'pass bumper/ring' : 'hit bumper/ring'))
    assert.ok(Math.abs(physics.balls[0]!.vy - speed) < 0.1, `${answer}: ${physics.balls[0]!.vy}`)
  }
})

test('a flipper throws a ball, and an earlier press throws it differently', () => {
  const speeds: number[] = []
  for (const after of [0, 0.003]) {
    const physics = open(bat)
    physics.gravity = [0, -1.11, -9.74]
    physics.add(at([45, 5, 13.5]))
    run(physics, 20)
    physics.power('flipper/bat', true, after)
    run(physics, 24)
    assert.ok(Math.abs(physics.moved('flipper/bat') - 25) < 1, `q is ${physics.moved('flipper/bat')}`)
    speeds.push(physics.balls[0]!.vy)
  }
  assert.ok(speeds[0]! > 2, `speed ${speeds[0]}`)
  assert.notEqual(speeds[0], speeds[1])
})

test('a sensor tells when a fast ball enters and leaves', () => {
  const physics = open({ id: 'lane/end', sensor: true, shapes: post.shapes })
  physics.add(at([0, 100, 13.5], [0, -15, 0]))
  assert.deepEqual(
    run(physics, 6).filter((hit) => hit.includes('lane')),
    ['enter lane/end', 'leave lane/end'],
  )
})

test('a held ball stays, and another ball bounces off it', () => {
  const physics = open()
  const held = physics.add(at([0, 0, 50]))
  physics.hold(held, true)
  run(physics, 60)
  assert.equal(physics.balls[0]!.z, 50)
  physics.add(at([0, 0, 20], [0, 0, 1]))
  run(physics, 3)
  assert.equal(physics.balls[0]!.z, 50)
  assert.ok(physics.balls[1]!.vz < -0.5)
  assert.equal(physics.hold(held, false), true)
})

test('a saved game goes on exactly like the first one', () => {
  const solids = [
    bat,
    { ...post, id: 'top/post', shapes: [{ is: 'wall', path: [[60, 200]], thick: 40, bottom: 0, top: 40 }] } as Solid,
  ]
  const first = open(...solids)
  first.gravity = [0, -1.11, -9.74]
  first.add(at([45, 5, 13.5]))
  run(first, 30)
  first.power('flipper/bat', true, 0.001)
  run(first, 5)
  const second = open(...solids)
  second.gravity = [0, -1.11, -9.74]
  second.load(first.save())
  run(first, 300)
  run(second, 300)
  assert.deepEqual(second.balls, first.balls)
})

test('wrong solids and balls stop with a repair', () => {
  const physics = open(post)
  assert.throws(() => physics.put({ ...post, bounce: 2 }), /bumper\/ring[\s\S]*Fix:/)
  assert.throws(() => physics.add(at([0, 0, 13.5])), /bumper\/ring is there[\s\S]*Fix:/)
  assert.throws(() => physics.add(at([200, 0, 13.5], [NaN, 0, 0])), /Fix:/)
  assert.throws(() => physics.power('bumper/ring', true), /no coil[\s\S]*Fix:/)
  assert.throws(() => physics.moved('nobody/there'), /nobody\/there: this solid does not exist[\s\S]*Fix:/)
})

test('a ball lies still if nobody says its speed and spin, for `add` and for `place`, with the same bits as three zeros', () => {
  const played = (short: boolean): unknown => {
    const physics = open(post)
    const put = (place: XYZ): BallState => (short ? { at: place } : at(place))
    const ball = physics.add(put([100, 0, 60]))
    run(physics, 30)
    physics.push(ball, [1, 0.5, 0])
    run(physics, 30)
    physics.place(ball, put([-100, 0, 60]))
    const { vx, vy, vz, sx, sy, sz } = physics.balls[0]!
    assert.deepEqual([vx, vy, vz, sx, sy, sz], [0, 0, 0, 0, 0, 0])
    run(physics, 60)
    return physics.save()
  }
  assert.deepEqual(played(true), played(false))
})
