// A thread that loads saves with one wrong number and plays them on. A step that never returns can only be stopped from outside, see broken-save.test.ts.
import assert from 'node:assert/strict'
import { parentPort, workerData } from 'node:worker_threads'
import type { SavedWorld } from '../src/index.ts'
import { copyWith, full, other, placesIn, seen } from './broken-saves.ts'
import { dice, run } from './support.ts'

export interface Work {
  readonly seed: number
  readonly tries: number
  /** The number of the try that runs now. */
  readonly now: SharedArrayBuffer
}
export interface Told {
  readonly told: readonly string[]
  readonly refused: number
  readonly taken: number
}

/** What a number becomes. JSON makes null of NaN and Infinity, but a save need not go through JSON. */
const WRONG: readonly ((right: number) => unknown)[] = [
  ...[0, -1, 0.5, 5e-324, 1e-200, 1e-12, 1e9, 1e100, 1e200, Number.MAX_VALUE, NaN, Infinity, null, '1', '-0', true].map(
    (value) => () => value,
  ),
  (right) => -right,
  (right) => right * 2,
  (right) => right / 2,
  (right) => right + 1,
  (right) => right - 1,
  (right) => right * 1e6,
  (right) => right * 1e-6,
]

const { seed, tries, now } = workerData as Work
const counter = new Int32Array(now)
const d = dice(seed)
const saves = [20, 35, 50, 65].map((steps) => full(steps + Math.floor(d.between(0, 15))).save())
const lists = saves.map(({ data }) => placesIn(data).flatMap(([holder, key], i) => (typeof holder[key] === 'number' ? [i] : [])))
const told: string[] = []
let [refused, taken] = [0, 0]
let target = other()
let before = seen(target)
for (let i = 0; i < tries; i++) {
  const which = Math.floor(d.next() * saves.length)
  const place = d.pick(lists[which]!)
  const change = d.pick(WRONG)
  const { data, name } = copyWith(saves[which]!.data, place, (right) => change(right as number))
  parentPort!.postMessage(name)
  Atomics.store(counter, 0, i + 1)
  let isTaken = false
  try {
    target.load({ ...saves[which]!, data } satisfies SavedWorld)
    isTaken = true
    taken++
    run(target, 12)
    target.load(target.save())
  } catch (error) {
    const { code, message } = error as { code?: string; message: string }
    if (isTaken) told.push(`${name}, taken: ${code} ${message}`)
    else if (code !== 'wrong-save') told.push(`${name}, refused: ${code} ${message}`)
    else refused++
    if (!isTaken) assert.deepEqual(seen(target), before, name)
  }
  if (!isTaken) continue
  target = other()
  before = seen(target)
}
Atomics.store(counter, 0, -1)
parentPort!.postMessage({ told, refused, taken } satisfies Told)
