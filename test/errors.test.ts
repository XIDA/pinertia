// Every error that the engine throws on purpose has a code, so that a program can react to it, and says how to repair it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ERROR_CODES, no, PinertiaError } from '../src/base/errors.ts'
import { codeOf, sources } from './files.ts'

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
