// A small table with one of everything, and a game that plays itself. The same game must give the same bits everywhere.
import type { World, XYZ } from '../src/index.ts'
import { flipper, floor, open, post, R, SLOPE, sensor, solid, state, wall } from './support.ts'

export const small = (): World => {
  const round = solid('round', { is: 'arc', at: [0, 700], radius: 250, start: 0, sweep: 180, thick: 10, bottom: 0, top: 60 })
  const sides = solid('sides', [wall([[-250, 60], [-250, 700]], 5, 0, 60), wall([[250, 700], [250, 60]], 5, 0, 60)]) // prettier-ignore
  const lanes = solid('lanes', [wall([[-250, 170], [-90, 100]], 5, 0, 30), wall([[250, 170], [90, 100]], 5, 0, 30)]) // prettier-ignore
  const gate = solid('gate', wall([[-250, 450], [-120, 450]], 2), { decide: (hit) => (hit.away[1] < 0 ? 'pass' : 'bounce') }) // prettier-ignore
  const ramp = solid('ramp', { is: 'road', path: [[150, 200, 0], [150, 400, 70], [150, 640, 70]], width: 50, side: 25 }) // prettier-ignore
  const arm = solid('arm', wall([[-160, 300], [-80, 300]], 4), { motion: { is: 'turn', at: [-120, 300, 0] } }) // prettier-ignore
  const light = sensor('light', wall([[-60, 300], [60, 300]], 0.5)) // prettier-ignore
  const bumper = solid('bumper', post(0, 600, 25), { decide: ({ speed }) => (speed > 0.1 ? 0.8 + speed / 2 : 'bounce') })
  const bats = [flipper('left', -85, 100, 1), flipper('right', 85, 100, -1)]
  const physics = open([floor(-300, -100, 300, 1000), round, sides, lanes, gate, ramp, arm, light, bumper, ...bats], SLOPE, 4)
  for (const i of [0, 1, 2, 3])
    physics.add({ ...state([-200 + i * 40, 650, R], [0.9 - i * 0.3, 0.4, 0]), tag: i % 2 ? 'red' : '' })
  return physics
}

/** The three other balls can take three places at most, so one is always free. */
const SPARE_PLACES: readonly XYZ[] = [
  [0, 800, R],
  [80, 800, R],
  [-80, 800, R],
]

/**
 * Plays with presses, a turning arm, and gravity that changes. `after` looks at each step. `first` does so before a ball that is lost comes back, which would
 * hide how it was lost.
 */
export function play(physics: World, from: number, to: number, after: () => void, first: () => void = () => {}): void {
  for (let k = from; k < to; k++) {
    if (k % 97 === 0) physics.power('left', (k / 97) % 2 === 0, 0.0007)
    if (k % 131 === 0) physics.power('right', (k / 131) % 2 === 0, 0.0053)
    physics.aim('arm', physics.moved('arm') + 3)
    if (k % 500 === 250) physics.gravity = [k % 1000 === 250 ? 0.2 : -0.2, SLOPE[1], SLOPE[2]]
    physics.step()
    first()
    for (const { id, y, z } of physics.balls) {
      if (y >= 50 && z >= -20) continue
      const places: readonly XYZ[] = [[-200 + (k % 7) * 20, 650, R], ...SPARE_PLACES]
      physics.place(
        id,
        state(
          places.find((place) => physics.isFree(place, R))!,
          [0.7, 0.3, 0],
        ),
      )
    }
    after()
  }
}
