// A save goes on with the same bits also where jams, piles, and everything that moves meet each other. Each time that a solid there changes its speed, some
// balls look again, and a look from a later place finds a hit with other last digits. So all worlds must agree on which balls look. LONG=1 plays more.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type World } from '../src/index.ts'
import { crowds } from '../src/crowds.ts'
import { membersOf } from './crowd-scenes.ts'
import { hardCrowdOf } from './hard-crowd.ts'
import { dice } from './support.ts'

/** Of the first 49, these and two more parted after a load, until the boxes of the movers were in the save. 66 and 116 have a crowd, but not after each change of the solver: it is rare. */
const SEEDS = process.env['LONG'] ? [...Array.from({ length: 60 }, (_, i) => i + 1), 66, 116] : [35, 36, 39, 66, 116]

const seen = ({ hits, ballHits, pushedHits, crossings }: World): string => JSON.stringify([hits, ballHits, pushedHits, crossings])

for (const options of [{}, { crowds }])
  test(`a crowd goes on with the same bits after a load at any step${options.crowds ? ', with crowds' : ''}`, () => {
    let [loads, inCrowds] = [0, 0]
    for (const seed of SEEDS) {
      // Nobody saves the first one. The second one is loaded again and again, and the third one once.
      const [never, often, once] = [0, 1, 2].map(() => hardCrowdOf(seed, options, true))
      // On end, they fall into a pile.
      if (seed % 2 === 0) for (const { world } of [never!, often!, once!]) world.gravity = [0, -9.81, 0]
      const d = dice(seed)
      const share = d.pick([0.3, 1])
      const at = Math.floor(d.between(1, 60))
      for (let step = 0; step < 120; step++) {
        const isOften = d.next() < share
        if (isOften) {
          const save = JSON.stringify(often!.world.save())
          if (d.next() < 0.3) {
            const { gravity } = often!.world
            often!.world = createWorld({ maxBalls: 60, ...options })
            often!.world.gravity = gravity
            for (const one of d.next() < 0.5 ? often!.solids : often!.solids.toReversed()) often!.world.put(one)
          }
          for (let times = d.pick([1, 1, 2]); times > 0; times--) often!.world.load(JSON.parse(save))
          loads++
        }
        if (step === at) once!.world.load(JSON.parse(JSON.stringify(once!.world.save())))
        for (const game of [never, often, once]) game!.step()
        inCrowds += membersOf(never!.world)
        const right = JSON.stringify(never!.world.save())
        for (const [name, game] of [
          ['often', often],
          ['once', once],
        ] as const) {
          assert.ok(JSON.stringify(game!.world.save()) === right, `game ${seed}, loaded ${name}: other digits after step ${step}`)
          assert.equal(seen(game!.world), seen(never!.world), `game ${seed}, loaded ${name}: other events in step ${step}`)
        }
      }
    }
    assert.ok(loads > 60 * SEEDS.length, `${loads} loads`)
    if (options.crowds) assert.ok(inCrowds > 0, 'no game had a crowd')
  })
