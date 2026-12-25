// A ball without spin bounces off a flipper that gets faster, and does not slide on it. Friction must feel the speed that the flipper has at that moment.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { XYZ } from '../src/index.ts'
import { dice, flipper, open, R, STEP } from './support.ts'

const TIP_SPEED = 12
/** From the axis to the end of its round tip, in m. */
const LENGTH = 0.081
const WAY = (50 * Math.PI) / 180
/** An even push over the way between both stops, at whose end the tip has its speed. In radians per second squared. */
const FASTER = (TIP_SPEED / LENGTH) ** 2 / (2 * WAY)

test('after a bounce off a flipper that gets faster, a ball has the speed along it that a formula says', () => {
  let bounced = 0
  for (let game = 0; game < 600; game++) {
    const d = dice(game)
    // So heavy that the ball does not slow it. Its coil turns it as fast as any other.
    const bat = flipper('bat', 0, 0, 1, { tipWeight: 1e6, tipSpeed: { up: TIP_SPEED } })
    const world = open([{ ...bat, bounce: 0.5, grip: 1 }])
    const velocity: XYZ = [d.between(-2, 2), d.between(-6, -2), 0]
    const [x, y, far] = [d.between(15, 60), d.between(-10, 40), d.between(4, 10)]
    const at: XYZ = [x - velocity[0] * far, y - velocity[1] * far, R]
    if (!world.isFree(at, R)) continue
    const id = world.add({ at, velocity, grip: 1 })
    const pressed = d.between(0, STEP)
    world.power('bat', true, pressed)
    for (let step = 0; step < 6; step++) {
      world.step()
      const [hit] = world.hits
      if (!hit) continue
      const time = step * STEP + hit.after - pressed
      const { place, away } = hit
      // The flipper gets faster, so in the rest of the step it may catch the ball again. Half of the speed is room, because the ball also flies outward.
      if (0.25 * hit.speed < ((FASTER * Math.hypot(place[0], place[1])) / 1000) * (STEP - hit.after)) break
      // Along the flipper. Its round ends and what comes after the stop are left out.
      const [alongX, alongY] = [away[1], -away[0]]
      const turned = (FASTER * time ** 2) / 2
      if (time < 0 || turned > 0.98 * WAY || Math.abs(Math.asin(alongY) + WAY / 2 - turned) > 1e-3) break
      const turns = FASTER * time
      const [ownX, ownY] = [(-turns * place[1]) / 1000, (turns * place[0]) / 1000]
      const before = velocity[0] * alongX + velocity[1] * alongY
      const slides = before - (ownX * alongX + ownY * alongY)
      // A ball is as hard to spin as 2/5 of its weight on its radius, so friction takes 2/7 of the sliding. More than the push of the bounce allows is none.
      if ((2 / 7) * Math.abs(slides) > 1.4 * hit.speed) break
      bounced++
      const { vx, vy } = world.ball(id)!
      const wrong = vx * alongX + vy * alongY - (before - (2 / 7) * slides)
      assert.ok(Math.abs(wrong) < 1e-4, `game ${game}: ${wrong} m/s after ${time} s`)
      break
    }
  }
  assert.ok(bounced > 300, `only ${bounced} bounces`)
})
