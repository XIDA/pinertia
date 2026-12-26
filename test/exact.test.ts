// The same game gives the same bits in every browser. So the engine uses only math whose result the language fixes to the last bit.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codeOf, sources, type SourceFile } from './files.ts'

/** The standard (ECMA-262) gives these one exact result. All others, such as `sin` and `hypot`, are "implementation-approximated" there. */
const EXACT = ['PI', 'abs', 'ceil', 'floor', 'fround', 'imul', 'max', 'min', 'round', 'sign', 'sqrt']
/** They only look at a world and never change one, so they may use any math: the judge, and the lines to draw. */
const LOOKS = /^src\/(testing\/|debug\.ts$)/

/** `**` is approximated, too. Under another name or by a text, nobody could tell which function it is. */
function inexactIn({ name, text }: SourceFile): string[] {
  return codeOf(text)
    .split('\n')
    .flatMap((line, i) => {
      const used = [...line.matchAll(/\bMath\b(?:\s*\??\.\s*(\w+))?|\*\*/g)]
      return used.filter(([, word]) => !EXACT.includes(word ?? '')).map(([what]) => `${name}:${i + 1} uses ${what}`)
    })
}

test('the engine uses only math that has the same bits everywhere', () => {
  const engine = sources().filter(({ name }) => !LOOKS.test(name))
  assert.ok(engine.length > 50, 'the files were found')
  assert.deepEqual(engine.flatMap(inexactIn), [], 'Fix: use src/base/math.ts, src/solver/math.ts, or a square root.')
})

test('the search finds planted mistakes, but not in comments and texts', () => {
  const countIn = (text: string): number => inexactIn({ name: 'planted.ts', text }).length
  for (const text of [
    'const x = Math.sin(angle)',
    'const x = Math . hypot(a, b)',
    'const x = Math?.cos(angle)',
    'const x = Math.pow(a, 2)',
    'const x = a ** 2',
    'x **= 2',
    "const x = Math['sin'](angle)",
    'const { cos } = Math',
    'const m = Math\nconst x = m.exp(1)',
    'const x = list.map(Math.log)',
    'const text = `${Math.tan(angle)}`',
    'const x = Math.sqrt(Math.atan2(y, x))',
  ])
    assert.equal(countIn(text), 1, text)
  for (const text of [
    'const x = Math.sqrt(a * a + b * b)',
    'const x = Math.max(...list) * Math.PI',
    'const x = sin(angle)',
    '// Math.sin(angle)',
    '/** a ** b */ const x = 1',
    "const text = 'Math.sin and **'",
    'const myMath = 1',
  ])
    assert.equal(countIn(text), 0, text)
})
