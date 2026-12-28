// Every error that the engine throws on purpose has a code, so that a program can react to it, and says how to repair it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ERROR_CODES, no, PinertiaError } from '../src/base/errors.ts'
import { codeOf, sources } from './files.ts'
import { floor, open, solid, state, wall } from './support.ts'

const ONLY_PLACE = 'src/base/errors.ts'

test('an error has a code, the name of the thing, and a repair', () => {
  assert.throws(
    () => no('unknown-id', 'bumper', 'it is not in this world', 'add it first'),
    (error) =>
      error instanceof PinertiaError &&
      error.code === 'unknown-id' &&
      error.name === 'PinertiaError' &&
      error.message === 'bumper: it is not in this world.\nFix: add it first.',
  )
})

test('no code is there twice', () => {
  assert.equal(new Set(ERROR_CODES).size, ERROR_CODES.length)
})

test('only one file throws, so no error goes without a code', () => {
  const others = sources().filter(({ name }) => name !== ONLY_PLACE)
  const throwing = others.flatMap(({ name, text }) =>
    codeOf(text)
      .split('\n')
      .flatMap((line, i) => (/\bthrow\b|\bnew \w*Error\b/.test(line) ? [`${name}:${i + 1}`] : [])),
  )
  assert.deepEqual(throwing, [], `Fix: use \`no\` from ${ONLY_PLACE}.`)
})

test('every code is used', () => {
  const calls = sources()
    .map(({ text }) => text.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, ''))
    .join('\n')
  const unused = ERROR_CODES.filter((code) => !new RegExp(`\\bno\\(\\s*'${code}'`).test(calls))
  assert.deepEqual(unused, [], 'Fix: delete the code.')
})

test('a call for a solid with the id of a ball says what to use for a ball', () => {
  const world = open([solid('gate', wall([[0, 0], [0, 50]]), { motion: { is: 'slide', along: [1, 0, 0] } })]) // prettier-ignore
  const id = world.add(state([100, 0, 20]))
  for (const call of [() => world.moved(id as never), () => world.aim(id as never, 1), () => world.where(id as never)])
    assert.throws(call, {
      code: 'unknown-id',
      message: new RegExp(`^Ball ${id}: it is no solid[^]*Fix: a ball goes somewhere else with \`place\``),
    })
})

test('a sensor that is no ground takes no `spinBrake`, because nothing would use it', () => {
  const world = open([floor()])
  const sensor = { id: 'lane', sensor: true, shapes: [wall([[0, 0], [0, 50]])], spinBrake: 0.1 } as const // prettier-ignore
  assert.throws(() => world.put(sensor), { code: 'bad-input', message: /only a ground may have a `spinBrake`/ })
  assert.deepEqual(world.solids.length, 1)
})

test('a hole in the tags that a ball ignores is told', () => {
  const world = open([])
  const ignores = ['ghost', 'wall']
  delete ignores[0]
  assert.throws(() => world.add({ ...state([0, 0, 20]), ignores }), {
    code: 'bad-input',
    message: /`ignores` is not a list of tags/,
  })
})
