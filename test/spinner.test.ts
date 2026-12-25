// A hinge with a `tipBrake`, one that hangs, and one without stops: how long it turns, where it rests, what it holds there, and that it never gives anything back. LONG=1 plays more games.
import assert from 'node:assert/strict'
import test from 'node:test'
import { slope, type Motion, type Solid, type World, type XYZ } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { BALL_KG } from '../src/world/movement.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, energyOf, floor, flipper, near, open, post, R, run, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

type Hinge = Extract<Motion, { is: 'hinge' }>
const EARTH = 9.81
/** The far end of its plate, in mm. */
const FAR_END = 40

const GAMES = process.env['LONG'] ? 400 : 30

/** An upright plate that turns around a post in its middle, so also a ball on a floor turns it. */
const spinner = (motion: Partial<Hinge>, more: Partial<Solid> = {}): Solid =>
  solid('spinner', wall([[1 - FAR_END, 0], [FAR_END - 1, 0]], 1), { motion: { is: 'hinge', at: [0, 0, 0], ...motion }, ...more }) // prettier-ignore
/** The speed of its far end for each step, in m/s. */
const speeds = (world: World, steps: number, before?: (step: number) => void): number[] =>
  Array.from({ length: steps }, (_, step) => {
    const was = world.moved('spinner')
    before?.(step)
    world.step()
    return ((((world.moved('spinner') - was) * Math.PI) / 180) * FAR_END) / 1000 / STEP
  })

/** A ball hits its plate and is taken away. */
function hitOnce(world: World, speed = 2): void {
  const ball = world.add(state([25, 30, R], [0, -speed, 0]))
  while (world.hits.length === 0) world.step()
  world.remove(ball)
  world.step()
}

test('its far end loses `tipBrake` x 9.81 m/s in each second, whatever its weight and the gravity are, and then it rests', () => {
  for (const tipBrake of [0.05, 0.2, 1])
    for (const tipWeight of [0.05, 0.2, 3])
      for (const gravity of [[0, 0, 0], SLOPE] as XYZ[]) {
        const world = open([spinner({ tipBrake, tipWeight })], gravity)
        hitOnce(world, 1)
        const [first, ...others] = speeds(world, 2 + Math.ceil(2.5 / (tipBrake * EARTH * STEP)))
        const lost = tipBrake * EARTH * STEP
        others.forEach((speed, i) => {
          const wanted = -Math.max(0, -first! - (i + 1) * lost)
          assert.ok(near(speed, wanted, 1e-9), `tipBrake ${tipBrake}, step ${i}: ${speed} instead of ${wanted} m/s`)
        })
        assert.ok(first! < -0.15 && others.at(-1) === 0, `it began with ${first} m/s`)
        // The way of an even loss of speed. Each step has its speed after the push, so it can be shorter by one step.
        const way = others.reduce((sum, speed) => sum - speed * STEP, 0)
        const wanted = first! ** 2 / 2 / (tipBrake * EARTH)
        assert.ok(way <= wanted + 1e-9 && way >= wanted + first! * STEP, `tipBrake ${tipBrake}: ${way} instead of ${wanted} m`)
        const rest = world.moved('spinner')
        speeds(world, 100)
        assert.equal(world.moved('spinner'), rest)
      }
})

test('the exact moment of a press does not change how long it turns', () => {
  const ways = [false, true].map((isPressed) => {
    const world = open([spinner({ tipBrake: 0.1 }), flipper('bat', 300, 0, 1)])
    hitOnce(world, 1)
    const seen = speeds(world, 600, (step) => {
      if (isPressed) world.power('bat', step % 3 === 0, ((step * 0.37) % 1) * STEP)
    })
    assert.equal(seen.at(-1), 0)
    return world.moved('spinner')
  })
  assert.ok(near(ways[0]!, ways[1]!, 3), ways.join(' and '))
})

test('without stops, it turns both ways, round and round, and without a brake for ever', () => {
  for (const side of [1, -1]) {
    const world = open([spinner({})])
    world.add(state([25 * side, 30, R], [0, -2, 0]))
    while (world.hits.length === 0) world.step()
    world.step()
    world.remove(world.balls[0]!.id)
    const seen = speeds(world, 2400)
    assert.ok(seen.every((speed) => near(speed, seen[0]!, 1e-9)) && seen[0]! * side < -0.3, `${seen[0]}`)
    assert.ok(world.moved('spinner') * side < -3600, `${world.moved('spinner')} degrees`)
  }
})

test('between two stops, a gate with a brake rests on its way, and also at a stop', () => {
  for (const [tipBrake, isOnWay] of [
    [1, true],
    [0.02, false],
  ] as const) {
    // It opens away from the ball, and its axis counts the other way.
    const world = open([spinner({ stops: [0, -80], tipBrake })])
    hitOnce(world, 0.3)
    speeds(world, 1200)
    const rest = world.moved('spinner')
    assert.ok(isOnWay ? rest < -1 && rest > -79 : near(rest, -80, 1e-9), `${rest} degrees`)
    speeds(world, 100)
    assert.equal(world.moved('spinner'), rest)
  }
})

test('at rest, it holds a ball that leans on its far end with up to `tipBrake` x `tipWeight` of its weight, and gives way to more', () => {
  const near39: XYZ = [FAR_END - 1, 1 + R, R]
  for (const tipBrake of [0.1, 0.5])
    for (const tipWeight of [0.2, 1])
      for (const share of [0.5, 0.97, 1.03, 2])
        for (const withFloor of [false, true])
          for (const withFlipper of [false, true]) {
            const most = (tipBrake * tipWeight * EARTH * FAR_END) / (FAR_END - 1)
            const pull = share * most
            const solids = [spinner({ tipBrake, tipWeight }, { grip: 0 }), flipper('bat', 300, 0, 1)]
            const world = open(withFloor ? [{ ...floor(), grip: 0 }, ...solids] : solids, [0, -pull, withFloor ? -EARTH : 0])
            world.add(state(near39))
            const seen = speeds(world, 12, (step) => withFlipper && world.power('bat', step % 8 < 4, 0.001))
            const text = `tipBrake ${tipBrake}, weight ${tipWeight}, share ${share}, floor ${withFloor}, flipper ${withFlipper}`
            const tip = seen.at(-1)!
            if (share < 1) assert.ok(Math.abs(tip) < 1e-6 && Math.abs(world.moved('spinner')) < 1e-4, `${text}: ${tip} m/s`)
            else {
              // The ball and the plate get faster together by what is left of the push.
              const wanted = ((pull - most) / (1 + tipWeight)) * 12 * STEP
              assert.ok(near(-tip, wanted, 0.1 * wanted), `${text}: ${-tip} instead of ${wanted} m/s`)
            }
          }
})

test('friction turns a disc at rest only if it is stronger than the brake', () => {
  const turned = (tipBrake: number): number => {
    const disc = solid('spinner', { is: 'floor', z: 0, outline: [[-60, -60], [60, -60], [60, 60], [-60, 60]] }, { grip: 0.2, motion: { is: 'hinge', at: [0, 0, 0], tipBrake, tipWeight: 0.5 } }) // prettier-ignore
    const world = open([disc], [0, 0, -EARTH])
    world.add(state([50, -10, R], [0, 0.3, 0]))
    speeds(world, 20)
    return world.moved('spinner')
  }
  assert.ok(turned(0.02) > 0.1, `${turned(0.02)} degrees`)
  assert.equal(turned(0.9), 0)
})

test('no hit and no brake gives energy, and no ball gets into its plate', () => {
  for (let seed = 0; seed < GAMES; seed++) {
    const d = dice(seed)
    const [tipBrake, tipWeight] = [d.pick([0.03, 0.2, 1]), d.pick([0.05, 0.2, 2])]
    const plate = spinner({ tipBrake, tipWeight, ...(d.next() < 0.3 && { stops: [0, d.pick([-70, 70])] as const }) }, { bounce: d.pick([0, 0.5, 1]), grip: d.pick([0, 0.2, 1]) }) // prettier-ignore
    const solids = [solid('room', wall([[-90, -90], [90, -90], [90, 90], [-90, 90], [-90, -90]], 5, 0, 60)), plate, solid('post', post(0, 60))] // prettier-ignore
    // Without gravity, the energy of the balls and the plate is exact.
    const world = open(solids, STILL, 3)
    for (const [x, y] of [[-50, 40], [50, 40], [0, -50]] as const) world.add(state([x, y, R], [d.between(-3, 3), d.between(-3, 3), 0])) // prettier-ignore
    const watch = new Watch(world)
    let most = Infinity
    for (let step = 0; step < 480; step++) {
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${step}`)
      const { speed, inverseInertia } = (world as RunningWorld)['solver'].movers[0]!
      const energy = energyOf(world, STILL) + (speed * speed) / inverseInertia / 2 / BALL_KG
      assert.ok(energy <= most + 1e-6, `seed ${seed}, step ${step}: ${energy} after ${most} J for each kg`)
      most = energy
    }
  }
})

/** A plate that hangs on a level axis, and a push that lets it swing. */
const hanging = (hang: number, more: Partial<Hinge> = {}, gravity: XYZ = [0, 0, -EARTH]): World => {
  const plate = wall([[-10, 0], [10, 0]], 1, 100 - FAR_END, 100) // prettier-ignore
  return open([solid('spinner', plate, { motion: { is: 'hinge', at: [0, 0, 100], axis: [1, 0, 0], hang, ...more } })], gravity)
}
/** Gives it a speed in degrees per second, without a ball. */
function turn(world: World, speed: number): void {
  const mover = (world as RunningWorld)['solver'].movers[0]!
  mover.speed = (speed * Math.PI) / 180
}
const angles = (world: World, seconds: number): number[] =>
  Array.from({ length: seconds / STEP }, () => (world.step(), world.moved('spinner')))
/** The angle in which it hangs, from -180 to 180. */
const lean = (angle: number): number => angle - 360 * Math.floor(angle / 360 + 0.5)

test('it swings as long as the formula of a pendulum says, also far, and never gets more', () => {
  // The time of a swing is exact with the mean of Gauss: 2 pi / sqrt(g / length) / mean(1, cos(half of the widest angle)).
  const meanOf = (a: number, b: number): number => (Math.abs(a - b) < 1e-15 ? a : meanOf((a + b) / 2, Math.sqrt(a * b)))
  const length = (FAR_END ** 2 + 1) ** 0.5 / 1000
  for (const hang of [0.1, 1])
    for (const tipWeight of [0.05, 2])
      for (const speed of [30, 400, 700]) {
        const world = hanging(hang, { tipWeight })
        turn(world, speed * Math.sqrt(hang))
        const seen = angles(world, 40)
        const crossings = seen.flatMap((now, i) =>
          i > 0 && seen[i - 1]! < 0 && now >= 0 ? [i - now / (now - seen[i - 1]!)] : [],
        )
        const time = ((crossings.at(-1)! - crossings[0]!) * STEP) / (crossings.length - 1)
        const widest = Math.max(...seen)
        const wanted = (2 * Math.PI) / Math.sqrt((hang * EARTH) / length) / meanOf(1, Math.cos((widest * Math.PI) / 360))
        assert.ok(near(time, wanted, 0.002 * wanted), `hang ${hang}, ${widest} degrees: ${time} instead of ${wanted} s`)
        const parts = [seen.slice(0, 1200), seen.slice(-1200)].map((part) => Math.max(...part))
        assert.ok(near(parts[1]!, parts[0]!, 0.01 * widest), `it swings ${parts.join(' and then ')} degrees`)
      }
})

test('with a brake, it always comes to rest near to where it hangs, also in a table that leans', () => {
  for (const [hang, tipBrake] of [
    [1, 0.1],
    [0.5, 0.1],
    [0.3, 0.2],
    [0.5, 0.005],
  ] as const)
    // prettier-ignore
    for (const [gravity, middle] of [[[0, 0, -EARTH], 0], [slope(20), -20]] as const)
      for (let i = 0; i < 40; i++) {
        const world = hanging(hang, { tipBrake }, gravity)
        // Some of them just reach the top.
        turn(world, (i % 2 ? 1 : -1) * (600 + 37 * i))
        const most = (Math.asin(tipBrake / hang) * 180) / Math.PI
        const seen = angles(world, tipBrake < 0.01 ? 60 : 12)
        const rest = lean(seen.at(-1)! - middle)
        assert.equal(seen.at(-2), seen.at(-1), `hang ${hang}, tipBrake ${tipBrake}, ${i}: it still moves`)
        assert.ok(Math.abs(rest) <= most + 0.01, `hang ${hang}, tipBrake ${tipBrake}, ${i}: ${rest} of ${most} degrees`)
      }
})

test('while it whirls, the brake takes the same on each part of its round, also at the top', () => {
  for (const [hang, tipBrake] of [
    [0.1, 0.05],
    [0.5, 0.1],
  ] as const) {
    const world = hanging(hang, { tipBrake })
    turn(world, 9000)
    const length = (FAR_END ** 2 + 1) ** 0.5 / 1000
    const seen = angles(world, 1)
    // At the same height, the weight has given back all that it took. So only the brake is missing: its strength times the way.
    const speedAt = (step: number): number => (((seen[step]! - seen[step - 1]!) * Math.PI) / 180 / STEP) * length
    const rounds = 10
    const start = 1
    const end = seen.findIndex((angle) => angle >= seen[start]! + 360 * rounds)
    const lost = speedAt(start) ** 2 - speedAt(end) ** 2
    const wanted = 2 * tipBrake * EARTH * 2 * Math.PI * rounds * length
    assert.ok(near(lost, wanted, 0.05 * wanted), `hang ${hang}: it lost ${lost} instead of ${wanted}`)
  }
})

test('a flap between two stops falls back, and holds a ball with its weight and its brake', () => {
  const back = hanging(0.5, { tipBrake: 0.05, stops: [0, 80] }, slope(6.5))
  turn(back, 500)
  const seen = angles(back, 4)
  assert.ok(Math.max(...seen) > 20 && seen.at(-1) === 0, `${seen.at(-1)} degrees`)
  // The table leans, so the flap presses on its stop. A ball with its own gravity pushes it away.
  const [hang, tipBrake, tipWeight] = [1, 0.05, 0.5]
  const gravity = slope(20)
  const most = tipWeight * (hang * -gravity[1] + tipBrake * EARTH) * (Math.hypot(FAR_END, 1) / (FAR_END - R))
  for (const share of [0.9, 1.1]) {
    const flap = hanging(hang, { tipBrake, tipWeight, stops: [0, 80] }, gravity)
    flap.add({ at: [0, -1 - R, 100 - FAR_END + R], gravity: [0, share * most, 0] })
    const moved = angles(flap, 0.1).at(-1)!
    assert.ok(share < 1 ? Math.abs(moved) < 1e-3 : moved > 0.02, `share ${share}: ${moved} degrees`)
  }
})

test('a ball that leans on a plate that hangs comes to rest with it', () => {
  for (const [bounce, grip] of [
    [0, 0],
    [0.5, 0.2],
    [1, 1],
  ] as const)
    for (const pull of [2, 9]) {
      const gravity: XYZ = [0, -pull, -EARTH]
      const plate = solid('spinner', wall([[-15, 0], [15, 0]], 1, 5, 45), { bounce, grip, motion: { is: 'hinge', at: [0, 0, 45], axis: [1, 0, 0], hang: 1, tipBrake: 0.1, tipWeight: 5 } }) // prettier-ignore
      const solids = [floor(), plate, solid('wall', wall([[-40, -30], [40, -30]], 3))] // prettier-ignore
      const world = open(solids, gravity)
      const watch = new Watch(world)
      world.add(state([0, 25, R]))
      for (let step = 0; step < 1200; step++) assert.equal(watch.step(), undefined, `step ${step}`)
      const { vx, vy, vz } = world.balls[0]!
      const was = world.moved('spinner')
      world.step()
      assert.ok(
        Math.hypot(vx, vy, vz) < 0.01 && near(world.moved('spinner'), was, 0.001),
        `${bounce}, ${pull}: ${vx}, ${vy}, ${vz}`,
      )
    }
})

test('a plate that hangs gives no energy to balls that bounce for ever', () => {
  for (let seed = 0; seed < GAMES / 3; seed++) {
    const d = dice(seed)
    const [hang, tipWeight, tipBrake] = [d.pick([0.2, 1]), d.pick([0.02, 0.2, 4]), d.pick([0, 0, 0.1])]
    const gravity = d.pick<XYZ>([[0, 0, -EARTH], SLOPE, [0, -6, -8]]) // prettier-ignore
    const lively = { bounce: 1, grip: d.pick([0, 0.2]) }
    const plate = solid('spinner', wall([[-39, 0], [39, 0]], 1, 5, 85), { bounce: d.pick([0.5, 1]), grip: d.pick([0, 0.2, 1]), motion: { is: 'hinge', at: [0, 0, 45], axis: [1, 0, 0], tipWeight, tipBrake, hang } }) // prettier-ignore
    const room = solid(
      'room',
      wall(
        [
          [-60, -90],
          [60, -90],
          [60, 90],
          [-60, 90],
          [-60, -90],
        ],
        5,
        0,
        400,
      ),
      lively,
    )
    const world = open([{ ...floor(), ...lively }, room, plate], gravity, 3)
    for (const [x, y] of [[-30, 50], [30, 50], [0, -50]] as const) world.add({ ...state([x, y, R + d.between(0, 60)], [d.between(-2, 2), 0, 0]), bounce: 1 }) // prettier-ignore
    const mover = (world as RunningWorld)['solver'].movers[0]!
    const energyNow = (): number => {
      const { speed, inverseInertia, position } = mover
      const height = -(hang * tipWeight * Math.hypot(FAR_END, 1)) / 1000
      const pull = gravity[1] * Math.sin(position) - gravity[2] * Math.cos(position)
      return energyOf(world, gravity) + (speed * speed) / inverseInertia / 2 / BALL_KG + height * pull
    }
    const start = energyNow()
    // Within a swing, the sum goes up and down a little, as gravity pushes once in each step.
    for (let step = 0; step < 960; step++) {
      world.step()
      assert.ok(energyNow() < start + 0.15, `seed ${seed}, step ${step}: ${energyNow()} after ${start} J for each kg`)
    }
    const last = Array.from({ length: 240 }, () => (world.step(), energyNow()))
    const mean = last.reduce((sum, one) => sum + one) / last.length
    assert.ok(mean < start, `seed ${seed}: ${mean} after ${start} J for each kg`)
  }
})

test('each ball turns a spinner in a lane, however it came to rest before', () => {
  const plate = solid('spinner', wall([[-18, 0], [18, 0]], 1, 6, 54), { bounce: 0.3, grip: 0.1, motion: { is: 'hinge', at: [0, 0, 30], axis: [1, 0, 0], tipWeight: 0.1, tipBrake: 0.1, hang: 0.5 } }) // prettier-ignore
  const world = open([floor(-500, -9000, 500, 9000), plate], slope(6.5))
  for (let i = 0; i < 60; i++) {
    const speed = [1, 2, 0.6, 3, 5][i % 5]! * (i % 3 ? 1 : -1)
    const ball = world.add(state([((i * 7) % 21) - 10, -60 * Math.sign(speed), R], [0, speed, 0]))
    const was = world.moved('spinner')
    // The shortest wait brings the next one while it still turns.
    const seen = angles(world, i % 4 ? 5 : 0.5)
    assert.ok(seen.some((angle) => Math.abs(angle - was) > 5), `ball ${i}`) // prettier-ignore
    world.remove(ball)
  }
})

test('a game goes on with the same bits after a save, while it turns and while it rests', () => {
  for (const steps of [20, 400]) {
    const flap = solid('flap', wall([[-20, 90], [20, 90]], 1, 5, 45), { motion: { is: 'hinge', at: [0, 90, 45], axis: [1, 0, 0], hang: 0.6, tipBrake: 0.05 } }) // prettier-ignore
    const make = (): World => open([floor(), spinner({ tipBrake: 0.2 }), flap], SLOPE, 2)
    const world = make()
    world.add(state([25, 60, R], [0, -2, 0]))
    speeds(world, steps)
    const other = make()
    other.load(JSON.parse(JSON.stringify(world.save())))
    for (const one of [world, other]) one.add(state([-20, 200, R], [0, -1, 0]))
    assert.deepEqual(run(world, 480), run(other, 480))
    for (const id of ['spinner', 'flap']) assert.equal(world.moved(id), other.moved(id))
    assert.deepEqual(world.balls, other.balls)
  }
})

test('a coil and a brake or a weight, a coil without stops, or too much of it is an error that says what to do', () => {
  assert.throws(() => open([spinner({ stops: [0, 40], tipSpeed: { up: 5 }, tipBrake: 0.1 })]), /it has a coil and a `tipBrake`[^]*Fix: leave out `tipBrake`/) // prettier-ignore
  assert.throws(() => open([spinner({ tipSpeed: { up: 5 } })]), /its two stops are the same or missing[^]*Fix:/)
  for (const tipBrake of [-0.1, 1.1]) assert.throws(() => open([spinner({ tipBrake })]), /tipBrake is[^]*Fix: use 0 to 1/)
  assert.throws(
    () => hanging(0.5, { stops: [0, 40], tipSpeed: { up: 5 } }),
    /it has a coil and a `hang`[^]*Fix: leave out `hang`/,
  )
  assert.throws(() => hanging(1.1), /hang is[^]*Fix:/)
  const leaning = (degrees: number): XYZ => [Math.sin((degrees * Math.PI) / 180), 0, Math.cos((degrees * Math.PI) / 180)]
  hanging(0.5, { axis: leaning(1) })
  assert.throws(() => hanging(0.5, { axis: leaning(0.5) }), /its axis is straight up/)
  assert.throws(() => open([spinner({ hang: 0.5 })]), /its axis is straight up[^]*Fix: give it a level `axis`/)
  open([spinner({ stops: [0, 40], tipSpeed: { up: 5 }, tipBrake: 0, hang: 0 })])
})
