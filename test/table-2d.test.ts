// The 2D table of the examples can be played: a simple player plays it, no ball gets into a wall or stays somewhere, and none is on the wrong layer.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Solid2D, World2D } from '../src/index.ts'
import { Stuck, Watch } from '../src/testing.ts'
import { ROOT } from './files.ts'
import { read } from './guide.ts'
import { dice } from './support.ts'

const LONG = process.env['LONG'] ? 20 : 1
/** The table and the game of the page, without its controls and its drawing. The player rolls the dice in place of the page. */
const GAME = /\/\/ The table[^]*?(?=\/\/ The controls)/
  .exec(readFileSync(join(ROOT, 'examples/table-2d.html'), 'utf8'))![0]
  .replaceAll('\n    ', '\n')
  .replace('Math.random()', 'chance.next()')

interface Table {
  world: World2D
  solids: Solid2D[]
  ball: number
  chance: { next: () => number }
  rules: (step: () => void) => void
  launch: () => void
}
/** A module of its own for each name, because it opens one world. */
const openTable = (name: string): Promise<Table> =>
  read<Table>(`const chance = { next: () => 0.5 }\n${GAME}\n// ${name}`, 'world', 'solids', 'ball', 'chance', 'rules', 'launch')

test('the 2D table of the examples can be played', async () => {
  const met = new Map<string, number>()
  let drained = 0
  for (let seed = 0; seed < 8 * LONG; seed++) {
    const { world, ball, chance, rules, launch } = await openTable(`${seed}`)
    const d = dice(seed)
    chance.next = () => d.next()
    const [watch, stuck] = [new Watch(world), new Stuck(world, { mayRest: ({ x, y }) => x > 425 && y > 700 })]
    const down = { left: 0, right: 0 }
    let fault: string | undefined
    for (let i = 0; i < 240 * 60; i++) {
      const { x, y, vy } = world.ball(ball)!
      if (i % 240 === 0) launch()
      for (const [side, to] of [['left', -1], ['right', 1]] as const) {
        const isNear = (x - 220) * to > 5 && (x - 220) * to < 75 && y > 670 && y < 730 && vy > -0.1
        if (down[side] === 0 && isNear && d.next() < 0.1) {
          world.power(side, true)
          down[side] = 30
        } else if (down[side] > 0 && --down[side] === 0) world.power(side, false)
      } // prettier-ignore
      // The judge follows each ball inside of a step, so it is slow and sees a part of the games.
      rules(seed < 2 ? () => void (fault = watch.step()) : () => world.step())
      fault ??= stuck.look()
      const now = world.ball(ball)!
      assert.equal(fault, undefined, `game ${seed}, step ${i}, at ${now.x}, ${now.y} on layer ${now.layer}`)
      assert.ok(now.x > 25 && now.x < 455 && now.y > 25 && now.y < 800, `game ${seed}: it left the table at ${now.x}, ${now.y}`)
      // Between the rails, or almost: a step after it left an end, it is on its way out.
      const far = Math.hypot(now.x - 220, Math.min(0, now.y - 240))
      if (now.layer === 1)
        assert.ok(now.y < 480 && far > 160 && far < 180, `game ${seed}, step ${i}: on the bridge at ${now.x}, ${now.y}`)
      for (const { solid } of [...world.hits, ...world.crossings]) met.set(solid, (met.get(solid) ?? 0) + 1)
    }
    drained += met.get('drain') ?? 0
  }
  for (const id of ['walls', 'gate', 'nose', 'bumper 1', 'bumper 2', 'bumper 3', 'island', 'bridge', 'end 1', 'end 2', 'top', 'left', 'right', 'drain'])
    assert.ok(met.get(id)! > 0, `nobody ever met ${id}`) // prettier-ignore
  assert.ok(drained > 0)
})
