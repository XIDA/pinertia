// Every method of the interface is called while the game is asked about a hit, in the middle of a step. It must do the same as between two steps, or be a clear error.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { World, PoseNow } from '../src/index.ts'
import {
  callOf,
  cases,
  difference,
  HELD,
  isClear,
  play,
  prepare,
  readyScene,
  RINGER,
  ROUNDING,
  scene,
  strainedInside,
  tried,
  type Case,
  type Played,
} from './calls-in-decide.ts'
import { open, R, solid, state, STEP, STILL, wall } from './support.ts'

const names = Object.keys(cases)
const STEPS = 30
const STEPS_OF_A_PAIR = 10
/** The solver finds a touch to 0.001 mm. At the round end of a wall, this turns the direction of a later hit a little. */
const TOUCH = 2e-3

prepare()

const stepsOf = (calls: readonly Case[]): number => (calls.length > 1 ? STEPS_OF_A_PAIR : STEPS)

function inDecide(calls: readonly Case[]): Played {
  const answers: unknown[] = []
  const { physics, drive } = readyScene((now) => {
    for (const one of calls) answers.push(tried(() => callOf(one)(now)))
  })
  const seen = play(physics, drive, stepsOf(calls))
  assert.equal(answers.length, calls.length, 'the bell did not ring')
  return { answers, seen }
}

/** The same calls before the step of the bell, and those that count from the next step on after it. */
function betweenSteps(calls: readonly Case[], steps = stepsOf(calls), isAfterBounce = false): Played {
  const answers: unknown[] = []
  const { physics, drive } = readyScene()
  // The bell gives back half of 1 m/s.
  if (isAfterBounce) physics.push(RINGER, [1.5, 0, 0])
  const run = (isNext: boolean): void =>
    calls.forEach((one, i) => {
      if ('next' in one === isNext) answers[i] = tried(() => callOf(one)(physics))
    })
  run(false)
  return { answers, seen: play(physics, drive, steps, () => run(true)) }
}

const withoutBell = (seen: unknown[]): unknown[] =>
  (seen as { hits: { solid: string }[] }[]).map((now) => ({ ...now, hits: now.hits.filter((hit) => hit.solid !== 'bell') }))

/** What is wrong with these calls inside of `decide`, or null. */
function faultOf(calls: readonly Case[]): string | null {
  let got: Played
  try {
    got = inDecide(calls)
  } catch (error) {
    return `the step stops with: ${(error as Error).message}`
  }
  // A clear error is right, if nothing happened.
  const changes = calls.some((one) => !('reads' in one))
  if (changes && calls.every((one, i) => 'reads' in one || isClear(got.answers[i]))) {
    const asked = betweenSteps(
      calls.filter((one) => 'reads' in one),
      stepsOf(calls),
    )
    const fault = difference(got.seen, asked.seen, ROUNDING, '.step')
    if (!fault || calls.some((one) => 'refused' in one)) return fault
  }
  if (calls.some((one) => 'refused' in one)) return 'no clear error'
  const want = betweenSteps(calls)
  const fault = difference(got.answers, want.answers, ROUNDING, '.answer') ?? difference(got.seen, want.seen, ROUNDING, '.step')
  if (!fault || !calls.some((one) => one.ofTheHit)) return fault
  const later = betweenSteps(calls, stepsOf(calls), true)
  return difference(withoutBell(got.seen), withoutBell(later.seen), ROUNDING, '.step after the bounce')
}

const alone = new Map<string, string | null>()
function faultAlone(name: string): string | null {
  if (!alone.has(name)) alone.set(name, faultOf([cases[name]!]))
  return alone.get(name)!
}

test('each name in the interface of the physics has a case', () => {
  const text = readFileSync(new URL('../src/base/api.ts', import.meta.url), 'utf8')
  const methods = /^export interface World \{\n([^]*?)^\}/m.exec(text)![1]!
  const members = [...methods.matchAll(/^ {2}(?:readonly )?(\w+)\??[(:]/gm)].map(([, name]) => name!)
  assert.ok(members.length > 30 && members.includes('step'), `found only ${members.join(', ')}`)
  const covered = new Set(names.map((name) => /^\w+/.exec(name)![0]))
  assert.deepEqual(
    members.filter((name) => !covered.has(name)),
    [],
    'Fix: add a case for it in calls-in-decide.ts',
  )
})

for (const name of names)
  test(`${name}: the same at the first moment of a step as before it`, () => assert.equal(faultAlone(name), null))

interface Later {
  readonly time: number
  readonly ball: number
  readonly solid: string
  readonly numbers: readonly number[]
}

/** The first hit of each ball after the call. A later one can differ more, because each round thing makes a small difference larger. `since`: when the call came, counted from the start of the first step. */
function hitsAfter(physics: World, since: number): Later[] {
  const found: Later[] = []
  for (let step = 0; step < 100; step++) {
    physics.step()
    for (const { what, ball, solid: id, speed, after: at, place, away } of physics.hits)
      if (what === 'hit') found.push({ time: step * STEP + at - since, ball, solid: id, numbers: [speed, ...place, ...away] })
  }
  const counted = found.filter(({ time }) => time > 1e-9 && time < 95 * STEP)
  return counted.filter(({ ball }, i) => counted.findIndex((other) => other.ball === ball) === i)
}

/** The same table, put into the state of that moment between two steps, must give the same hits, only at other times in a step. */
function faultInTheMiddle(one: Case, share: number): string | null {
  let balls: World['balls'] = []
  let slider: PoseNow | null = null
  let got: unknown = null
  const { physics } = readyScene((now) => {
    balls = structuredClone(now.balls)
    slider = structuredClone(now.where('slider'))
    got = tried(() => callOf(one)(now))
  }, share)
  let hits: Later[]
  try {
    hits = hitsAfter(physics, share * STEP)
  } catch (error) {
    return `the step stops with: ${(error as Error).message}`
  }
  const other = scene(undefined, share).physics
  const free = balls.filter(({ id }) => id !== HELD)
  // First all out of the way of each other.
  for (const { id } of free) other.place(id, state([1000 + 50 * id, 0, 0]))
  for (const { id, x, y, z, vx, vy, vz, sx, sy, sz } of free) other.place(id, state([x, y, z], [vx, vy, vz], [sx, sy, sz]))
  const { at, velocity } = slider!
  other.switch('slider', false)
  other.jump('slider', { at, angle: 0 })
  assert.ok(other.switch('slider', true))
  other.push('slider', [...velocity, 0])
  const isRefused = !('reads' in one) && isClear(got)
  const want = tried(() => callOf(one)(other))
  if (isRefused && !isClear(want)) return null
  // Two clear errors may have other words: one can say that the call is not allowed here at all.
  const answers = isRefused ? null : difference(got, want, 1e-6, '.answer')
  // The bell gives back half of 1 m/s. Here, it is not asked.
  other.push(RINGER, [1.5, 0, 0])
  return answers ?? difference(hits, hitsAfter(other, 0), TOUCH, '.hit')
}

for (const name of names) {
  const one = cases[name]!
  if (one.onlyFirst || one.ofTheHit || 'next' in one || 'refused' in one) continue
  for (const share of [0.2, 0.6])
    test(`${name}: the same after ${share} of a step as between two steps`, () =>
      assert.equal(faultInTheMiddle(one, share), null))
}

/** What a call that counts from the next step says or changes is not there yet for a question about now. */
const isAboutTime = (first: string, second: string): boolean =>
  'next' in cases[first]! !== 'next' in cases[second]! &&
  (first.startsWith('gravity') || first.startsWith('change') || first.startsWith('force') || second.startsWith('remove'))

for (const first of names.filter((name) => !('reads' in cases[name]!)))
  test(`${first}, and then each other call in the same moment`, (t) => {
    if (faultAlone(first)) return t.skip('it is already wrong alone')
    const faults: string[] = []
    for (const second of names) {
      if ('refused' in cases[second]! || isAboutTime(first, second) || faultAlone(second)) continue
      // Each may count from before or after the bounce, so two of them have no single right order.
      if (cases[first]!.ofTheHit && cases[second]!.ofTheHit) continue
      const fault = faultOf([cases[first]!, cases[second]!])
      if (fault) faults.push(`${second}: ${fault}`)
    }
    assert.deepEqual(faults, [])
  })

test('a game that is saved inside of `decide` goes on like one that is saved before the step', () => {
  let inside = ''
  let answer: unknown
  const { physics } = readyScene((now) => {
    answer = tried(() => void (inside = JSON.stringify(now.save())))
  })
  const before = JSON.stringify(physics.save())
  physics.step()
  if (isClear(answer)) return
  const goesOn = (saved: string): unknown[] => {
    const other = readyScene()
    other.physics.load(JSON.parse(saved))
    return play(other.physics, () => {}, STEPS)
  }
  assert.equal(difference(goesOn(inside), goesOn(before), ROUNDING, '.step'), null)
})

test('no fast ball goes through a wall that is switched on in the same step', () => {
  let through = 0
  for (let i = 0; i < 20; i++) {
    let answer: unknown
    const ring = (): 'bounce' => ((answer ??= tried(() => physics.switch('gate', true))), 'bounce')
    const bell = solid('bell', wall([[-500, 0], [-500, 100]]), { decide: ring }) // prettier-ignore
    const physics: World = open([bell, solid('gate', wall([[0, -60], [0, 60]], 2))], STILL, 2) // prettier-ignore
    physics.switch('gate', false)
    physics.add(state([-495 + R, 50, R], [-1, 0, 0]))
    physics.add(state([-2 - R - 1 - i * 3, 0, R], [16, 0, 0]))
    for (let step = 0; step < 4; step++) physics.step()
    if (!isClear(answer) && physics.balls[1]!.x > 0) through++
  }
  assert.equal(through, 0, `${through} of 20 balls went through`)
})

test('`strained` still tells of the last step', () => {
  for (let seed = 0; seed < 200; seed++) {
    const found = strainedInside('decide', seed)
    if (found) return assert.deepEqual(found.inside, found.last, `seed ${seed}`)
  }
  assert.fail('no step was strained, so this test shows nothing')
})
