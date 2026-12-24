// The game makes an error while it is asked in the middle of a step. Afterwards, either nothing is lost, or the physics says clearly that it cannot go on. A saved game always brings everything back.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, XYZ } from '../src/index.ts'
import { difference, isClear, play, tried } from './calls-in-decide.ts'
import { dice, flipper, happened, open, R, sensor, solid, state, STEP, STILL, wall } from './support.ts'

const OWN = 'the game itself is wrong'
const throws = (): never => {
  throw new Error(OWN)
}
type Where = 'decide' | 'force'
interface Fault {
  readonly where: Where
  readonly answer: () => unknown
  readonly error: RegExp
}
const faults: Record<string, Fault> = {
  'a `decide` that throws': { where: 'decide', answer: throws, error: new RegExp(OWN) },
  'a `decide` that answers nonsense': { where: 'decide', answer: () => NaN, error: /\nFix: / },
  'a `force` that throws': { where: 'force', answer: throws, error: new RegExp(OWN) },
  'a `force` that answers nonsense': { where: 'force', answer: () => [0, NaN, 0], error: /\nFix: / },
}

const WAY = 4000 * STEP
/** In the first step, balls 1 and 2 meet the post and the eye after 0.2 of it, and ball 3 the bell after 0.5. After 0.7, the flipper is let go. Two solids move all the time. */
function table(fault?: Fault): World {
  let isWrong = false
  const ask = (where: Where, right: unknown): unknown => {
    if (!isWrong || fault!.where !== where) return right
    isWrong = false
    return fault!.answer()
  }
  const physics = open(
    [
      solid('bell', wall([[-300, 0], [-300, 100]]), { decide: () => ask('decide', 'bounce') as 'bounce' }), // prettier-ignore
      solid('post', wall([[0, 0], [0, 100]])), // prettier-ignore
      sensor('eye', wall([[200, 0], [200, 100]], 10)), // prettier-ignore
      solid('slide', wall([[0, 300], [50, 300]]), { motion: { is: 'slide', along: [0, 1, 0] } }), // prettier-ignore
      solid('carried', wall([[180, 300], [220, 300]]), { motion: { is: 'carried', at: [200, 300, 0] } }), // prettier-ignore
      flipper('bat', 0, -300, 1),
    ],
    STILL,
    3,
  )
  physics.force = ({ id }) => (id === 2 ? (ask('force', null) as XYZ | null) : null)
  physics.power('bat', true)
  for (let step = 0; step < 12; step++) physics.step()
  physics.add(state([-5 - R - WAY * 0.2, 50, R], [4, 0, 0]))
  physics.add(state([190 - WAY * 0.2, 50, R], [4, 0, 0]))
  physics.add(state([-295 + R + WAY * 0.5, 50, R], [-4, 0, 0]))
  order(physics)
  isWrong = fault !== undefined
  return physics
}
function order(physics: World): void {
  physics.aim('slide', 10)
  physics.carry('carried', { at: [205, 300], angle: 10 })
  physics.power('bat', false, 0.7 * STEP)
}

const nameOf = ({ ball, what, solid: id }: ReturnType<typeof happened>[number]): string => `${ball} ${what} ${id}`
/** All hits, also those of the step with the error, and the place of what moves in the end. */
function goOn(physics: World): { hits: string[]; q: number[] } {
  const hits = happened(physics).map(nameOf)
  for (let step = 0; step < 24; step++) {
    physics.step()
    hits.push(...happened(physics).map(nameOf))
  }
  return { hits: hits.sort(), q: ['slide', 'carried', 'bat'].map((id) => Math.round(physics.moved(id))) }
}

for (const [name, fault] of Object.entries(faults)) {
  test(`${name}: the error comes out of the step`, () => {
    const physics = table(fault)
    assert.throws(() => physics.step(), fault.error)
  })

  test(`${name}: then nothing is lost, or the next step is a clear error`, () => {
    const [physics, right] = [table(fault), table()]
    tried(() => physics.step())
    right.step()
    const next = tried(() => goOn(physics))
    if (!isClear(next)) assert.deepEqual(next, { gives: goOn(right) })
  })

  test(`${name}: then a save holds everything, or is a clear error`, () => {
    const [physics, right, other] = [table(fault), table(), table()]
    tried(() => physics.step())
    right.step()
    const saved = tried(() => JSON.stringify(physics.save()))
    if (isClear(saved)) return
    other.load(JSON.parse((saved as { gives: string }).gives))
    // The hits of a step are not in a save.
    assert.deepEqual(goOn(other).q, goOn(right).q)
  })

  test(`${name}: then a load of an old save brings everything back, and each call works again`, () => {
    const [physics, right] = [table(fault), table()]
    const saved = JSON.stringify(physics.save())
    tried(() => physics.step())
    physics.load(JSON.parse(saved))
    assert.equal(
      difference(
        play(physics, () => {}, 24),
        play(right, () => {}, 24),
        0,
      ),
      null,
    )
    physics.place(1, state([-100, 50, R]))
    physics.push(1, [1, 0, 0])
    physics.switch('post', false)
    physics.put(solid('new', wall([[400, 0], [400, 100]]))) // prettier-ignore
    order(physics)
    physics.step()
    assert.equal(physics.balls.length, 3)
  })

  test(`${name}, again and again: no ball gets out of the room`, () => {
    const d = dice(7)
    let isAsked = false
    const ask = (where: Where, right: unknown): unknown =>
      isAsked && fault.where === where && d.next() < 0.1 ? fault.answer() : right
    const room = solid('room', wall([[-150, -150], [150, -150], [150, 150], [-150, 150], [-150, -150]], 2, 0, 300), { bounce: 0.9, decide: () => ask('decide', 'bounce') as 'bounce' }) // prettier-ignore
    const bat = solid('bat', wall([[-60, 0], [60, 0]]), { motion: { is: 'turn', at: [0, 0, 0] } }) // prettier-ignore
    const physics = open([room, bat], STILL, 6)
    for (const [x, y] of [
      [-100, -100],
      [0, -100],
      [100, -100],
      [-100, 100],
      [0, 100],
      [100, 100],
    ] as const)
      // prettier-ignore
      physics.add(state([x, y, R], [d.between(-15, 15), d.between(-15, 15), 0]))
    physics.force = () => ask('force', [0, -5, 0]) as XYZ
    isAsked = true
    let errors = 0
    let saved = physics.save()
    for (let step = 0; step < 3000; step++) {
      const answer = tried(() => (physics.aim('bat', physics.moved('bat') + 1), physics.step())) as { error?: string }
      if (answer.error) {
        errors++
        // If it cannot go on, a saved game must help.
        if (isClear(tried(() => physics.save()))) physics.load(saved)
      } else saved = physics.save()
      for (const { id, x, y } of physics.balls)
        assert.ok(Math.max(Math.abs(x), Math.abs(y)) < 150 - 2 - R + 0.01, `step ${step}: ball ${id} is at ${x}, ${y}`)
    }
    assert.ok(errors > 100, `only ${errors} errors`)
  })
}
