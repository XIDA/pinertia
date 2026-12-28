// `ball(id)` finds its ball without a look at all others, and must always be the ball of the list.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Solid2D } from '../src/index.ts'
import { dice } from './support.ts'

const crate = (id: string, x: number): Solid2D => ({
  id,
  shapes: [{ is: 'block', corners: [[x, 900], [x + 20, 900], [x + 20, 920], [x, 920]], round: 1 }], // prettier-ignore
  bounce: 0.2,
  grip: 0.2,
  motion: { is: 'pushed', at: [x + 10, 910], mass: 1, within: [[-100, 800], [5000, 800], [5000, 1000], [-100, 1000]] }, // prettier-ignore
})

test('`ball(id)` is the ball of the list, also between balls and crates that come and go', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const d = dice(seed)
    const world = createWorld({ gravity: [0, 0], is2D: true })
    const all: number[] = []
    let [crates, places] = [0, 0]
    for (let turn = 0; turn < 60; turn++) {
      const choice = d.next()
      const here = world.balls.map(({ id }) => id)
      if (choice < 0.5) all.push(world.add({ at: [(places % 20) * 40, Math.floor(places++ / 20) * 40] }))
      else if (choice < 0.75 && here.length > 0) world.remove(d.pick(here))
      else if (choice < 0.85) world.put(crate(`crate ${crates}`, crates++ * 40))
      else if (choice < 0.9 && crates > 0) world.remove(`crate ${--crates}`)
      else world.step()
      // Before the list is made for this moment, and after it.
      const before = all.map((id) => world.ball(id))
      const { balls } = world
      const listed = all.map((id) => balls.find((ball) => ball.id === id) ?? null)
      assert.deepEqual(before, listed, `seed ${seed}, turn ${turn}`)
      all.forEach((id, i) => assert.equal(world.ball(id), listed[i], `seed ${seed}, turn ${turn}: ball ${id}`))
      assert.equal(world.ball(0), null)
    }
  }
})
