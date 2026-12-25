// Balls that a flipper presses against something: against the other flipper, another ball, or a wall. The motor pushes many times in
// each step, and every push must go through all balls. The solver must need few contacts for that. LONG=1 plays 1,500 of each kind.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Solid, XYZ } from '../src/index.ts'
import { dice, flipper, floor, open, R, run, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const TRIES = process.env['LONG'] ? 1500 : 60
type Dice = ReturnType<typeof dice>

interface Crowd {
  readonly solids: readonly Solid[]
  readonly at: readonly XYZ[]
  /** When both buttons go down and up, in steps. */ readonly press: readonly [number, number][]
}

const LENGTH = 76
/** Like the part `flipper`: strong and light. */
function bat(id: string, x: number, side: 1 | -1, speed: number, raise = 25): Solid {
  const motion = { is: 'hinge', at: [x, 0, 0], axis: [0, 0, side], stops: [-25, raise], tipSpeed: { up: speed, down: speed / 2 }, tipWeight: 0.2 } as const // prettier-ignore
  const shape = { ...wall([[x, 0], [x + side * LENGTH, 0]], 10, 3, 30), thickEnd: 14 } // prettier-ignore
  return solid(id, shape, { bounce: 0.35, grip: 0.3, motion })
}
const table = (d: Dice, solids: readonly Solid[]): Solid[] => [solid('floor', floor().shapes, { bounce: 0.2, grip: d.pick([0.05, 0.2]) }), ...solids] // prettier-ignore

/** A place on the resting bat of a flipper at x: `along` from the axle, `above` the rubber. */
function onBat(x: number, side: 1 | -1, along: number, above: number): XYZ {
  const [sin, cos] = [-Math.sin((25 * Math.PI) / 180), Math.cos((25 * Math.PI) / 180)]
  const out = 10 - (3 * along) / LENGTH + R + above
  return [x + side * (along * cos - out * sin), along * sin + out * cos, R + 0.01]
}

/** Two flippers whose raised tips leave a gap for a ball, and a little more or less. */
function closeTips(speed: number, left: number, right: number, more = 0): Solid[] {
  const [a, b] = [(left * Math.PI) / 180, (right * Math.PI) / 180]
  const height = LENGTH * (Math.sin(b) - Math.sin(a))
  const across = Math.sqrt((2 * R + 14 + more) ** 2 - height ** 2)
  return [
    bat('left', -across / 2 - LENGTH * Math.cos(a), 1, speed, left),
    bat('right', across / 2 + LENGTH * Math.cos(b), -1, speed, right),
  ]
}

const KINDS: Record<string, (d: Dice) => Crowd> = {
  'between the tips of two raised flippers': (d) => {
    // Half of the room between the raised tips: the ball does not fit through.
    const middle = LENGTH * Math.cos((25 * Math.PI) / 180) + 7 + d.between(3, 13)
    const speed = d.between(7, 11)
    const at: XYZ[] = [[d.between(-8, 8), 32 + d.between(12, 40), R + 0.01]]
    const start = d.between(0, 30)
    const solids = table(d, [bat('left', -middle, 1, speed), bat('right', middle, -1, speed)])
    return { solids, at, press: [[start, start + 200], [start + 230, start + 300]] } // prettier-ignore
  },
  'in a gap of one ball between raised tips': (d) => {
    const raise = d.between(8, 25)
    const solids = closeTips(d.between(7, 12), raise, raise + d.between(-3, 3), d.between(-0.25, 0.25))
    const start = d.between(0, 40)
    return { solids: table(d, solids), at: [[d.between(-8, 8), d.between(45, 90), R + 0.01]], press: [[start, 400]] }
  },
  'as two on a firing flipper': (d) => {
    const along = d.between(15, 72)
    const first = onBat(0, 1, along, d.between(0.01, 0.1))
    const way = d.between(0.9, 2.2)
    const far = 2 * R + d.between(0.01, 0.1)
    const second: XYZ = [first[0] + far * Math.cos(way), first[1] + far * Math.sin(way), R + d.between(0.01, 0.5)]
    const start = d.between(0, 6)
    return { solids: table(d, [bat('left', 0, 1, d.between(7, 11))]), at: [first, second], press: [[start, start + 60]] }
  },
  'as three in the corner of a flipper and a wall': (d) => {
    const lane = solid('lane', wall([[-160, 90], [-2, 7]], 4), { bounce: 0.3, grip: 0.2 }) // prettier-ignore
    const first = onBat(0, 1, d.between(16, 22), 0.05)
    const at: XYZ[] = [first, [first[0] + 2 * R + 1, first[1] + 4, R + 0.01], [first[0] + R, first[1] + 2 * R, R + 0.01]]
    const start = d.between(0, 60)
    return { solids: table(d, [lane, bat('left', 0, 1, d.between(7, 11))]), at, press: [[start, start + 90], [start + 120, start + 200]] } // prettier-ignore
  },
}

function press(physics: World, solids: readonly Solid[], times: Crowd['press'], step: number): void {
  for (const [down, up] of times) {
    for (const [time, on] of [[down, true], [up, false]] as const) {
      if (Math.floor(time) !== step) continue
      for (const { id, motion } of solids) if (motion?.is === 'hinge') physics.power(id, on, (time - step) * STEP)
    }
  } // prettier-ignore
}

for (const [kind, make] of Object.entries(KINDS)) {
  test(`balls ${kind} never need too many contacts`, () => {
    const faults: string[] = []
    let played = 0
    for (let i = 0; i < TRIES; i++) {
      const crowd = make(dice(900 + i))
      const physics = open(crowd.solids, SLOPE, 3)
      if (crowd.at.every((at) => physics.room(at, R) >= 0)) {
        played++
        for (const at of crowd.at) physics.add(state(at))
        for (let step = 0; step < 340; step++) {
          press(physics, crowd.solids, crowd.press, step)
          physics.step()
          if (!physics.strained) continue
          faults.push(`try ${i}, step ${step}`)
          break
        }
      }
    }
    assert.ok(played > TRIES * 0.7, `only ${played} of ${TRIES} starts have room for the balls`)
    assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${played} tries`)
  })
}

test('a ball in a gap of exactly one ball between raised tips never needs too many contacts', () => {
  // The two sides are nearly opposite, so the rounds of the joint solve alone come closer by less than 1% each, and do not end in time.
  const cases = [
    { speed: 8.037487450055778, raise: [13.953379116719589, 13.953379116719589], side: -0.27919540274888277, at: [-5.449663566425443, 46.45465757542658], velocity: [-0.1366827385034412, -2.4103520861826837], press: 28.51 }, // prettier-ignore
    { speed: 11.80381272546947, raise: [15.121171157807112, 15.121171157807112], side: 0, at: [0.1940472386777401, 55.69128727664826], velocity: [-0.2563143444713205, -2.2330989082111046], press: 28.03 }, // prettier-ignore
    { speed: 10.05528123024851, raise: [8.994116481626406, 11.524607472820207], side: -0.23081847513094544, at: [0, 30.24873603689072], velocity: [0.07317465925589206, -2.914711603196338], press: null }, // prettier-ignore
  ] as const
  for (const [i, { speed, raise, side, at, velocity, press }] of cases.entries()) {
    const bats = closeTips(speed, raise[0], raise[1])
    const slope = (6.5 * Math.PI) / 180
    const smooth = solid('floor', floor().shapes, { bounce: 0.2, grip: 0 })
    const physics = open([smooth, ...bats], [side, -9.8 * Math.sin(slope), -9.8 * Math.cos(slope)])
    const raiseBoth = (after?: number): void => bats.forEach(({ id }) => physics.power(id, true, after))
    if (press === null) {
      raiseBoth()
      for (let step = 0; step < 60; step++) physics.step()
    }
    physics.add(state([...at, R + 0.01], [...velocity, 0]))
    for (let step = 0; step < 800; step++) {
      if (press !== null && Math.floor(press) === step) raiseBoth((press - step) * STEP)
      physics.step()
      assert.equal(physics.strained, null, `case ${i}, step ${step}`)
      const { x, y, z } = physics.balls[0]!
      if (y > -400) assert.ok(physics.room([x, y, z], R) > -0.0101, `case ${i}, step ${step}: the ball is in a flipper`)
    }
  }
})

test('a flipper shoots three balls that lie on it in the same way, whenever in a step the button is pressed', () => {
  const [cos, sin] = [Math.cos((-25 * Math.PI) / 180), Math.sin((-25 * Math.PI) / 180)]
  /** Without gravity, nothing else depends on the time. */
  const shoot = (press: number): number[] => {
    const world = open([flipper('bat', 0, 0, 1, { tipSpeed: { up: 9 }, tipWeight: 0.2 })], STILL, 3)
    const balls = [15, 44, 73].map((along) => {
      const across = 9 + R + 0.001
      return world.add(state([along * cos - across * sin, along * sin + across * cos, R]))
    })
    world.power('bat', true, press)
    run(world, 24)
    return balls.flatMap((id) => world.balls.filter((ball) => ball.id === id).flatMap(({ vx, vy }) => [vx, vy]))
  }
  const shots = Array.from({ length: 24 }, (_, i) => shoot((i / 24) * STEP))
  const middle = shots[0]!.map((_, k) => shots.reduce((sum, shot) => sum + shot[k]!, 0) / shots.length)
  const off = shots.map((shot) => Math.hypot(...shot.map((x, k) => x - middle[k]!)) / Math.hypot(...middle))
  assert.ok(Math.max(...off) < 0.01, `a shot is ${(Math.max(...off) * 100).toFixed(2)}% off`)
})
