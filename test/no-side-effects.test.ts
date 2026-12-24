// The engine collects nothing and sends nothing: it uses no network, no storage, no page, no file, no clock, and no chance.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { codeOf, sources, type SourceFile } from './files.ts'

/** What the language itself has, without a page, a server, or a package, and without the parts of it that differ from one call to the next. */
const LANGUAGE = (runInNewContext('Object.getOwnPropertyNames(globalThis)') as string[]).filter(
  (name) =>
    !['Date', 'console', 'eval', 'Function', 'globalThis', 'WebAssembly', 'WeakRef', 'FinalizationRegistry', 'Intl'].includes(
      name,
    ),
)
const NOT_IN_THE_LANGUAGE = Object.getOwnPropertyNames(globalThis).filter((name) => !LANGUAGE.includes(name))
/** The names that only a browser has, and those of a module. */
const OF_A_PAGE =
  'window self document location navigator history localStorage sessionStorage indexedDB caches cookieStore XMLHttpRequest EventSource Image Worker SharedWorker alert requestAnimationFrame requestIdleCallback require module'.split(
    ' ',
  )
const FORBIDDEN = new Set([...NOT_IN_THE_LANGUAGE, ...OF_A_PAGE])

/** A name counts where it stands alone: not after a dot, and not as the name of a field. */
function usedIn({ name, text }: SourceFile): string[] {
  const found: string[] = []
  codeOf(text)
    .split('\n')
    .forEach((line, i) => {
      const alone = [...line.matchAll(/(?<![\w$.#])([A-Za-z_$][\w$]*)(?!\s*\??:|[\w$])/g)].map(([, word]) => word!)
      const chance = /\bMath\s*\.\s*random|\bMath\s*\[|\bimport\s*\.\s*meta|\bimport\s*\(/.exec(line)?.[0]
      for (const word of [...alone.filter((one) => FORBIDDEN.has(one)), ...(chance ? [chance] : [])])
        found.push(`${name}:${i + 1} uses ${word}`)
    })
  return found
}

test('the source names nothing but the language itself', () => {
  assert.deepEqual(sources().flatMap(usedIn), [])
})

test('the search finds each kind of side effect, but not in comments, texts, and names of fields', () => {
  assert.ok(FORBIDDEN.has('fetch') && FORBIDDEN.has('process') && FORBIDDEN.has('performance') && FORBIDDEN.has('Date'))
  const countIn = (text: string): number => usedIn({ name: 'planted.ts', text }).length
  for (const text of [
    "void fetch('https://example.com')",
    'const now = Date.now()',
    'const now = performance.now()',
    'const x = Math.random()',
    'const x = Math . random()',
    "const x = Math['random']()",
    "localStorage.setItem('a', 'b')",
    'document.title = title',
    'globalThis.fetch(address)',
    'setTimeout(run, 5)',
    'const home = process.env',
    "console.log('hello')",
    'const text = `it is ${Date.now()}`',
    "const file = await import('some-file')",
    "new Function('return 1')()",
  ])
    assert.ok(countIn(text) > 0, text)
  for (const text of [
    '// Math.random()',
    "const x = 'fetch'",
    'const { history: old } = kept',
    'this.process()',
    '/* Date */ const x = 1',
  ])
    assert.equal(countIn(text), 0, text)
})

test('to load the engine changes nothing outside of it', async () => {
  const before = Object.getOwnPropertyNames(globalThis).sort()
  await import('../src/index.ts')
  assert.deepEqual(Object.getOwnPropertyNames(globalThis).sort(), before)
})
