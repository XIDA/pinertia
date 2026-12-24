// Loads the solver in a form that stops at every wrong index: node --import ./test/checked-indexes.ts <file>
// JavaScript itself goes on: a wrong index in a list of numbers gives `undefined`, then NaN, and then silently another game.
// The type checker demands a "!" behind each index read, so list[i]! can become a call that looks. Nothing in the solver changes for it.
import { registerHooks } from 'node:module'

const SOLVER = '/src/solver/'

/** How many different places in the solver are checked. */
export let placesChecked = 0

declare global {
  var readChecked: <T>(list: ArrayLike<T> | Record<PropertyKey, T>, index: PropertyKey) => T
}

globalThis.readChecked = (list, index) => {
  const value = (list as Record<PropertyKey, never>)[index]
  if (value !== undefined) return value
  throw new RangeError(`Nothing at index ${String(index)} of a list of ${(list as ArrayLike<unknown>).length}.`)
}

registerHooks({
  load(url, context, next) {
    const loaded = next(url, context)
    if (!url.includes(SOLVER) || !loaded.source) return loaded
    return { ...loaded, source: checkIndexes(String(loaded.source)) }
  },
})

/** Turns each list[index]! into readChecked(list, index), the inner ones first. */
export function checkIndexes(source: string): string {
  for (let from = 0; ;) {
    const close = source.indexOf(']!', from)
    if (close < 0) return source
    if (source[close + 2] === '=') {
      from = close + 2
      continue
    }
    const open = partnerOf(source, close)
    const start = startOfList(source, open)
    const call = `readChecked(${source.slice(start, open)}, ${source.slice(open + 1, close)})`
    source = source.slice(0, start) + call + source.slice(close + 2)
    from = start
    placesChecked++
  }
}

/** The place of the bracket that belongs to the closing one at `close`. */
function partnerOf(source: string, close: number): number {
  for (let i = close, depth = 0; i >= 0; i--) {
    if (source[i] === ']' || source[i] === ')') depth++
    else if (source[i] === '[' || source[i] === '(') depth--
    if (depth === 0) return i
  }
  throw new Error('A bracket has no partner. Fix: read the line, and repair checkIndexes() for it.')
}

/** Where does the expression begin that names the list, for example `world.balls`? */
function startOfList(source: string, open: number): number {
  let i = open
  while (i > 0) {
    if (/[\w$.]/.test(source[i - 1]!)) i--
    else if (source[i - 1] === ')' || source[i - 1] === ']') i = partnerOf(source, i - 1)
    else break
  }
  return i
}
