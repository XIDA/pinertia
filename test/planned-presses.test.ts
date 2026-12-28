// A press that a game plans ahead comes at its moment, and two for one moment come in the order in which the game gave them, also if it gave them in different steps.
import assert from 'node:assert/strict'
import test from 'node:test'
import { STEPS_PER_SECOND } from '../src/index.ts'
import { dice, flipper, open, R, run, solid, state, wall, STEP } from './support.ts'

const GAMES = process.env['LONG'] ? 20_000 : 1000

test('a release that is given at the moment of a planned press comes after it', () => {
  const world = open([flipper('bat', 0, 0, 1)])
  world.power('bat', true, 0.5)
  run(world, STEPS_PER_SECOND / 2)
  world.power('bat', false)
  world.step()
  assert.equal(world.isPowered('bat'), false)
})

test('of several calls for one moment, the last one counts, and calls for two moments keep the order of their times', () => {
  // In microseconds, in the order in which the game gives them, and which of them turn it on. The one that comes last does.
  const plans: [times: number[], on: number[]][] = [
    [[0, 0, 0], [2]],
    [[1.1, 0, 0], [0]],
    [[0, 1.1, 0], [1]],
    [[3, 0], [0]],
    [[0, 3, 1.5], [1]],
    [[0, 0.5, 0], [2]],
    [[0, 1.4, 2.8, 0], [2]],
    [[1.8, 0.9, 0], [2]],
    [[0.8, 2.4, 0], [1]],
  ]
  for (const [times, on] of plans)
    for (const at of [0.0005, 0.002, 1 / STEPS_PER_SECOND, 0.1250017, 0.3, 4.312514])
      for (const gone of [0, Math.floor(at * STEPS_PER_SECOND)])
        for (const isLoaded of [false, true]) {
          const world = open([flipper('bat', 0, 0, 1)])
          const press = (i: number, now: number): void =>
            world.power('bat', on.includes(i), Math.max(0, at + times[i]! * 1e-6 - now / STEPS_PER_SECOND))
          for (let i = 0; i < times.length - 1; i++) press(i, 0)
          // The last call comes so many steps later, and still means the same moment.
          run(world, gone)
          if (isLoaded) world.load(JSON.parse(JSON.stringify(world.save())))
          press(times.length - 1, gone)
          run(world, 3 + Math.ceil(at * STEPS_PER_SECOND) - gone)
          assert.ok(world.isPowered('bat'), `${times.join(', ')} us after ${at} s, the last call ${gone} steps later`)
        }
})

test('a release for the moment of a press finds it whatever clock the game has', () => {
  const S = 1 / STEPS_PER_SECOND
  // When the game begins and when the press comes, in s on the clock of the game, and how many steps later it gives the release.
  const games: [start: number, at: number, steps: number][] = [
    [0, 0.5, 120],
    [600, 1145, 800],
    [262144 + S, 262689 + S, 811],
    [72000.05, 72000.31, 60],
    [86400 * 30, 86400 * 30 + 1.7, 407],
  ]
  // Near the edge of two steps, a tiny error decides to which one a moment belongs.
  for (const edge of [0, 1e-6, 0.99e-6, 1.01e-6]) for (let i = 0; i < 40; i++) games.push([i * 7.3, i * 7.3 + (3 + i) * S - edge + i * 1e-13, 2])
  for (const [start, at, steps] of games)
    for (const isAdded of [true, false]) {
      const world = open([flipper('bat', 0, 0, 1)])
      let now = start
      world.power('bat', true, at - now)
      for (let step = 1; step <= steps; step++) {
        world.step()
        now = isAdded ? now + S : start + step * S
      }
      world.power('bat', false, at - now)
      while (now < at + 3 * S) {
        assert.equal(world.isPowered('bat'), false, `begins at ${start}, press at ${at}, release given ${steps} steps later`)
        world.step()
        now += S
      }
    }
})

test('a press that comes some microseconds after a release stays, also at the edge of two steps, and other flippers change nothing', () => {
  for (const at of [1 / STEPS_PER_SECOND, 0.0021, 0.5])
    for (const apart of [1.1e-6, 1.5e-6, 2e-6, 5e-6])
      for (const pressFirst of [true, false]) {
        const world = open([flipper('bat', 0, 0, 1), flipper('other', 300, 0, 1)])
        if (pressFirst) world.power('bat', true, at)
        world.power('other', true, at)
        world.power('bat', false, at - apart)
        if (!pressFirst) world.power('bat', true, at)
        run(world, 2 + Math.ceil(at * STEPS_PER_SECOND))
        assert.ok(world.isPowered('bat'), `${apart} s before ${at} s, the press is given ${pressFirst ? 'first' : 'last'}`)
      }
})

test('a release for the moment of a press finds it also if another release came a microsecond before the two', () => {
  const at = 0.2708333313333333
  const world = open([flipper('bat', 0, 0, 1)])
  world.power('bat', false, 0.27083233133333334)
  world.power('bat', true, at)
  run(world, 15)
  world.power('bat', false, at - 1 / 16)
  for (let step = 15; step < 70; step++) {
    world.step()
    assert.equal(world.isPowered('bat'), false, `after step ${step}`)
  }
})

test('each step sees the right one of many calls that crowd in some microseconds, whatever other flippers do', () => {
  for (let seed = 0; seed < 5 * GAMES; seed++) {
    const d = dice(seed)
    const ids = ['a', 'b', 'c']
    const world = open(ids.map((id, i) => flipper(id, 300 * i, 0, 1)))
    // In microseconds after a place in a step, and near the edge of two steps, too.
    const middle = d.pick([0, 0.5, 0.9997, 1, 1.0002]) + d.pick([1, 7, 40])
    const places = [0, 1, 2, 3, 4].map(() => d.between(-3, 3))
    const calls: { id: string; on: boolean; us: number }[] = []
    let now = 0
    for (let count = 3 + Math.floor(d.next() * 12); count > 0; count--) {
      if (now < Math.floor(middle) - 1 && d.next() < 0.3) {
        world.step()
        now++
        if (d.next() < 0.3) world.load(JSON.parse(JSON.stringify(world.save())))
      }
      const call = { id: d.pick(ids), on: d.next() < 0.5, us: d.next() < 0.7 ? d.pick(places) : d.between(-3, 3) }
      calls.push(call)
      world.power(call.id, call.on, middle / STEPS_PER_SECOND + call.us * 1e-6 - now / STEPS_PER_SECOND)
    }
    // One that is not for the moment of a later call for its flipper counts, and then the times say the order.
    const counts = calls.filter((call, i) => !calls.slice(i + 1).some(({ id, us }) => id === call.id && Math.abs(us - call.us) <= 1))
    counts.sort((a, b) => a.us - b.us)
    for (; now < middle + 2; now++) {
      world.step()
      for (const id of ids) {
        const last = counts.filter((call) => call.id === id && middle + (call.us + 1) * 1e-6 * STEPS_PER_SECOND < now + 1).at(-1)
        assert.equal(world.isPowered(id), last?.on ?? false, `game ${seed}, step ${now}: ${JSON.stringify(calls)}`)
      }
    }
  }
})

test('a press and a release for the same whole step never show the game a flipper that is on, and give no other one its time', () => {
  for (let at = 1; at < 300; at++) {
    const world = open([flipper('bat', 0, 0, 1), flipper('other', 300, 0, 1)])
    const given = Math.floor(at / 3)
    world.power('bat', true, at / STEPS_PER_SECOND)
    world.power('other', true, at / STEPS_PER_SECOND)
    run(world, given)
    world.power('bat', false, at / STEPS_PER_SECOND - given / STEPS_PER_SECOND)
    for (let step = given; step < at + 2; step++) {
      assert.equal(world.isPowered('bat'), false, `both in step ${at}, seen before step ${step}`)
      assert.equal(world.isPowered('other'), step > at, `on in step ${at}, seen before step ${step}`)
      world.step()
    }
    assert.equal(world.moved('bat'), -25)
  }
})

/** Time in steps. */
interface Plan {
  readonly at: number
  /** The step in which the game gives it. */
  readonly given: number
  readonly on: boolean
}

/** Two to six presses for one flipper, half of them for a moment that already has one. In the order in which the game gives them. */
function plansOf(d: ReturnType<typeof dice>, long: number): Plan[] {
  // On whole steps, as a robot or a recording has them, on tenths of a step, or anywhere.
  const grain = d.pick([1, 10, 0])
  const plans: Plan[] = []
  for (let count = d.pick([2, 2, 3, 6]); count > 0; count--) {
    const any = d.between(0, long)
    const at = plans.length > 0 && d.next() < 0.5 ? d.pick(plans).at : grain ? Math.round(any * grain) / grain : any
    plans.push({ at, given: Math.floor(d.between(0, Math.floor(at) + 0.999)), on: d.next() < 0.5 })
  }
  return plans.sort((a, b) => a.given - b.given)
}

test('each step sees the press that is right there, whenever the game gave it, and also after a load', () => {
  let same = 0
  for (let seed = 0; seed < GAMES; seed++) {
    const d = dice(seed)
    const long = d.pick([3, 20, 130])
    const plans = plansOf(d, long)
    const inOrder = [...plans].sort((a, b) => a.at - b.at)
    if (new Set(plans.map(({ at }) => at)).size < plans.length) same++
    const world = open([flipper('bat', 0, 0, 1)])
    for (let step = 0; step < long + 2; step++) {
      for (const { at, given, on } of plans)
        if (given === step) world.power('bat', on, Math.max(0, at / STEPS_PER_SECOND - step / STEPS_PER_SECOND))
      if (d.next() < 0.1) world.load(JSON.parse(JSON.stringify(world.save())))
      world.step()
      // One at the edge of two steps counts to the second one.
      const last = inOrder.filter(({ at }) => at < step + 1 - 1e-6 * STEPS_PER_SECOND).at(-1)
      assert.equal(world.isPowered('bat'), last?.on ?? false, `game ${seed}, step ${step}: ${JSON.stringify(inOrder)}`)
    }
  }
  assert.ok(same > GAMES / 3, `only ${same} games with two presses for one moment`)
})

test('a call takes the place of a press also right before and after the edge of two steps, and a row of them leaves the last one', () => {
  const S = 1 / STEPS_PER_SECOND
  for (const steps of [0, 1]) {
    const world = open([flipper('bat', 0, 0, 1)])
    world.power('bat', true, S - 1.5e-6)
    world.power('bat', true, S - 0.75e-6)
    run(world, steps)
    world.power('bat', false, steps ? 0 : S)
    run(world, 3)
    assert.equal(world.isPowered('bat'), false, `the release is given after ${steps} steps`)
  }
  const world = open([flipper('bat', 0, 0, 1)])
  for (let i = 0; i < 5212; i++) world.power('bat', i === 0, S + (i * 0.8 - 1.5) * 1e-6)
  for (let step = 0; step < 4; step++) {
    world.step()
    assert.equal(world.isPowered('bat'), false)
  }
})

test('a save with a press that waits too long after its moment is refused', () => {
  const world = open([flipper('bat', 0, 0, 1)])
  world.power('bat', true, 1 / STEPS_PER_SECOND - 0.5e-6)
  world.step()
  const save = JSON.stringify(world.save())
  world.load(JSON.parse(save))
  world.step()
  assert.ok(world.isPowered('bat'))
  const broken = JSON.parse(save)
  broken.data.presses[0].after = -0.5
  assert.throws(() => world.load(broken), { code: 'wrong-save' })
})

test('each world loads its own save, also with a press at the very edge of what waits for the next step', () => {
  for (const early of [0.5e-6, 1e-6, 1.5e-6, 2e-6, 3e-6])
    for (const hair of [0, 1e-19, -1e-19, 1e-18, -1e-18]) {
      const world = open([flipper('bat', 0, 0, 1)])
      world.power('bat', true, 1 / STEPS_PER_SECOND - early + hair)
      for (let step = 0; step < 3; step++) {
        world.load(JSON.parse(JSON.stringify(world.save())))
        world.step()
      }
      assert.ok(world.isPowered('bat'), `${early} s before the edge`)
    }
})

test('a press of one flipper leaves the press of another one a nanosecond later at its own time', () => {
  for (let i = 0; i < 100; i++) {
    const at = i * 3.7e-5 + 1.74e-9
    const seen: boolean[] = []
    const isOn = (): boolean => {
      seen.push(world.isPowered('bat'))
      return true
    }
    const gate = { ...solid('gate', wall([[-50, 300], [50, 300]], 5)), decide: (): 'pass' | 'bounce' => (isOn() ? 'bounce' : 'pass') } // prettier-ignore
    const world = open([flipper('bat', 0, 0, 1), flipper('other', 400, 0, 1), gate])
    // It comes to the gate 0.4 ns after the first press.
    world.add(state([0, 295 - R - 50_000 * (at + 0.4e-9), R], [0, 50, 0]))
    world.power('other', true, at)
    world.power('bat', true, at + 1e-9)
    world.step()
    assert.deepEqual(seen, [false], `at ${at}`)
  }
})

test('a flipper that is not in the save of another table keeps the presses that wait for it', () => {
  // Just before the end of the step, at it, and some steps later.
  for (const after of [STEP - 0.5e-6, STEP, 5.5 * STEP]) {
    const table = open([flipper('old', 0, 0, 1)])
    const world = open([flipper('old', 0, 0, 1), flipper('new', 400, 0, 1)])
    world.power('new', true)
    for (let i = 0; i < 15; i++) world.step()
    world.power('new', false, after)
    // The one that is in both comes with its own presses from the save.
    world.power('old', true, 2 * STEP)
    table.power('old', true, 9 * STEP)
    world.step()
    world.load(table.save(), { solidsMayDiffer: true })
    assert.equal(world.isPowered('new'), true)
    for (let i = 0; i < 8; i++) world.step()
    assert.deepEqual([world.isPowered('new'), world.isPowered('old')], [false, false], `after ${after} s`)
    world.step()
    world.step()
    assert.equal(world.isPowered('old'), true)
  }
})

test('presses for one moment do not look at each other: of 4,000 flippers, or 16,000 of one', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => `bat${i}`)
  const world = open(ids.map((id, i) => flipper(id, 400 * i, 0, 1)))
  const times: number[] = []
  for (let step = 0; step < 5; step++) {
    for (const id of ids) world.power(id, step % 2 === 0, 0.001)
    const start = performance.now()
    world.step()
    times.push(performance.now() - start)
  }
  // It took 8 ms on the computer of the author, and 750 ms when each press looked at all others.
  const time = times.sort((x, y) => x - y)[2]!
  assert.ok(time < 200, `${time} ms`)
  // From the last one to the first one. It took 3 ms, and 1,300 ms when each press looked at all others.
  for (let i = 16_000; i > 0; i--) world.power('bat0', true, 0.002 + (i * 0.9e-6) / 16_000)
  const start = performance.now()
  world.step()
  assert.ok(performance.now() - start < 400)
})
