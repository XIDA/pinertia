// What happens at a hit: speeds, answers of `decide`, reports, and times.
import assert from 'node:assert/strict'
import test from 'node:test'
import { type Answer, type Bounce, type Hit, limits, type Motion, type Shape, type XYZ } from '../src/index.ts'
import {
  ballOf,
  dice,
  flipper,
  floor,
  near,
  open,
  post,
  R,
  run,
  runToHit,
  SLOPE,
  solid,
  state,
  STEP,
  STILL,
  wall,
} from './support.ts'

const SHOTS = 1000

test('a bumper sees the exact speed and gives the exact speed back', () => {
  const d = dice(9)
  let seen = 0
  const kick = (hit: Hit): Answer => 0.8 + (seen = hit.speed) * 0.5
  const physics = open([solid('bumper', post(0, 600, 25), { decide: kick })])
  const id = physics.add(state([200, 600, 20]))
  for (let i = 0; i < SHOTS; i++) {
    const [speed, beside] = [d.between(0.3, 15), d.between(-15, 15)]
    const far = Math.sqrt(38.5 ** 2 - beside ** 2)
    physics.place(id, state([-far - d.between(1, 100), 600 + beside, 20], [speed, 0, 0]))
    const hit = runToHit(physics, 90)
    assert.ok(hit)
    const toward = (speed * far) / 38.5
    const { vx, vy } = ballOf(physics)
    const away = (vx * -far + vy * beside) / 38.5
    assert.ok(near(seen, toward, 1e-6), `${seen} instead of ${toward} m/s`)
    assert.ok(near(away, 0.8 + toward * 0.5, 1e-6), `${away} m/s away after ${toward} m/s`)
  }
})

test('a ball at rest that `decide` kicks away is a hit, and one that stays at rest is none', () => {
  const answers: [count: number, answer: (hit: Hit) => Answer][] = [
    [1, () => 1.6],
    [0, () => 0],
    [0, ({ speed }) => speed / 2],
    [0, () => 'bounce'],
  ]
  for (const [count, decide] of answers) {
    const kicker = solid('kicker', wall([[-50, 0], [50, 0]], 5, -50), { decide }) // prettier-ignore
    const physics = open([kicker, floor()], SLOPE)
    physics.add(state([0, 5 + R, R]))
    const hits = run(physics, 20)
    assert.equal(hits.length, count, String(decide))
    assert.ok(hits.every(({ solid: id, speed }) => id === 'kicker' && speed < limits.restSpeed))
    assert.equal(ballOf(physics).vy > 1, count > 0, 'it was kicked')
  }
})

test('a plain wall reports each hit once', () => {
  const d = dice(2)
  const line: Shape = wall([[0, -100], [0, 100]], 4) // prettier-ignore
  const physics = open([solid('plain', line)])
  const id = physics.add(state([200, 0, 20]))
  for (let i = 0; i < SHOTS; i++) {
    const speed = d.between(0.3, 15)
    physics.place(id, state([-17.5 - speed * 4.2 * d.between(0.1, 3), 0, 20], [speed, 0, 0]))
    const hits = run(physics, 6)
    assert.equal(hits.length, 1)
    assert.ok(near(hits[0]!.speed, speed, 1e-9) && near(ballOf(physics).vx, -speed / 2, 1e-9))
  }
})

/** Share of the speed that comes back, worked out by hand for slow 0.8 and fast 0.5. */
const RUBBER_SHARES = [[0.5, 0.8], [1, 0.8], [4, 2 / 3], [10, 0.5], [25, 4 / 13]] as const // prettier-ignore

test('rubber gives back less of a fast hit', () => {
  const physics = open([solid('rubber', wall([[0, -100], [0, 100]]), { bounce: { slow: 0.8, fast: 0.5 } })]) // prettier-ignore
  const id = physics.add(state([200, 0, 20]))
  for (const [speed, share] of RUBBER_SHARES) {
    physics.place(id, state([-30, 0, 20], [speed, 0, 0]))
    runToHit(physics)
    assert.ok(near(ballOf(physics).vx, -speed * share, 1e-9), `${speed} m/s: ${ballOf(physics).vx}`)
  }
})

test('rubber with two equal shares gives the same bits as a plain number', () => {
  const play = (bounce: Bounce): string => {
    const box = solid('box', [wall([[-90, -90], [90, -90], [90, 90], [-90, 90], [-90, -90]], 4), post(20, 10, 12)], { bounce }) // prettier-ignore
    const physics = open([box, floor()], [0.3, -1.11, -9.74], 2)
    physics.add(state([-60, -50, R], [6, 9, 0]))
    physics.add(state([-60, 50, R], [-3, 11, 0]))
    run(physics, 1500)
    return JSON.stringify(physics.balls)
  }
  const plain = play(0.7)
  assert.equal(play({ slow: 0.7, fast: 0.7 }), plain)
  assert.notEqual(play({ slow: 0.7, fast: 0.69 }), plain)
})

test('hits of one step come in the order of time', () => {
  const d = dice(4)
  const lines = [0, 1, 2, 3, 4, 5].map((i) => solid(`post${i}`, wall([[0, i * 100 - 20], [0, i * 100 + 20]], 2))) // prettier-ignore
  const physics = open(lines, STILL, 6)
  const balls = lines.map((_, i) => physics.add(state([-200, i * 100, 20])))
  for (let k = 0; k < 300; k++) {
    const times = balls.map((id, i) => {
      const [speed, at] = [d.between(4, 10), STEP * d.between(0.05, 0.95)]
      physics.place(id, state([-15.5 - speed * 1000 * at, i * 100, 20], [speed, 0, 0]))
      return at
    })
    physics.step()
    const order = [0, 1, 2, 3, 4, 5].sort((a, b) => times[a]! - times[b]!)
    assert.deepEqual(physics.hits.map((hit) => hit.solid), order.map((i) => `post${i}`)) // prettier-ignore
    physics.hits.forEach((hit, i) => assert.ok(near(hit.after, times[order[i]!]!, 1e-7)))
  }
})

test('a one-way gate and a wall for one ball let the right balls through', () => {
  const d = dice(5)
  const gate = solid('gate', wall([[-250, 450], [-120, 450]], 2), { decide: (hit) => (hit.away[1] < 0 ? 'pass' : 'bounce') }) // prettier-ignore
  const redOnly = solid('red only', wall([[120, 450], [250, 450]], 2), { decide: (_, ball) => (ball.tag === 'red' ? 'pass' : 'bounce') }) // prettier-ignore
  const physics = open([gate, redOnly])
  const id = physics.add(state([0, 0, 20]))
  for (let i = 0; i < SHOTS; i++) {
    const [isGate, isUp, isRed, speed] = [i % 2 === 0, d.next() < 0.5, d.next() < 0.5, d.between(0.3, 15)]
    physics.change(id, { tag: isRed ? 'red' : 'blue' })
    physics.place(id, state([isGate ? -185 : 185, isUp ? 400 : 500, 20], [0, isUp ? speed : -speed, 0]))
    run(physics, Math.ceil(90 / speed / 1000 / STEP) + 1)
    const isThrough = ballOf(physics).y > 450 === isUp
    assert.equal(isThrough, isGate ? isUp : isRed, `${isGate ? 'gate' : 'red only'}, up ${isUp}, red ${isRed}, ${speed} m/s`)
  }
})

test('a ball that may pass a solid flies through all of its pieces in a straight line', () => {
  const d = dice(6)
  let asked = 0
  const decide = (): Answer => (asked++, 'pass')
  const bent = solid('bent', wall([[-60, 0], [0, 10], [60, 0], [60, 40]], 3), { decide }) // prettier-ignore
  const round = (id: string, y: number, radius: number, r: number) =>
    solid(id, { is: 'arc', at: [0, y], radius, start: 0, sweep: 360, thick: 2 * r, bottom: 0, top: 40 }, { decide })
  const physics = open([bent, round('round', 200, 60, 3), round('thicker than the ball', 400, 50, 30)])
  const id = physics.add(state([0, -50, 20]))
  for (let i = 0; i < 500; i++) {
    const [speed, x] = [d.between(0.3, 15), d.between(-50, 50)]
    physics.place(id, state([x, -40, 20], [0, speed, 0]))
    asked = 0
    run(physics, Math.ceil(620 / speed / 1000 / STEP))
    const { x: now, vy } = ballOf(physics)
    assert.ok(near(now, x, 1e-6) && near(vy, speed, 1e-9), `from ${x} to ${now}`)
    assert.ok(asked <= 9, `${asked} questions`)
  }
})

test('the exact answer of `decide` is the speed away from the surface, also of a moving one', () => {
  const d = dice(7)
  const line = wall([[-40, 0], [40, 0]], 5, 0, 60) // prettier-ignore
  const motions: Record<string, Motion | undefined> = {
    still: undefined,
    slide: { is: 'slide', along: [0, 1, 0] },
    turn: { is: 'turn', at: [-60, 0, 0] },
    // So heavy and without a coil: it turns with the ball for a moment.
    hinge: { is: 'hinge', at: [-60, 0, 0], stops: [-0.1, 57], tipWeight: 2 },
  }
  const answers: [string, (speed: number) => Answer][] = [
    ['0', () => 0],
    ['a tenth', (speed) => speed * 0.1],
    ['3 m/s', () => 3],
    ['pass', () => 'pass'],
    ['bounce', () => 'bounce'],
  ]
  let count = 0
  for (const [name, motion] of Object.entries(motions)) {
    for (const [what, rule] of answers) {
      let first: Hit | undefined
      const decide = (hit: Hit): Answer => rule((first ??= hit).speed)
      const it = solid('it', line, { decide, ...(motion && { motion }) })
      for (let i = 0; i < 50; i++) {
        const [speed, isDriven] = [d.between(0.3, 9), name === 'slide' || name === 'turn']
        const change = name === 'slide' ? d.between(-6, 10) : name === 'turn' ? d.between(-3, 9) : 0
        const physics = open([it])
        const isAbove = name !== 'hinge'
        const id = physics.add(state([d.between(-20, 40), isAbove ? 30 : -30, 30], [0, isAbove ? -speed : speed, 0]))
        first = undefined
        for (let k = 0; k < 60 && !first; k++) {
          if (isDriven) physics.aim('it', physics.moved('it') + change)
          physics.step()
        }
        if (!first) continue
        const { after: at, place, away, speed: arrival } = first as Hit
        const ball = ballOf(physics)
        const before = motion ? physics.moved('it') : 0
        physics.remove(id)
        // A hinge without a coil goes on with the speed that the ball gave it.
        if (name === 'hinge') physics.step()
        const turning = ((name === 'hinge' ? physics.moved('it') - before : change) / STEP) * (Math.PI / 180)
        const surface: XYZ =
          name === 'slide' ? [0, change / STEP / 1000, 0] : [(-turning * place[1]) / 1000, (turning * (place[0] + 60)) / 1000, 0]
        const leaves = (ball.vx - surface[0]) * away[0] + (ball.vy - surface[1]) * away[1]
        const answer = rule(arrival)
        const wanted = answer === 'pass' ? -arrival : answer === 'bounce' ? arrival / 2 : answer
        // A ball that leaves slowly is pushed again by a wall that goes on turning until the end of the step.
        const pushed = name === 'turn' || name === 'hinge' ? (turning ** 2 * (place[0] + 60) * (STEP - at)) / 1000 : 0
        assert.ok(near(leaves, wanted, 0.003 + arrival * 0.01 + pushed), `${name}, ${what}: ${leaves} instead of ${wanted} m/s`)
        count++
      }
    }
  }
  assert.ok(count > 800, `only ${count} hits`)
})

test('balls bounce on the top and under the bottom of every shape', () => {
  const d = dice(8)
  const circle = (radius: number, start: number, sweep: number, wide: number) => (): XYZ => {
    const [angle, far] = [((start + d.next() * sweep) * Math.PI) / 180, radius + d.between(-wide, wide)]
    return [Math.cos(angle) * far, Math.sin(angle) * far, 0]
  }
  const arc = (radius: number, start: number, sweep: number, r: number): Shape => ({
    is: 'arc',
    at: [0, 0],
    radius,
    start,
    sweep,
    thick: 2 * r,
    bottom: 20,
    top: 50,
  })
  const along = (): XYZ => {
    const share = d.between(-1, 1)
    return [share * 60, 15 + share * 15 + d.between(-3, 3), 0]
  }
  const road: Shape = { is: 'road', path: [[0, -100, 20], [0, 100, 20]], width: 60, side: 30 } // prettier-ignore
  const cases: [string, Shape, () => XYZ, boolean][] = [
    ['post', wall([[0, 0]], 12, 20, 50), circle(0, 0, 360, 11), true],
    ['wall', wall([[-60, 0], [60, 30]], 4, 20, 50), along, true], // prettier-ignore
    ['round wall', arc(100, 17, 115, 4), circle(100, 17, 115, 3), true],
    ['ring', arc(60, 0, 360, 10), circle(60, 0, 360, 9), true],
    ['side of a road', road, () => [d.pick([-30, 30]), d.between(-90, 90), 0], false],
  ]
  for (const motion of [undefined, { is: 'turn', at: STILL } as const]) {
    for (const [name, shape, spot, hasBottom] of cases) {
      const physics = open([solid('it', shape, motion && { motion })])
      const id = physics.add(state([500, 0, 20]))
      for (let i = 0; i < 200; i++) {
        const isAbove = !hasBottom || i % 2 === 0
        const [[x, y], speed, far] = [spot(), d.between(0.3, 14), d.between(5, 25)]
        physics.place(id, state([x, y, isAbove ? 50 + R + far : 20 - R - far], [0, 0, isAbove ? -speed : speed]))
        const hit = runToHit(physics, 60)
        run(physics, 2)
        const { z } = ballOf(physics)
        assert.ok(hit && (isAbove ? z > 35 : z < 35), `${name}, ${motion ? 'movable' : 'still'}: ball at ${z}`)
      }
    }
  }
})

test('a ball rolls over the seams of floors and roads as on one plate', () => {
  const d = dice(10)
  const road = solid('road', { is: 'road', path: [[-600, 0, 0], [-600, 200, 0], [-590, 400, 0], [-570, 600, 0], [-540, 800, 0]], width: 100, side: 0 }) // prettier-ignore
  const physics = open([floor(-300, -100, 300, 1000), road], [0, 0, -9.81])
  const id = physics.add(state([0, 0, 500]))
  for (let i = 0; i < 200; i++) {
    const onRoad = i % 2 === 0
    const [speed, angle] = [d.between(1, 14), onRoad ? d.between(1.45, 1.55) : d.between(1.2, 1.9)]
    const [vx, vy] = [Math.cos(angle) * speed, Math.sin(angle) * speed]
    const spin: XYZ = [-(vy / R) * 57295.8, (vx / R) * 57295.8, 0]
    physics.place(id, state(onRoad ? [-600, 20, R] : [d.between(-100, 100), -60, R], [vx, vy, 0], spin))
    const end = onRoad ? 700 : 900
    for (let k = 0; k < 240 && ballOf(physics).y < end; k++) {
      physics.step()
      const ball = ballOf(physics)
      if (Math.abs(ball.x - (onRoad ? -585 : 0)) > (onRoad ? 60 : 280)) break
      assert.ok(near(ball.z, R, 0.1), `it hops to ${ball.z}`)
      assert.ok(near(Math.atan2(ball.vy, ball.vx), angle, 1e-4), 'it turns')
    }
  }
})

test('a fast ball that flies exactly into the middle of a corner keeps its bounce', () => {
  // It hits both walls many times at the same moment, and must still come back with 1.7 m/s.
  for (const angle of [15, 20, 25, 40, 70]) {
    for (const bounce of [0.35, 0.5, 0.8]) {
      const [sin, cos] = [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)]
      const sides = [-1, 1].map((side) => solid(`side ${side}`, wall([[0, 0], [side * 300 * sin, 300 * cos]], 2, -50, 50), { bounce, grip: 0 })) // prettier-ignore
      const speeds: number[] = []
      for (const beside of [0, 0.01]) {
        const physics = open(sides)
        physics.add(state([beside, (R + 2) / sin + 60, 0], [0, -10, 0]))
        run(physics, 40)
        const { vx, vy } = ballOf(physics)
        speeds.push(Math.hypot(vx, vy))
      }
      assert.ok(near(speeds[0]!, speeds[1]!, 0.01), `${angle} degrees, bounce ${bounce}: ${speeds.join(' and ')} m/s`)
    }
  }
})

test('a ball that a flipper carries is silent, and a ball that it hits is not', () => {
  // The motor goes in 16 ticks for each step, and the ball learns the new speed at each tick. These ticks are no hits.
  for (const along of [15, 40, 65]) {
    const physics = open([floor(), flipper('bat', 0, 0, 1)], [-0.45, -1, -9.74])
    const turn = (-25 * Math.PI) / 180
    const out = 9 + R + 0.02
    const id = physics.add(
      state([along * Math.cos(turn) - out * Math.sin(turn), along * Math.sin(turn) + out * Math.cos(turn), R]),
    )
    run(physics, 30)
    assert.ok(physics.touching(id).includes('bat'))
    physics.power('bat', true)
    const hits = run(physics, 30).filter((hit) => hit.solid === 'bat')
    assert.ok(Math.hypot(ballOf(physics).vx, ballOf(physics).vy) > 1, 'it is shot')
    assert.ok(
      hits.length === 0,
      `${along} mm along: ${hits.length} hits, ${hits.slice(0, 4).map((hit) => hit.speed.toFixed(2))} m/s`,
    )
    // The same bat meets a ball that waits a little above it.
    const other = open([floor(), flipper('bat', 0, 0, 1)])
    other.add(state([50, 20, R]))
    other.power('bat', true)
    assert.ok(runToHit(other)!.speed > 1)
  }
})

test('no two hits of a step come from the same side, also in a round ring', () => {
  // Four hits, and two of them come from the same side.
  const ring = solid('ring', { is: 'arc', at: [0, 0], radius: 20.5, thick: 6, start: 0, sweep: 360, bottom: 0, top: 40 }, { bounce: 1, grip: 0 }) // prettier-ignore
  let hits = 0
  for (const x of [0, 1, 2, 3, 3.04, 4])
    for (const speed of [5, 10, 20]) {
      const physics = open([ring], [0, -9.81, 0])
      physics.add(state([0, x, 20], [speed, 0, 0]))
      for (let i = 0; i < 60; i++) {
        physics.step()
        hits += physics.hits.length
        for (const [n, { away }] of physics.hits.entries())
          for (const other of physics.hits.slice(n + 1)) {
            const alike = away[0] * other.away[0] + away[1] * other.away[1]
            assert.ok(alike <= 0.7, `step ${i}: two hits whose directions are ${alike} alike`)
          }
      }
    }
  assert.ok(hits > 500, `${hits} hits`)
})

test('a free ball that a force shoots at a bumper is a hit, also if it needs less than a step', () => {
  for (const [gap, own, pull] of [
    [1.5, 0, 120],
    [0.5, 0, 120],
    [1.5, 0.1, 120],
    [3, 0, 200],
    [0.4, 0, 60],
  ] as const) {
    // prettier-ignore
    const decide = ({ speed }: Hit): Answer => (speed > 0.1 ? 1.7 : 'bounce')
    const physics = open([solid('bumper', post(0, 0, 25), { decide })])
    physics.add(state([0, 25 + R + gap, 20], [0, own, 0]))
    physics.force = () => [0, -pull, 0]
    physics.step()
    assert.equal(physics.hits.length, 1, `${gap} mm away, ${pull} m/s²`)
    // The speed of a real fall over this gap. The push of a step comes at once, so it cannot be exact.
    const real = Math.sqrt(own * own + (2 * pull * gap) / 1000)
    assert.ok(near(physics.hits[0]!.speed, real, 0.08 * real), `${physics.hits[0]!.speed} instead of ${real} m/s`)
    assert.ok(near(ballOf(physics).vy, 1.7, 0.5 * pull * STEP), `it leaves with ${ballOf(physics).vy} m/s`)
  }
})

test('a ball that a force holds lies still, also at a part with a lively bounce', () => {
  for (const bounce of [0.2, 0.5, 0.65, 0.8, 0.95])
    for (const pull of [13, 40, 120, 400]) {
      const physics = open([solid('post', post(0, 0, 25), { bounce })])
      physics.add(state([0, 25 + R, 20]))
      physics.force = () => [0, -pull, 0]
      const heard = run(physics, 240)
      assert.equal(heard.length, 0, `bounce ${bounce}, ${pull} m/s²: ${heard.length} hits`)
      assert.ok(near(ballOf(physics).y, 25 + R, 0.001), `it trembles by ${ballOf(physics).y - 25 - R} mm`)
    }
})

test('a ball that comes out of a jam, hits another side of the same solid, and jams again tells that hit', () => {
  // The same walls as two solids tell it, too.
  const sides = [wall([[-30, 18.9], [30, 18.9]], 5), wall([[18.9, -30], [18.9, 30]], 5)] // prettier-ignore
  for (const walls of [[solid('box', sides)], [solid('box', sides[0]!), solid('right', sides[1]!)]]) {
    const down = solid('down', wall([[-30, -18.5], [30, -18.5]], 5), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
    const left = solid('left', wall([[-28.5, -30], [-28.5, 30]], 5), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
    const physics = open([...walls, down, left])
    physics.add(state([-0.8, 0.2, R]))
    for (let i = 0; i < 200 && !physics.blocked('down'); i++) {
      physics.aim('down', physics.moved('down') + 0.01)
      physics.step()
    }
    assert.ok(physics.blocked('down'), 'the ball is jammed')
    physics.aim('down', physics.moved('down') - 5)
    physics.aim('left', 36.6)
    physics.step()
    const right = physics.hits.filter(({ away }) => away[0] < -0.9)
    assert.ok(right.length === 1 && right[0]!.speed > 0.5, JSON.stringify(physics.hits))
  }
})
