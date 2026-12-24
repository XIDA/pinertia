// A floor with a `brake` is for balls that roll. It may not reach a contact with a solid that balls push, because such a solid never turns.
import { test } from 'node:test'
import { box, LEVEL, pushed } from './pushed-shapes.ts'
import { dice, open, R, solid, state, wall } from './support.ts'

const CORNERS = [
  [-60, -60],
  [60, 60],
  [-60, 60],
  [60, -60],
] as const

for (const [seed, balls] of [
  [71, 3],
  [40, 4],
] as const) {
  test(`a crate and ${balls} balls on a cloth that brakes play for a second`, () => {
    const d = dice(seed)
    const physics = open(
      [
        solid('cloth', { is: 'floor', z: 0, outline: box(-600, -600, 600, 600) }, { brake: 0.01 }),
        solid('room', wall([...box(-100, -100, 100, 100), [-100, -100]], 5, 0, 60)),
        pushed('crate', [0, 0], box(-15, -15, 15, 15), { r: 5, weight: 1, brake: 0.05 }),
      ],
      LEVEL,
      9,
    )
    for (const [x, y] of CORNERS.slice(0, balls))
      physics.add(state([x, y, R], [d.between(-3, 3), d.between(-3, 3), d.between(0, 2)]))
    for (let i = 0; i < 240; i++) physics.step()
  })
}
