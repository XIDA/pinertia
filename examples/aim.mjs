// Finds the moment to press the flipper so that the ball hits a target, and checks that no ball gets into anything. Run: node examples/aim.mjs
import { createWorld, STEPS_PER_SECOND } from 'pinertia'
import { Watch } from 'pinertia/testing'

const wall = (path, r = 5) => ({ is: 'wall', path, r, from: 0, to: 40 })
const floor = { is: 'floor', outline: [[-250, 0], [250, 0], [250, 800], [-250, 800]], z: 0 }
const solids = [
  { id: 'floor', shapes: [floor], bounce: 0.3, grip: 0.2 },
  { id: 'walls', shapes: [wall([[-250, 0], [-250, 800], [250, 800], [250, 0]])], bounce: 0.5, grip: 0.2 },
  { id: 'lane', shapes: [wall([[-240, 230], [-108, 118]])], bounce: 0.3, grip: 0.2 },
  { id: 'target', shapes: [wall([[-20, 640], [20, 640]])], bounce: 0.3, grip: 0.2 },
  {
    id: 'flipper',
    shapes: [{ is: 'wall', path: [[-100, 100], [-30, 100]], r: 9, rEnd: 6, from: 3, to: 30 }],
    motion: { is: 'hinge', at: [-100, 100, 0], stops: [-25, 25], tipSpeed: { up: 8, down: 3 }, tipWeight: 0.2 },
    bounce: 0.5,
    grip: 0.4,
  },
]

/** Plays one ball that rolls down the lane. The flipper is pressed after `press` seconds. */
function play(press) {
  const world = createWorld()
  world.gravity = [0, -1.11, -9.75]
  for (const solid of solids) world.put(solid)
  world.add({ at: [-200, 230, 13.5] })
  world.power('flipper', true, press)
  const watch = new Watch(world, solids)
  let hasHit = false
  for (let step = 0; step < 2 * STEPS_PER_SECOND; step++) {
    const fault = watch.step()
    if (fault) throw new Error(`Pressed after ${press} s: ${fault}`)
    if (world.hits.some(({ solid }) => solid === 'target')) hasHit = true
  }
  world.free()
  return hasHit
}

const milliseconds = Array.from({ length: 75 }, (_, i) => 800 + i * 4)
const good = milliseconds.filter((ms) => play(ms / 1000))
console.log(`${good.length} of ${milliseconds.length} presses hit the target: after ${good.join(', ')} ms`)
