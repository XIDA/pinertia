// A save may come from a disk, a network, or a person who has changed it. A broken one is refused, and the world stays as it was.
import assert from 'node:assert/strict'
import test from 'node:test'
import { Worker } from 'node:worker_threads'
import { createWorld, type SavedWorld } from '../src/index.ts'
import type { Told, Work } from './broken-numbers.ts'
import { copyWith, full, other, placesIn, seen } from './broken-saves.ts'
import { dice, run } from './support.ts'

test('a save with one broken value is refused as a whole, or it is one that can be played', () => {
  const saved = full().save()
  let target = other()
  let before = seen(target)
  const places = placesIn(JSON.parse(JSON.stringify(saved.data)))
  assert.ok(places.length > 400, `${places.length} values`)
  let [refused, taken] = [0, 0]
  const d = dice(7)
  const broken = [undefined, null, {}, [], 'x', true, -1, 0.5, 7, 1e9]
  for (let i = 0; i < places.length; i++)
    for (const value of process.env['LONG'] ? broken : [d.pick(broken), d.pick(broken)]) {
      const { data, name } = copyWith(saved.data, i, () => value)
      try {
        target.load({ ...saved, data } satisfies SavedWorld)
      } catch (error) {
        assert.equal((error as { code?: string }).code, 'wrong-save', `${name}: ${(error as Error).stack}`)
        assert.deepEqual(seen(target), before, name)
        refused++
        continue
      }
      taken++
      run(target, 3)
      target = other()
      before = seen(target)
    }
  assert.ok(refused > places.length / 2 && taken > 100, `${refused} refused, ${taken} taken`)
})

test('a list that a save may leave out is refused if it is something else, or has a hole', () => {
  for (const name of ['crowd', 'hops', 'passing', 'through', 'turns'])
    for (const value of [false, null, 0, '', {}, Array(1), Array(2)]) {
      const world = createWorld()
      world.add({ at: [0, 0, 0] })
      const saved = world.save() as unknown as { data: { engine: Record<string, unknown> } }
      world.place(1, { at: [100, 0, 0] })
      saved.data.engine[name] = value
      assert.throws(() => world.load(saved as unknown as SavedWorld), { code: 'wrong-save' }, `${name}: ${JSON.stringify(value)}`)
      assert.equal(world.ball(1)?.x, 100)
      world.step()
    }
})

test('a save whose next ball could get the number of another one is refused', () => {
  const world = createWorld()
  const saved = world.save() as unknown as { data: { balls: { nextId: number } } }
  saved.data.balls.nextId = Number.MAX_SAFE_INTEGER
  assert.throws(() => world.load(saved as unknown as SavedWorld), { code: 'wrong-save' })
})

/** Far longer than one try takes, also on a busy computer. */
const MOST_SECONDS = 20

/** Ends with what the thread told, or with an error that names the save in which a step or a load did not return. */
function inThread(work: Omit<Work, 'now'>): Promise<Told> {
  const now = new SharedArrayBuffer(4)
  const counter = new Int32Array(now)
  const worker = new Worker(new URL('./broken-numbers.ts', import.meta.url), { workerData: { ...work, now } satisfies Work })
  return new Promise((resolve, reject) => {
    let [name, last] = ['', 0]
    const clock = setInterval(() => {
      const at = Atomics.load(counter, 0)
      if (at === last && at > 0) reject(new Error(`this never ends: ${name}`))
      last = at
    }, MOST_SECONDS * 1000)
    worker.on('message', (message: string | Told) => (typeof message === 'string' ? (name = message) : resolve(message)))
    worker.on('error', reject)
    worker.on('exit', () => clearInterval(clock))
  }).finally(() => worker.terminate()) as Promise<Told>
}

test('a save with one wrong number is refused, or it plays on without an error, and each step ends', async () => {
  const threads = process.env['LONG'] ? 4 : 1
  const works = Array.from({ length: threads }, (_, i) => inThread({ seed: 1 + i, tries: process.env['LONG'] ? 20_000 : 800 }))
  for (const { told, refused, taken } of await Promise.all(works)) {
    assert.deepEqual(told, [])
    assert.ok(refused > 200 && taken > 200, `${refused} refused, ${taken} taken`)
  }
})
