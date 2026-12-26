// Solids that the game leads on any way across the table while they turn: enemies that hunt or circle.
// The judge of the hits is `reference`, which shares no code with the engine.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, Mm, World, Pose, Shape, Solid, XY, XYZ } from '../src/index.ts'
import { insideStep, type MomentInStep } from '../src/testing/inside-step.ts'
import { reference, rotate } from '../src/testing/reference.ts'
import { play, small } from './small-game.ts'
import { ballOf, dice, floor, near, open, post, R, run, SLOPE, sensor, solid, state, STEP, STILL, wall } from './support.ts'
import { Watch, watchFor } from '../src/testing/watch.ts'
import { plus } from '../src/base/vectors.ts'

/** A wall of 60 mm hides mistakes: the ball is near it before the search begins. So all of these are low. */
const LOW: Mm = 30
const closed = (corners: readonly XY[], r = 3): Shape => wall([...corners, corners[0]!], r, 0, LOW)
const star = (outer: Mm, inner: Mm, points = 5): Shape =>
  closed(
    Array.from({ length: points * 2 }, (_, i): XY => {
      const [angle, far] = [(Math.PI * i) / points, i % 2 ? inner : outer]
      return [far * Math.cos(angle), far * Math.sin(angle)]
    }),
  )
const square = (half: Mm): Shape => closed([[-half, -half], [half, -half], [half, half], [-half, half]]) // prettier-ignore
/** Stays solid during a squeeze. letting-go.test.ts is about the normal ones. */
const firm = (id: string, shape: Shape, more: Partial<Solid> = {}): Solid =>
  carried(id, shape, { motion: { is: 'carried', at: STILL, letsGo: false }, ...more })
const carried = (id: string, shape: Shape, more: Partial<Solid> = {}): Solid =>
  solid(id, shape, { motion: { is: 'carried', at: STILL }, ...more })

/** Leads it by this way and angle in one step, from where it is. */
function go(physics: World, id: string, [x, y]: XY, angle: number): void {
  const now = physics.where(id)
  physics.carry(id, { at: [now.at[0] + x, now.at[1] + y], angle: now.angle + angle })
}
/** mm in one step. */
const stride = (speed: number): Mm => speed * 1000 * STEP

/** Room between the ball and a solid at this place, by the judge. */
const roomAt = (shape: Shape, { at: [x, y], angle }: Pose, ball: XYZ): Mm =>
  reference(shape)(rotate([ball[0] - x, ball[1] - y, ball[2]], STILL, [0, 0, 1], -angle)) - R

test('a ball meets a low solid that slides and turns at the exact moment', () => {
  const d = dice(31)
  let hits = 0
  for (let i = 0; i < 400; i++) {
    const shape = d.pick([star(60, 25), square(35), wall([[-50, 0], [50, 0]], 4, 0, LOW)]) // prettier-ignore
    const physics = open([carried('it', shape, { bounce: 0 })])
    const angle = d.between(0, 2 * Math.PI)
    const far = 63 + R + d.between(1, 50)
    const from: XYZ = [far * Math.cos(angle), far * Math.sin(angle), 20]
    const [speed, turn, toward] = [d.between(0, 9), d.between(-2, 2), angle + d.between(-0.7, 0.7)]
    const way: XY = [stride(speed) * Math.cos(toward), stride(speed) * Math.sin(toward)]
    const [ballSpeed, ballWay] = [d.between(0, 12), angle + Math.PI + d.between(-0.6, 0.6)]
    const velocity: XYZ = [ballSpeed * Math.cos(ballWay), ballSpeed * Math.sin(ballWay), 0]
    physics.add(state(from, velocity))
    let hit: Hit | undefined
    const placeAt = (time: number): Pose => ({
      at: [(way[0] * time) / STEP, (way[1] * time) / STEP],
      angle: (turn * time) / STEP,
    })
    const ballAt = (time: number): XYZ => [from[0] + velocity[0] * time * 1000, from[1] + velocity[1] * time * 1000, 20]
    let step = 0
    for (; step < 60 && !hit; step++) {
      go(physics, 'it', way, turn)
      physics.step()
      hit = physics.hits[0]
    }
    const end = hit ? (step - 1) * STEP + hit.after : step * STEP
    // Never deeper than the solver counts as a touch, at any moment before the hit.
    for (let k = 0; k < 400; k++) {
      const time = (end * k) / 400
      assert.ok(roomAt(shape, placeAt(time), ballAt(time)) > -0.01, `shot ${i}: too deep at ${time}, hit at ${end}`)
    }
    if (hit) {
      hits++
      const room = roomAt(shape, placeAt(end), ballAt(end))
      assert.ok(Math.abs(room) < 0.002, `shot ${i}: ${room} mm away at the hit`)
    }
  }
  assert.ok(hits > 200, `only ${hits} hits`)
})

test('a carried solid that only slides or only turns is the same as today', () => {
  const d = dice(32)
  for (let i = 0; i < 60; i++) {
    const [slides, shape] = [i % 2 === 0, d.pick([star(60, 25), square(35)])]
    const [change, start] = [slides ? stride(d.between(-8, 8)) : d.between(-8, 8), d.between(0, 2 * Math.PI)]
    const ball = state(
      [100 * Math.cos(start), 100 * Math.sin(start), 20],
      [-5 * Math.cos(start), -5 * Math.sin(start), 0],
      [d.between(-900, 900), 0, d.between(-900, 900)],
    )
    const ways: number[][] = []
    for (const isCarried of [true, false]) {
      const motion = isCarried ? { is: 'carried' as const, at: STILL } : slides ? { is: 'slide' as const, along: [1, 0, 0] as const } : { is: 'turn' as const, at: STILL } // prettier-ignore
      const physics = open([solid('it', shape, { motion })])
      physics.add(ball)
      const way: number[] = []
      for (let k = 0; k < 60; k++) {
        if (isCarried) go(physics, 'it', slides ? [change, 0] : [0, 0], slides ? 0 : change)
        else physics.aim('it', physics.moved('it') + change)
        physics.step()
        const { x, y, vx, vy } = ballOf(physics)
        way.push(x, y, vx * 10, vy * 10, physics.hits.length)
      }
      ways.push(way)
    }
    // The search may stop up to 0.001 mm early, and a hit on a corner makes that larger.
    const apart = Math.max(...ways[0]!.map((value, k) => Math.abs(value - ways[1]![k]!)))
    assert.ok(apart < 0.1, `scene ${i}, ${slides ? 'slides' : 'turns'} with ${change}: ${apart} apart`)
  }
})

test('one speed added to everything changes no shot', () => {
  const d = dice(33)
  let met = 0
  for (let i = 0; i < 100; i++) {
    const shape = d.pick([star(60, 25), square(35)])
    const [turn, start] = [d.between(-3, 3), d.between(0, 2 * Math.PI)]
    const all: XY = [d.between(-4, 4), d.between(-4, 4)]
    const ends: number[][] = []
    for (const [ux, uy] of [[0, 0], all] as XY[]) {
      const physics = open([carried('it', shape)])
      physics.add(
        state([90 * Math.cos(start), 90 * Math.sin(start), 20], [ux - 4 * Math.cos(start), uy - 4 * Math.sin(start), 0]),
      )
      for (let k = 0; k < 40; k++) {
        go(physics, 'it', [stride(ux), stride(uy)], turn)
        physics.step()
        met += physics.hits.length
      }
      const { x, y, vx, vy, sz } = ballOf(physics)
      ends.push([x - 40 * stride(ux), y - 40 * stride(uy), vx - ux, vy - uy, sz])
    }
    ends[0]!.forEach((value, k) =>
      assert.ok(near(value, ends[1]![k]!, 1e-4 * (1 + Math.abs(value))), `scene ${i}: ${ends.join(' | ')}`),
    )
  }
  assert.ok(met > 100)
})

test('no ball gets into a star that turns, slides, and reverses in each step, also not from one of its dents', () => {
  const d = dice(34)
  const shape = star(70, 25)
  let hits = 0
  for (let i = 0; i < 40; i++) {
    const room = [[-150, -150], [150, -150], [150, 150], [-150, 150], [-150, -150]] as const // prettier-ignore
    const physics = open(
      [floor(), solid('room', wall(room, 5, 0, 300)), carried('star', shape, { bounce: d.pick([0, 0.5, 0.9]) })],
      SLOPE,
    )
    // As deep in a dent as a ball fits.
    let far = 25
    const inDent = (): XYZ => [far * Math.cos(Math.PI / 5), far * Math.sin(Math.PI / 5), R]
    while (!physics.isFree(inDent(), R)) far++
    physics.add(state(inDent()))
    for (let k = 0; k < 240; k++) {
      const { at } = physics.where('star')
      const sign = k % 2 ? 1 : -1
      const [speed, way] = [d.between(0, 6), d.between(0, 2 * Math.PI)]
      const back = [-at[0] * 0.05, -at[1] * 0.05] as const
      go(
        physics,
        'star',
        [stride(speed) * Math.cos(way) * sign + back[0], stride(speed) * Math.sin(way) * sign + back[1]],
        sign * d.between(0, 14),
      )
      physics.step()
      hits += physics.hits.length
      const { x, y, z, vx, vy } = ballOf(physics)
      const deep = -roomAt(shape, physics.where('star'), [x, y, z])
      assert.ok(deep < 0.02, `scene ${i}, step ${k}: ${deep} mm deep`)
      assert.ok(Math.abs(x) < 145 - R + 0.02 && Math.abs(y) < 145 - R + 0.02, 'it left the room')
      assert.ok(Math.hypot(vx, vy) <= 25.01, `${Math.hypot(vx, vy)} m/s`)
    }
  }
  assert.ok(hits > 1000, `only ${hits} hits`)
})

test('a carried solid that only slides goes around no ball that cannot move', () => {
  // It does not turn, but it moves, and that is enough to run into a jammed ball.
  const physics = open([floor(), solid('wall', wall([[60, -60], [60, 60]], 5)), firm('it', square(20))]) // prettier-ignore
  physics.add(state([20 + 3 + R + 5, 0, R]))
  for (let i = 0; i < 400; i++) {
    go(physics, 'it', [0.6, 0], 0)
    physics.step()
    assert.ok(roomAt(square(20), physics.where('it'), [ballOf(physics).x, ballOf(physics).y, R]) > -0.02, `step ${i}`)
  }
  assert.ok(physics.blocked('it') && ballOf(physics).x < 55 - R + 0.02)
  assert.equal(run(physics, 10, () => go(physics, 'it', [0.6, 0], 0)).length, 0, 'a squeeze is silent')
  run(physics, 30, () => go(physics, 'it', [-1, 0], 0.5))
  assert.ok(!physics.blocked('it') && physics.where('it').at[0] < 20)
})

test('between two carried solids, a ball gets no faster than the tests reach, stays outside of both, and comes free', () => {
  const d = dice(36)
  let [blocked, fastest] = [0, 0]
  for (let i = 0; i < 60; i++) {
    const bounce = d.pick([0.5, 0.8, 1])
    const shapes = { left: square(30), right: star(50, 25) }
    const physics = open([floor(), firm('left', shapes.left, { bounce }), firm('right', shapes.right, { bounce })], SLOPE)
    physics.switch('left', false)
    physics.switch('right', false)
    physics.jump('left', { at: [-90, d.between(-10, 10)], angle: d.between(0, 90) })
    physics.jump('right', { at: [100, d.between(-10, 10)], angle: d.between(0, 72) })
    physics.add(state([d.between(-10, 10), 0, R]))
    assert.ok(physics.switch('left', true) && physics.switch('right', true))
    const speed = d.pick([1, 4, 9])
    for (let k = 0; k < 160; k++) {
      const way = k < 120 ? 1 : -1
      go(physics, 'left', [way * stride(speed), 0], d.between(-2, 2))
      go(physics, 'right', [-way * stride(speed), 0], d.between(-2, 2))
      physics.step()
      if (physics.blocked('left')) blocked++
      const { x, y, z, vx, vy } = ballOf(physics)
      fastest = Math.max(fastest, Math.hypot(vx, vy))
      for (const id of ['left', 'right'] as const) {
        const deep = -roomAt(shapes[id], physics.where(id), [x, y, z])
        assert.ok(deep < 0.02, `scene ${i}, step ${k}: ${deep} mm deep in ${id}`)
      }
    }
    assert.ok(!physics.blocked('left') && !physics.blocked('right'), 'the ball is free when they go apart')
  }
  assert.ok(blocked > 100, `squeezed for only ${blocked} steps`)
  assert.ok(fastest > 10 && fastest <= 25.01, `${fastest} m/s`)
})

test('between a carried solid and a gate that closes, a ball gets no faster either', () => {
  const d = dice(5)
  let fastest = 0
  for (let i = 0; i < 400; i++) {
    const bounce = d.pick([0.5, 0.8, 1])
    const gate = solid('gate', wall([[60, -60], [60, 60]], 5, 0, LOW), { bounce, motion: { is: 'slide', along: [-1, 0, 0] } }) // prettier-ignore
    const at = [d.between(-60, -45), 0, 0] as const
    const physics = open([floor(), gate, carried('it', square(30), { bounce, motion: { is: 'carried', at } })], SLOPE)
    physics.add(state([0, 0, R]))
    const [closes, comes] = [stride(d.between(4, 11.9)), stride(d.between(0, 11.9))]
    for (let k = 0; k < 20; k++) {
      physics.aim('gate', physics.moved('gate') + closes)
      go(physics, 'it', [comes, 0], 0)
      physics.step()
      const { vx, vy } = ballOf(physics)
      fastest = Math.max(fastest, Math.hypot(vx, vy))
    }
  }
  // Without the limit for the gate, it is nearly twice as fast.
  assert.ok(fastest > 20 && fastest <= 25.01, `${fastest} m/s`)
})

/** Two carried stars that go to and fro in a small room with a ball. Gives the first fault that the judge sees inside of the steps. */
function judged(seed: number, inside: (world: World) => readonly MomentInStep[] = insideStep): string | undefined {
  const d = dice(seed)
  const bounce = d.pick([0.3, 0.8])
  const room = solid('room', wall([[-150, -150], [150, -150], [150, 150], [-150, 150], [-150, -150]], 5, 0, 60)) // prettier-ignore
  const enemies = (
    [
      [-90, -80],
      [90, 80],
    ] as const
  ).map(([x, y], i): Solid => {
    const path = Array.from({ length: 11 }, (_, k): XY => {
      const [angle, far] = [(Math.PI * k) / 5, k % 2 ? 20 : 42]
      return [x + far * Math.cos(angle), y + far * Math.sin(angle)]
    })
    return solid(`star${i}`, wall(path, 3, 0, LOW), { bounce, motion: { is: 'carried', at: [x, y, 0] } })
  })
  const solids = [floor(), room, ...enemies]
  const physics = open(solids, SLOPE)
  physics.add(state([0, 0, R], [d.between(-3, 3), d.between(-3, 3), 0]))
  const watch = new Watch(physics, { inside })
  const speeds = enemies.map(() => [d.between(0.5, 5), d.between(0, 360), d.between(-4, 4)] as const)
  const fault = watchFor(watch, 1, (k) => {
    for (const [i, [speed, angle, turn]] of speeds.entries()) {
      const way = k % 48 < 24 ? 1 : -1
      const [x, y] = [Math.cos(angle) * way, Math.sin(angle) * way].map((share) => share * stride(speed)) as [number, number]
      go(physics, enemies[i]!.id, [x, y], turn)
    }
  })
  return fault
}

test('the judge that looks inside of each step sees no fault at two carried stars in a small room', () => {
  for (let seed = 1; seed <= 60; seed++) assert.equal(judged(seed), undefined, `scene ${seed}`)
})

test('the same judge is not blind for carried solids: it finds a middle that is 0.05 mm wrong', () => {
  const moved = (physics: World) =>
    insideStep(physics).map((moment) => ({
      ...moment,
      middles: new Map([...moment.middles!].map(([id, [x, y]]) => [id, [x + 0.05, y] as const])),
    }))
  let found = 0
  for (let seed = 1; seed <= 20; seed++) if (/inside of star|where nothing is/.test(judged(seed, moved) ?? '')) found++
  assert.ok(found > 10, `it found only ${found} of 20`)
})

test('it jumps only while it is switched off, and no ball remembers it', () => {
  const physics = open([floor(), carried('it', square(30)), solid('post', post(200, 0))], SLOPE)
  assert.throws(() => physics.jump('it', { at: [0, 100], angle: 0 }), /switch it off first/)
  assert.throws(() => physics.jump('post', { at: [0, 100], angle: 0 }), /'carried'/)
  // The ball lies on it.
  const id = physics.add(state([0, 30 + 3 + R + 0.01, R]))
  run(physics, 60)
  assert.deepEqual(physics.touching(id), ['floor', 'it'])
  physics.switch('it', false)
  physics.jump('it', { at: [0, -300], angle: 45 })
  assert.deepEqual(physics.where('it'), { at: [0, -300], angle: 45, velocity: [0, 0] })
  assert.equal(physics.switch('it', true), true)
  const alone = open([floor()], SLOPE)
  const { x, y, z, vx, vy, vz, sx, sy, sz } = ballOf(physics)
  // It shows its speed without the half step of gravity that it still gets, because it touched something, see finishForces().
  alone.add(state([x, y, z], plus([vx, vy, vz], SLOPE, STEP / 2), [sx, sy, sz]))
  for (let i = 0; i < 30; i++) {
    physics.step()
    alone.step()
    assert.ok(near(ballOf(physics).y, ballOf(alone).y, 1e-6) && near(ballOf(physics).x, ballOf(alone).x, 1e-6), `step ${i}`)
  }
  // On the ball, it stays off.
  physics.switch('it', false)
  physics.jump('it', { at: [ballOf(physics).x + 30, ballOf(physics).y], angle: 0 })
  assert.equal(physics.switch('it', true), false)
})

test('a game saved during a squeeze goes on with the same bits', () => {
  const make = (): World => {
    const physics = open([floor(), solid('wall', wall([[110, -60], [110, 60]], 5)), carried('it', square(30))], [0, 0, -9.8]) // prettier-ignore
    physics.add(state([70, 4, R]))
    return physics
  }
  const play = (physics: World, from: number, to: number): string[] =>
    Array.from({ length: to - from }, (_, i) => {
      go(physics, 'it', [from + i < 150 ? 0.4 : -0.7, 0.01], 0.1)
      physics.step()
      return JSON.stringify([physics.balls, physics.hits, physics.where('it'), physics.blocked('it')])
    })
  const first = make()
  const before = play(first, 0, 120)
  assert.ok(
    before.some((line) => line.endsWith('true]')),
    'it squeezes',
  )
  go(first, 'it', [0.4, 0.01], 0.1)
  const saved = JSON.parse(JSON.stringify(first.save()))
  const second = make()
  second.load(saved)
  for (const physics of [first, second]) physics.step()
  assert.deepEqual(play(second, 121, 240), play(first, 121, 240))
})

test('carried solids that no ball touches change no bit, beside flippers that swing and four balls', () => {
  const played = (more: readonly Solid[]): readonly string[] => {
    const physics = small()
    for (const one of more) physics.put(one)
    const steps: string[] = []
    play(physics, 0, 2400, () => {
      steps.push(JSON.stringify([physics.balls, physics.hits]))
      for (const { id } of more) go(physics, id, [Math.sin(steps.length / 20) * 4, Math.cos(steps.length / 20) * 4], 3)
    })
    return steps
  }
  // Outside of the walls, from 25 mm on, and below the flippers.
  const places = [[450, 100], [450, 650], [-450, 300], [0, -150]] as const // prettier-ignore
  const carried = places.map(([x, y], i): Solid => {
    const motion = { is: 'carried', at: [x, y, 0] } as const
    return solid(`carried${i}`, closed([[x - 30, y], [x + 30, y], [x, y + 40]]), { motion }) // prettier-ignore
  })
  const [without, beside] = [played([]), played(carried)]
  assert.equal(
    without.findIndex((step, k) => step !== beside[k]),
    -1,
    'the balls went another way from this step on',
  )
})

test('what a carried solid cannot be is an error that says how to repair it', () => {
  const physics = open([carried('it', square(30))])
  const motion = { is: 'carried', at: STILL } as const
  assert.throws(() => physics.put(solid('arc', { is: 'arc', at: [300, 0], radius: 30, start: 0, sweep: 360, thick: 6, bottom: 0, top: 30 }, { motion })), /arc[\s\S]*Fix:/) // prettier-ignore
  assert.throws(() => physics.put(sensor('sensor', wall([[300, 0], [330, 0]]), { motion })), /sensor[\s\S]*Fix:/) // prettier-ignore
  assert.throws(() => physics.aim('it', 3), /carry/)
  assert.throws(() => physics.carry('it', { at: [30, 0], angle: 90 }), /m\/s[\s\S]*where/)
  assert.throws(() => physics.carry('it', { at: [NaN, 0], angle: 0 }), /normal numbers/)
})

test('a jump forgets where the solid should have gone', () => {
  const physics = open([solid('lift', wall([[0, 0], [40, 0]]), { motion: { is: 'carried', at: STILL } })]) // prettier-ignore
  physics.carry('lift', { at: [5, 0], angle: 3 })
  physics.switch('lift', false)
  physics.jump('lift', { at: [100, 50], angle: 20 })
  physics.switch('lift', true)
  physics.step()
  const { at, angle } = physics.where('lift')
  assert.deepEqual([...at, angle].map(Math.round), [100, 50, 20])
})
