// Every method of the interface is called while the game is asked for the force on a ball, at the start of a step. It must do the same as right before the step, or be a clear error.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import {
  callOf,
  cases,
  difference,
  isClear,
  play,
  prepare,
  readyScene,
  ROUNDING,
  strainedInside,
  tried,
  type Case,
  type Played,
} from './calls-in-decide.ts'

const names = Object.keys(cases)
const STEPS = 30
const STEPS_OF_A_PAIR = 10
/** The game calls while it is asked for this ball: the first one, the one that most calls are about, and the last one. */
const ASKED_FOR = [1, 2, 7]

prepare()

const stepsOf = (calls: readonly Case[]): number => (calls.length > 1 ? STEPS_OF_A_PAIR : STEPS)

/** Another one for each ball, so that a ball that gets none, or that of another one, is found. */
const pull = (id: number): readonly [number, number, number] => [0, id, 0]

function inForce(calls: readonly Case[], who: number): Played {
  const answers: unknown[] = []
  let asked = false
  const { physics, drive } = readyScene()
  physics.force = ({ id }) => {
    const isFirst = id === who && !asked
    asked ||= isFirst
    if (isFirst) for (const one of calls) answers.push(tried(() => callOf(one)(physics)))
    return pull(id)
  }
  const seen = play(physics, drive, stepsOf(calls))
  assert.equal(answers.length, calls.length, 'the game was not asked')
  return { answers, seen }
}

/** The same calls before this step, and those of `later` after it. */
function betweenSteps(calls: readonly Case[], steps: number, later: readonly Case[] = []): Played {
  const answers: unknown[] = []
  const { physics, drive } = readyScene()
  physics.force = ({ id }) => pull(id)
  const run = (isAfter: boolean): void =>
    calls.forEach((one, i) => {
      if (later.includes(one) === isAfter) answers[i] = tried(() => callOf(one)(physics))
    })
  run(false)
  return { answers, seen: play(physics, drive, steps, () => run(true)) }
}

const compare = (got: Played, want: Played): string | null =>
  difference(got.answers, want.answers, ROUNDING, '.answer') ?? difference(got.seen, want.seen, ROUNDING, '.step')

/** Each way to take some of them, or none. */
const choicesOf = <T>(list: readonly T[]): T[][] =>
  list.reduce<T[][]>((choices, one) => [...choices, ...choices.map((choice) => [...choice, one])], [[]])

/** What is wrong with these calls inside of `force`, or null. */
function faultOf(calls: readonly Case[], who: number): string | null {
  let got: Played
  try {
    got = inForce(calls, who)
  } catch (error) {
    return `the step stops with: ${(error as Error).message}`
  }
  const steps = stepsOf(calls)
  // A clear error is right, if nothing happened.
  if (calls.some((one) => !('reads' in one)) && calls.every((one, i) => 'reads' in one || isClear(got.answers[i]))) {
    const reads = calls.filter((one) => 'reads' in one)
    const fault = difference(got.seen, betweenSteps(reads, steps).seen, ROUNDING, '.step')
    if (!fault || calls.some((one) => 'refused' in one)) return fault
  }
  if (calls.some((one) => 'refused' in one)) return 'no clear error'
  // What counts from the next step on inside of `decide` may count from this one on here, because nothing has moved yet.
  let fault: string | null = null
  for (const later of choicesOf(calls.filter((one) => 'next' in one))) {
    fault = compare(got, betweenSteps(calls, steps, later))
    if (!fault) return null
  }
  return fault
}

const alone = new Map<string, string | null>()
function faultAlone(name: string, who: number): string | null {
  const key = `${name}/${who}`
  if (!alone.has(key)) alone.set(key, faultOf([cases[name]!], who))
  return alone.get(key)!
}

for (const name of names)
  test(`${name}: the same inside of \`force\` as before the step`, () => {
    for (const who of ASKED_FOR) assert.equal(faultAlone(name, who), null, `while it is asked for ball ${who}`)
  })

for (const first of names.filter((name) => !('reads' in cases[name]!)))
  test(`${first}, and then each other call in the same question`, (t) => {
    const [who] = ASKED_FOR as [number]
    if (faultAlone(first, who)) return t.skip('it is already wrong alone')
    const faults: string[] = []
    for (const second of names) {
      if ('refused' in cases[second]! || faultAlone(second, who)) continue
      const fault = faultOf([cases[first]!, cases[second]!], who)
      if (fault) faults.push(`${second}: ${fault}`)
    }
    assert.deepEqual(faults, [])
  })

test('a game that is saved inside of `force` goes on like one that is saved before the step', () => {
  let inside = ''
  let answer: unknown
  const { physics } = readyScene()
  physics.force = ({ id }) => {
    answer ??= tried(() => void (inside = JSON.stringify(physics.save())))
    return pull(id)
  }
  const before = JSON.stringify(physics.save())
  physics.step()
  if (isClear(answer)) return
  const goesOn = (saved: string): unknown[] => {
    const other: World = readyScene().physics
    other.force = ({ id }) => pull(id)
    other.load(JSON.parse(saved))
    return play(other, () => {}, STEPS)
  }
  assert.equal(difference(goesOn(inside), goesOn(before), ROUNDING, '.step'), null)
})

test('`strained` still tells of the last step', () => {
  for (let seed = 0; seed < 200; seed++) {
    const found = strainedInside('force', seed)
    if (found) return assert.deepEqual(found.inside, found.last, `seed ${seed}`)
  }
  assert.fail('no step was strained, so this test shows nothing')
})
