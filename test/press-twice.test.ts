// A press that asks for what the coil does already changes nothing, not even the last digit of a ball: a keyboard repeats its keys, and a game may pass that on.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Solid, type World, type World2D } from '../src/index.ts'
import { dice, floor, R, solid, SLOPE, state, wall } from './support.ts'

const [STEP, STEPS] = [1 / 240, 360]

/** All kinds of motors that `power` knows: strong and weak, with a slower way back, the other way around, on a leaning axis, and a ramp that lifts. */
const MOTORS: Record<string, Solid['motion']> = {
  flipper: { is: 'hinge', at: [-80, -60, 0], stops: [-25, 25], tipSpeed: { up: 8 } },
  heavy: { is: 'hinge', at: [80, -60, 0], stops: [205, 155], tipSpeed: { up: 12, down: 3 }, tipMass: 3 },
  leans: { is: 'hinge', at: [-80, 90, 0], axis: [0.28, 0, 0.96], stops: [-20, 30], tipSpeed: { up: 4 } },
  ramp: { is: 'hinge', at: [0, 60, 0], axis: [1, 0, 0], stops: [0, 20], tipSpeed: { up: 1, down: 0.5 } },
}
const NAMES = Object.keys(MOTORS)

function table(): World {
  const world = createWorld()
  world.gravity = SLOPE
  world.put(floor())
  world.put(solid('room', wall([[-120, -140], [120, -140], [120, 160], [-120, 160], [-120, -140]], 5, 0, 200))) // prettier-ignore
  const shapes: Record<string, Solid['shapes']> = {
    flipper: [
      wall(
        [
          [-80, -60],
          [-20, -60],
        ],
        8,
      ),
    ],
    heavy: [
      wall(
        [
          [80, -60],
          [140, -60],
        ],
        8,
      ),
    ],
    leans: [
      wall(
        [
          [-80, 90],
          [-30, 90],
        ],
        6,
        2,
        40,
      ),
    ],
    ramp: [
      {
        is: 'floor',
        outline: [
          [-20, 60],
          [20, 60],
          [20, 100],
          [-20, 100],
        ],
        z: 0.5,
      },
    ],
  }
  for (const name of NAMES) world.put({ id: name, bounce: 0.5, grip: 0.3, motion: MOTORS[name]!, shapes: shapes[name]! })
  for (const [x, y] of [[-50, -30], [50, -30], [0, 20], [-50, 125], [90, 60]] as const) world.add(state([x, y, R], [0.3, 0.1, 0])) // prettier-ignore
  return world
}

interface Press {
  readonly id: string
  readonly on: boolean
  readonly after: number
}
/** Every number of the game after each step. */
function play<W extends World | World2D>(world: W, press: (step: number) => readonly Press[]): string[] {
  return Array.from({ length: STEPS }, (_, step) => {
    for (const { id, on, after } of press(step)) world.power(id, on, after)
    world.step()
    return JSON.stringify([world.save().data, world.hits, world.ballHits])
  })
}

/** Some presses for a step, all within it, and the same without those that ask for what is already so. */
function presses(
  d: ReturnType<typeof dice>,
  isOn: Map<string, boolean>,
  names: readonly string[],
): { all: Press[]; needed: Press[] } {
  const all = Array.from({ length: d.pick([0, 0, 1, 2, 5]) }, () => ({
    id: d.pick([...names]),
    on: d.next() < 0.5,
    after: d.pick([0, d.between(0, STEP * 0.999), STEP / 2]),
  }))
  const needed = all
    .map((press, i) => ({ press, i }))
    .sort((a, b) => a.press.after - b.press.after || a.i - b.i)
    .filter(({ press: { id, on } }) => {
      const changes = (isOn.get(id) ?? false) !== on
      isOn.set(id, on)
      return changes
    })
  return { all, needed: needed.map(({ press }) => press) }
}

for (const name of NAMES)
  test(`the coil of ${name} may hear the same press many times`, () => {
    const order = (step: number): Press[] => (step % 60 === 10 ? [{ id: name, on: step % 120 === 10, after: 0 }] : [])
    const again = (step: number): Press[] => [
      ...order(step),
      // In all others, a repeat of what it does now.
      ...(step % 60 === 10
        ? []
        : [0, 0.0011, 0.0031].map((after) => ({ id: name, on: step % 120 >= 10 && step % 120 < 70, after }))),
    ]
    const [once, often] = [play(table(), order), play(table(), again)]
    assert.equal(
      often.findIndex((now, i) => now !== once[i]),
      -1,
    )
  })

test('of any presses in a step, only those count that change a coil, in the order of their times', () => {
  let left = 0
  for (let seed = 1; seed <= 12; seed++) {
    const [one, two] = [new Map<string, boolean>(), new Map<string, boolean>()]
    const [d, same] = [dice(seed), dice(seed)]
    const all = play(table(), () => presses(d, one, NAMES).all)
    const needed = play(table(), () => {
      const now = presses(same, two, NAMES)
      left += now.all.length - now.needed.length
      return now.needed
    })
    assert.equal(
      all.findIndex((now, i) => now !== needed[i]),
      -1,
      `seed ${seed}`,
    )
  }
  assert.ok(left > 1000, `${left} presses changed nothing`)
})

test('off and on again within one step stays: the flipper falls for that time', () => {
  const start = (step: number): Press[] => (step === 0 ? [{ id: 'flipper', on: true, after: 0 }] : [])
  const [held, let_] = [table(), table()]
  play(held, start)
  play(let_, start)
  for (const [on, after] of [[true, 0.0005], [false, 0.001], [false, 0.002], [true, 0.004], [true, 0.0041]] as const) let_.power('flipper', on, after) // prettier-ignore
  let_.step()
  held.step()
  assert.ok(let_.isPowered('flipper'))
  const fell = held.moved('flipper') - let_.moved('flipper')
  assert.ok(fell > 0.01, `it fell by ${fell} degrees`)
})

test('a rule of the game that changes the coil after a hit counts, also with a press in the same step', () => {
  const game = (repeats: boolean): string[] => {
    const world = table()
    const d = dice(3)
    let isOn = false
    let changes = 0
    const states = Array.from({ length: STEPS }, () => {
      const after = d.between(0, STEP * 0.99)
      // The rule: after each hit, the coil goes the other way, at once. Then the key of the player asks for the same, or not at all.
      if (world.hits.length + world.ballHits.length > 0) {
        isOn = !isOn
        changes++
        world.power('flipper', isOn)
      }
      if (repeats) world.power('flipper', isOn, after)
      world.step()
      assert.equal(world.isPowered('flipper'), isOn)
      return JSON.stringify([world.save().data, world.hits])
    })
    assert.ok(changes > 10, `${changes} changes`)
    return states
  }
  const [once, often] = [game(false), game(true)]
  assert.equal(
    often.findIndex((now, i) => now !== once[i]),
    -1,
  )
})

test('it is the same in a 2D world', () => {
  const build = (): World2D => {
    const world = createWorld({ gravity: [0, -9.81] })
    world.put({ id: 'box', bounce: 0.5, grip: 0.2, shapes: [{ is: 'wall', path: [[-150, 300], [-150, 0], [150, 0], [150, 300]], thick: 10 }] }) // prettier-ignore
    world.put({ id: 'bat', bounce: 0.5, grip: 0.2, shapes: [{ is: 'wall', path: [[-100, 40], [0, 40]], thick: 16 }], motion: { is: 'hinge', at: [-100, 40], stops: [-20, 30], tipSpeed: { up: 5 } } }) // prettier-ignore
    for (const x of [-60, -20, 60]) world.add({ at: [x, 120], radius: R })
    return world
  }
  const order = (step: number): Press[] => (step % 40 === 0 ? [{ id: 'bat', on: step % 80 === 0, after: 0.001 }] : [])
  const again = (step: number): Press[] => [...order(step), { id: 'bat', on: step % 80 < 40, after: 0.0023 }]
  const [once, often] = [play(build(), order), play(build(), again)]
  assert.equal(
    often.findIndex((now, i) => now !== once[i]),
    -1,
  )
})
