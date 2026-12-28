// Games that together use nearly all of the engine, with one mark for all that a world says after each step. They run in Node and in a page of any browser.
// What they give to the engine must be the same everywhere, too. So no `Math.sin` and the like: src/base/math.ts has its own.
import {
  type Answer,
  type AnySolid,
  type Ball,
  type Ball2D,
  createWorld,
  lineOf,
  type NewBall,
  type PinertiaError,
  type Sensor,
  type Shape,
  type Shape2D,
  type Solid,
  type World,
  type World2D,
  type XY,
  type XYZ,
} from '../src/index.ts'
import { cos, sin } from '../src/base/math.ts'
import { crowds } from '../src/crowds.ts'
import { Play } from '../src/play.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { drops, falls, pressed, type Scene, shaken } from './crowd-scenes.ts'
import { steer, table90 } from './debug-table.ts'
import { hardCrowdOf } from './hard-crowd.ts'
import { box, pushed } from './pushed-shapes.ts'
import { randomGame } from './random-game.ts'
import { play, small } from './small-game.ts'
import { dice, flipper, floor, post, R, sensor, solid, wall } from './support.ts'

type AnyWorld = World | World2D
/** Each call gives one mark: the first one before the first step, and the others after a step. */
type Look = (...seen: unknown[]) => void

/** One mark for each look, and the error that ended the scene. */
export interface Played {
  readonly marks: readonly number[]
  readonly error?: string
}

const number = new Float64Array(1)
const halves = new Int32Array(number.buffer)
/** One step of FNV-1a with 32 bits at once. The shift brings the high bits down, or two of them could undo each other. */
function mix(hash: number, part: number): number {
  const mixed = Math.imul(hash ^ part, 0x01000193)
  return mixed ^ (mixed >>> 15)
}
/** Changes when one bit, one name, or the order of a list changes. Each value begins with its kind and its length, so none runs into the next one. */
export function mark(hash: number, value: unknown): number {
  if (typeof value === 'number') {
    number[0] = value
    return mix(mix(mix(hash, 1), halves[0]!), halves[1]!)
  }
  if (Array.isArray(value)) {
    hash = mix(mix(hash, 2), value.length)
    for (const one of value) hash = mark(hash, one)
    return hash
  }
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value)
    hash = mix(mix(hash, 3), entries.length)
    for (const [name, one] of entries) hash = mark(mark(hash, name), one)
    return hash
  }
  const text = `${typeof value} ${value}`
  hash = mix(mix(hash, 4), text.length)
  for (let i = 0; i < text.length; i++) hash = mix(hash, text.charCodeAt(i))
  return hash
}

/** All that the worlds have answered since the last look, and all that they have asked a rule or a `force` of the game, as one mark. */
let heard = 0
const listening = new WeakSet<object>()
/** Notes what goes in, but not twice, if a solid has gone on from another world. */
function noted<T extends (...given: never[]) => unknown>(call: T): T {
  if (listening.has(call)) return call
  const noting = ((...given: never[]) => {
    heard = mark(heard, given)
    return call(...given)
  }) as T
  listening.add(noting)
  return noting
}

/** The same world, but each answer and each question counts for the next look. */
export function listen<W extends AnyWorld>(world: W): W {
  const quiet = world as World
  const loud = new Proxy(quiet, {
    get(_, name: keyof World): unknown {
      const value: unknown = quiet[name]
      if (typeof value !== 'function' || name === 'force') return value
      return (...given: unknown[]) => {
        const [one] = given as [Partial<Solid>]
        try {
          const answer: unknown = value.apply(
            quiet,
            name === 'put' && one.decide ? [{ ...one, decide: noted(one.decide) }] : given,
          )
          heard = mark(heard, answer)
          return answer
        } catch (error) {
          heard = mark(heard, (error as PinertiaError).code)
          throw error
        }
      }
    },
    set(_, name: keyof World, value): boolean {
      return Reflect.set(quiet, name, name === 'force' && value ? noted(value) : value, quiet)
    },
  })
  // What the scene has put before.
  for (const one of quiet.solids) if ((one as Solid).decide) loud.put(one as Solid)
  if (quiet.force) loud.force = quiet.force
  return loud as unknown as W
}

/** All of its state, where everything is, what happened in the last step, and what it answers about the way of a ball. */
function told(world: AnyWorld): unknown {
  const { balls, hits, crossings, ballHits, pushedHits, strained, freed } = world
  const answers = balls.slice(0, 3).map(({ id, radius, ...ball }) => {
    const [at, by] = [[ball.x, ball.y], [200 * ball.vx, 200 * ball.vy]] // prettier-ignore
    if ('z' in ball) (at!.push(ball.z), by!.push(200 * ball.vz))
    return [(world as World).room(at as never, radius, id), (world as World).ahead(at as never, by as never, radius, id)]
  })
  const places = world.solids.map(({ id, motion }) => {
    if (!motion) return world.isOn(id)
    const place = motion.is === 'carried' || motion.is === 'pushed' ? world.where(id) : world.moved(id)
    return [world.isOn(id), place, motion.is === 'hinge' && motion.tipSpeed ? world.isPowered(id) : null]
  })
  return [world.save(), places, balls, hits, crossings, ballHits, pushedHits, strained, freed, answers]
}

/** The same game in a new world, through a save as text. */
function reopened<W extends AnyWorld>(world: W, fresh: W): W {
  const next = listen(fresh)
  for (const one of world.solids) (next as World).put(one as AnySolid)
  ;(next as World).load(JSON.parse(JSON.stringify(world.save())))
  return next
}

/** So many balls that `crowds` begin. In the middle of the game, it goes on from a save. */
const pile =
  ({ build, play }: Scene, steps: number) =>
  (look: Look): void => {
    let world = listen(build(true))
    look(told(world))
    for (let step = 0; step < steps; step++) {
      if (step === steps / 2) world = reopened(world, createWorld({ crowds }))
      play?.(world, step)
      world.step()
      look(told(world))
    }
  }

/** In 2D, from the side: they lie on a flipper that shakes them. */
function pile2D(look: Look): void {
  const open = (): World2D => listen(createWorld({ gravity: [0, -9.81], crowds }))
  let world = open()
  const like = { bounce: 0.3, grip: 0.3 }
  world.put({ id: 'tray', shapes: [{ is: 'wall', path: [[0, 900], [0, 0], [240, 0], [240, 900]], thick: 10 }], ...like }) // prettier-ignore
  const motion = { is: 'hinge', at: [60, 60], stops: [-25, 25], tipSpeed: { up: 7 } } as const
  world.put({ id: 'bat', shapes: [{ is: 'wall', path: [[60, 60], [180, 60]], thick: 12 }], motion, ...like }) // prettier-ignore
  const d = dice(1)
  for (let i = 0; i < 90; i++) world.add({ at: [25 + 31 * (i % 7) + d.between(-1, 1), 110 + 31 * Math.floor(i / 7)] })
  look(told(world))
  for (let step = 0; step < 240; step++) {
    if (step === 120) world = reopened(world, open())
    if (step % 60 === 0) world.power('bat', step % 120 === 60, 0.0013)
    world.step()
    look(told(world))
  }
}

/** Jams of balls, crates, and everything that moves. */
const jam =
  (seed: number) =>
  (look: Look): void => {
    const game = hardCrowdOf(seed, { crowds }, true)
    game.world = listen(game.world)
    look(told(game.world))
    for (let step = 0; step < 120; step++) {
      if (step === 60) game.world = reopened(game.world, createWorld({ maxBalls: 60, crowds }))
      game.step()
      look(told(game.world))
    }
  }

/** With pictures between the steps, as a game shows them. */
const drawn =
  (is2D: boolean) =>
  (look: Look): void => {
    let world = listen(table90(is2D))
    let play = new Play<AnyWorld>(world)
    look(told(world))
    for (let step = 0, pictures = 0; step < 1200; pictures++) {
      if (pictures === 100) play = new Play((world = reopened(world, is2D ? createWorld({ is2D }) : createWorld())))
      // A press between two pictures.
      if (pictures % 10 === 5) world.power('right', pictures % 20 === 5, play.after(0.0017))
      let last: unknown
      play.go(4.3 / 240, (go) => {
        if (last) look(last)
        steer(world, step++)
        go()
        last = told(world)
      })
      // It belongs to the last step before it.
      look(last, [...world.balls.map(({ id }) => play.ball(id)), play.moved('left'), play.pose('arm'), play.pose('boat')])
    }
  }

const ring = (at: XY, radius: number, more: object = {}): Shape => ({ is: 'arc', at, radius, start: 0, sweep: 360, thick: 6, bottom: 0, top: 20, ...more }) // prettier-ignore
/** What is rare elsewhere, each thing at a place of its own on a level floor. In the middle of the game, it goes on in a table that has changed. */
function rareThings(look: Look): void {
  const turn = (x: number, y: number): Partial<Solid> => ({ motion: { is: 'turn', at: [x, y, 0] } })
  const askew: XYZ = [0.6, 0, 0.8]
  const solids = (radius: number): (Solid | Sensor)[] => [
    floor(-600, -600, 600, 600),
    solid('room', wall([...box(-590, -590, 590, 590), [-590, -590]], 5, 0, 90)),
    sensor('mud', { is: 'floor', z: 0, outline: box(-560, 300, -260, 560) }, { brake: 0.1, spinBrake: 0.02 }),
    // A ball lies on the whole rim of a hole, or fills a tube.
    solid('hole', ring([0, 500], 14)),
    solid('round hole that turns', ring([100, 500], 14), turn(130, 500)),
    solid('tube', ring([200, 500], R + 3.005, { top: 60 })),
    solid('bumper', post(450, 450, radius), { kick: { speed: 3, above: 0.1 } }),
    // Crates meet a curve from the inside and from the outside, and a post, a bar, and a curve that turn.
    solid('basin', ring([-400, 0], 90)),
    pushed('crate in the basin', [-400, 0], box(-12, -8, 12, 8), { mass: 2 }),
    pushed('crate beside it', [-250, 0], box(-20, -20, 20, 20), { mass: 2, brake: 0.1 }),
    solid('wheel', [post(60, 0, 10), wall([[-60, -20], [-60, 20]], 4), ring([0, 60], 25)], turn(0, 0)), // prettier-ignore
    pushed('crate at the wheel', [110, 0], [[-15, -10], [15, -10], [0, 15]], { mass: 0.5, brake: 0.02 }), // prettier-ignore
    // It presses a ball against the wall until it lets go.
    solid('claw', wall([[400, -100], [400, -60]], 10), { motion: { is: 'carried', at: [400, -80, 0] } }), // prettier-ignore
    solid('strict claw', wall([[400, -200], [400, -160]], 10), { motion: { is: 'carried', at: [400, -180, 0], letsGo: false } }), // prettier-ignore
    // Sensors that move, solids that move along no axis of the world.
    sensor('radar', wall([[-100, -400], [100, -400]], 2), { motion: { is: 'turn', at: [0, -400, 0] } }), // prettier-ignore
    sensor('scanner', wall([[-150, -450], [-150, -350]], 2), { motion: { is: 'slide', along: [1, 0, 0] } }), // prettier-ignore
    solid('tilted disc', wall([[380, -400], [420, -400]], 6), { motion: { is: 'turn', at: [400, -400, 20], axis: askew } }), // prettier-ignore
    solid('tilted lift', wall([[450, -500], [500, -500]], 6), { motion: { is: 'slide', along: askew } }), // prettier-ignore
    solid('tilted flap', wall([[300, -500], [350, -500]], 4), { motion: { is: 'hinge', at: [300, -500, 20], axis: askew, tipMass: 0.3 } }), // prettier-ignore
    // New in the changed table.
    ...(radius > 30 ? [solid('new wheel', wall([[-60, -500], [60, -500]], 5), turn(0, -500)), flipper('new bat', -200, -500, 1)] : []), // prettier-ignore
  ]
  const open = (radius: number): World => {
    const world = listen(createWorld({ gravity: [0, 0, -9.81], crowds }))
    for (const one of solids(radius)) world.put(one)
    world.force = ({ tag, vx, y }) => (tag === 'in the wind' ? [y / 100 - vx, 1, 0] : null)
    return world
  }
  let world = open(30)
  world.ballBounce = 0.7
  world.ballGrip = 0.2
  const add = (x: number, y: number, z = R, more: Partial<NewBall> = {}): number => world.add({ at: [x, y, z], ...more })
  add(-500, 350, R, { velocity: [0.6, 0.5, 0], spin: [0, 0, 3000] })
  add(0, 500, 32)
  add(100, 500, 32, { grip: 0.6 })
  add(200, 500, 40, { velocity: [0.3, 0.2, 0] })
  add(350, 440, R, { velocity: [2, 0.1, 0] })
  add(-400, 50, R, { velocity: [1.5, 1, 0], radius: 10 })
  add(0, 60, R, { velocity: [0.5, 0, 0] })
  add(570, -80)
  add(570, -180)
  // Balls of rubber and of ice, over the sensors and against what is tilted.
  const rubber = add(-60, -340, R, { velocity: [0.4, -1, 0], bounce: 0.6, grip: 0.4 })
  add(-60, -300, R, { velocity: [0.4, -2.5, 0], bounce: 0.8, grip: 0.5 })
  add(-30, -480, R, { velocity: [0.1, 1.2, 0], bounce: 0.9, grip: 0.7, mass: 0.5 })
  add(400, -340, R, { velocity: [0, -1, 0], grip: 0.3 })
  add(480, -450, R, { velocity: [0, -0.8, 0] })
  add(330, -450, R, { velocity: [0, -1, 0] })
  const lost = add(0, -170, R, { velocity: [0, -0.5, 0] })
  add(-300, -400, R, { tag: 'in the wind', gravity: [0, 0, -9] })
  const [one, other] = [add(200, -300, R, { ignores: ['twin'] }), add(210, -300, R, { tag: 'twin', velocity: [0.2, 0, 0] })]
  const road = [lineOf({ is: 'road', path: [[0, 0, 0], [90, 200, 40], [300, 210, 70]], width: 40, side: 10 }), lineOf({ is: 'road', at: [0, 0, 0], angle: 20, slope: 25, width: 40, side: 10, pieces: [{ go: 50 }, { up: 30, radius: 60 }] })] // prettier-ignore
  look(told(world), road)
  for (let step = 0; step < 720; step++) {
    if (step === 100) world.drag = 0.3
    if (step === 6) world.change(one, { ignores: [] })
    if (step === 90) world.change(rubber, { mass: 2, bounce: 0.7, grip: 0.3 })
    if (step === 300) world.remove(lost)
    if (step % 90 === 0) world.push('crate in the basin', [1.5, 1, 0])
    if (step < 200) world.pull('crate beside it', [-4, 1, 0])
    if (step === 200 || step === 240) world.switch('crate beside it', step === 240)
    if (step === 220) world.jump('crate beside it', { at: [-200, 200], angle: 0 })
    if (step === 360) {
      const changed = open(35)
      changed.load(JSON.parse(JSON.stringify(world.save())), { solidsMayDiffer: true })
      world = changed
    }
    world.aim('wheel', world.moved('wheel') + 1.5)
    world.aim('round hole that turns', world.moved('round hole that turns') + 0.4)
    for (const [claw, y] of [['claw', -80], ['strict claw', -180]] as const) world.carry(claw, { at: [Math.min(world.where(claw).at[0] + 1.5, 580), y], angle: 0 }) // prettier-ignore
    world.aim('radar', world.moved('radar') + 2)
    world.aim('scanner', (step % 240 < 120 ? step % 120 : 120 - (step % 120)) * 2)
    world.aim('tilted disc', world.moved('tilted disc') + 1)
    world.aim('tilted lift', step % 200 < 100 ? step % 100 : 100 - (step % 100))
    if (step > 360) world.aim('new wheel', world.moved('new wheel') + 1)
    world.step()
    look(told(world), world.events, world.touching(other), world.fit([575, 0, 40], 15, 5), world.blocked('strict claw'))
  }
}

/** Gates that jam balls against a post until it is gone, gaps that are a hair too narrow, rails and a bowl of many solids, and many presses in one step. */
function tightPlaces(look: Look): void {
  const posts = ['post 0', 'post 1']
  const gates = ['gate 0', 'gate 1']
  const line = (x0: number, y0: number, x1: number, y1: number, half = 4): Shape => wall([[x0, y0], [x1, y1]], half) // prettier-ignore
  const open = (): World => {
    const world = listen(createWorld({ gravity: [0, -8.4, -5] }))
    world.put({ ...floor(-900, -900, 900, 900), grip: 0.8 })
    // A gate that leans 80 degrees over one ball, and one that leans 50 degrees over three.
    for (const [i, lean] of [80, 50].entries()) {
      const y = 300 * i
      const at = (along: number): XY => [along * sin(lean) - 17.6 * cos(lean), y + along * cos(lean) + 17.6 * sin(lean)]
      world.put(solid(gates[i]!, wall([at(-30), at(80)], 4), { grip: 0.9, motion: { is: 'slide', along: [1, 0, 0] } })) // prettier-ignore
      world.put(solid(`rail ${i}`, line(-200, y - 17.5, 600, y - 17.5), { grip: 0.9 }))
      world.put(solid(posts[i]!, line(36 + 54 * i, y - 8, 36 + 54 * i, y + 40)))
    }
    // 26.99 mm wide, for a ball of 27 mm, on which a heavy one lies. A chute keeps both above it.
    world.put(solid('gap', [line(-600, -200, -517.495, -200), line(-482.505, -200, -400, -200)]))
    world.put(solid('chute', [line(-516, 200, -516, -185, 2), line(-484, -185, -484, 200, 2)]))
    for (let i = 0; i < 40; i++) {
      world.put(solid(`plank ${i}`, line(-600 + 5 * i, -400, -595 + 5 * i, -400, i % 2 ? 2 : 2.001)))
      world.put(solid(`arc ${i}`, { is: 'arc', at: [-200, -500], radius: 60, start: 200 + 4 * i, sweep: 4, thick: 4, bottom: 0, top: 40 })) // prettier-ignore
    }
    world.put(flipper('bat', 200, -500, 1))
    return world
  }
  let world = open()
  world.drag = 0.02
  for (const [x, y] of [[0, 0], [0, 300], [27.02, 300], [54.04, 300], [230, -470]] as const) world.add({ at: [x, y, R], grip: 0.9 }) // prettier-ignore
  world.add({ at: [-500, -199.5, R], mass: 0.05 })
  world.add({ at: [-500, -170, R], mass: 2 })
  world.add({ at: [-590, -384.4, R], velocity: [0.05, 0, 0] })
  world.add({ at: [-210, -540, R] })
  look(told(world))
  for (let step = 0; step < 720; step++) {
    if (step === 100) for (const id of posts) world.remove(id)
    if (step === 360) {
      const next = open()
      for (const id of posts) next.remove(id)
      next.load(JSON.parse(JSON.stringify(world.save())))
      world = next
    }
    if (step % 80 === 40) world.wake()
    if (step % 120 === 119 && world.isFree([230, -440, R], R)) world.place(5, { at: [230, -440, R] })
    for (const id of gates) world.aim(id, world.moved(id) + 0.3)
    // Some of them fall on one moment with those of the next step.
    if (step % 60 < 8) for (let i = 0; i < 7; i++) world.power('bat', i % 2 === 0, (i + (step % 5) / 5) / 1700)
    world.step()
    look(told(world), ...gates.map((id) => world.blocked(id)))
  }
}

/** So few contacts for a step that balls wait, and that whole steps give up. And errors of the game and of the engine, some of them in the middle of a step. */
function endEarly(look: Look): void {
  // The interface hides the solver, and only with a lower limit does a small scene reach it.
  const solverOf = (world: World): SolverWorld => (world as unknown as { solver: SolverWorld }).solver
  let isAngry = false
  const decide = (): Answer => {
    if (isAngry) throw new Error('the game is angry')
    return 0.8
  }
  const open = (): World => {
    const world = listen(createWorld({ gravity: [0, -4, -9] }))
    world.put({ ...floor(), grip: 0.6 })
    world.put({ ...flipper('bat', -60, 0, 1, { tipMass: 1 }), grip: 0.6 })
    world.put({ ...flipper('other', 90, 0, -1), grip: 0.6 })
    world.put({ ...solid('box', wall([...box(-70, -40, 100, 76), [-70, -40]])), grip: 0.6, decide }) // prettier-ignore
    return world
  }
  const errorOf = (call: () => unknown): string => {
    try {
      call()
      return ''
    } catch (error) {
      return String(error)
    }
  }
  let world = open()
  for (const x of [-30, 0, 30, 60]) world.add({ at: [x, 50, R] })
  look(told(world))
  const at = ({ x, y, z }: Ball): XYZ => [x, y, z]
  let [gaveUp, stopped] = [0, 0]
  for (let step = 0; step < 720; step++) {
    if (step % 12 === 0) for (const id of ['bat', 'other']) world.power(id, step % 24 === 0, step / 1e6)
    // Most steps have room for a few contacts, and some for none. A save holds the limit, and none with another one can be loaded.
    const [solver, save] = [solverOf(world), world.save()]
    const { maxEvents, stepsGivenUp } = solver
    solver.maxEvents = step % 10 === 0 ? 0 : 1 + (step % 3)
    isAngry = step % 4 === 0
    const error = errorOf(() => world.step())
    solver.maxEvents = maxEvents
    gaveUp += solver.stepsGivenUp - stepsGivenUp
    const errors = [error, errorOf(() => world.add({ at: at(world.balls[step % 4]!) })), errorOf(() => world.load({ ...save, behavior: step }))] // prettier-ignore
    if (error) {
      stopped++
      world = open()
      world.load(save)
    }
    look(told(world), errors)
  }
  if (gaveUp < 20 || stopped < 20) throw new Error(`Only ${gaveUp} steps gave up, and only ${stopped} errors came.`)
}

/** In 2D, on two layers. A ball on a flipper goes to the other layer and back. */
function layers(look: Look): void {
  const open = (): World2D => {
    const world = listen(createWorld({ gravity: [0, -3] }))
    const like = { bounce: 0.6, grip: 0.3 }
    const line = (path: XY[], thick = 8): Shape2D => ({ is: 'wall', path, thick })
    world.put({ id: 'room', shapes: [line([...box(-200, 0, 200, 400), [-200, 0]])], ...like })
    world.put({ id: 'bat', shapes: [line([[-80, 60], [20, 60]])], motion: { is: 'hinge', at: [-80, 60], stops: [-20, 30], tipSpeed: { up: 4 } }, ...like }) // prettier-ignore
    world.put({ id: 'rock', layer: 0, shapes: [{ is: 'block', corners: [[60, 150], [120, 150], [90, 190]], round: 5 }], ...like }) // prettier-ignore
    world.put({ id: 'arch', layer: 1, shapes: [{ is: 'arc', at: [90, 170], radius: 60, start: 0, sweep: 200, thick: 6 }], kick: 1.5, ...like }) // prettier-ignore
    world.put({ id: 'crate', shapes: [{ is: 'block', corners: box(-160, 200, -120, 230), round: 3 }], motion: { is: 'pushed', at: [-140, 215], mass: 2, within: box(-190, 5, 190, 390) }, ...like }) // prettier-ignore
    // It is filled, and a ball is inside of it on its way through.
    world.put({ id: 'fog', layer: 0, shapes: [{ is: 'block', corners: box(-100, 140, 0, 270), round: 2 }], decide: () => 'pass', ...like }) // prettier-ignore
    world.put({ id: 'eye', sensor: true, shapes: [line([[-190, 120], [190, 120]])] }) // prettier-ignore
    world.force = ({ layer, vy }) => (layer === 1 ? [0.5, -vy] : null)
    return world
  }
  let world = open()
  world.drag = 0.05
  world.ballBounce = 0.8
  world.ballGrip = 0.1
  for (const [i, x] of [-60, -20, 40, 90, 150].entries()) world.add({ at: [x, 300 + i], layer: i % 2, velocity: [0.2 * i, 0], spin: 500 * i }) // prettier-ignore
  look(told(world))
  for (let step = 0; step < 960; step++) {
    if (step === 480) world = reopened(world, open())
    if (step % 80 === 0) world.power('bat', step % 160 === 80, 0.0021)
    const [{ id: first }] = world.balls as [Ball2D]
    if (step % 160 === 20 || step % 160 === 50) world.hold(first, step % 160 === 20)
    if (step % 160 === 60 && world.isFree([-180, 370], R)) world.place(first, { at: [-180, 370], velocity: [1, 0], spin: 90 })
    if (step === 600 || step === 640) world.switch('crate', step === 640)
    if (step === 620) world.jump('crate', { at: [150, 340], angle: 0 })
    world.pull('crate', [Math.floor(step / 100) % 2 ? 3 : -3, 1])
    if (step % 7 === 0)
      for (const { id, x, y, radius, layer } of world.balls)
        if ((id + step) % 5 === 0 && world.isFree([x, y], radius, { layer: 1 - layer, ball: id })) world.change(id, { layer: 1 - layer }) // prettier-ignore
    world.step()
    look(
      told(world),
      world.events,
      world.where('crate'),
      world.fit([190, 100], 15, 5),
      world.touching(first),
      world.blocked('crate'),
      world.room([90, 140 + (step % 60)], 5),
    )
  }
}

/** Many kinds of solids and calls at random. One of two worlds goes on from a save again and again, and must stay the same as the other. */
const random =
  (seed: number) =>
  (look: Look): void => {
    const worlds = [listen(createWorld()), listen(createWorld())]
    const see = (): void => look(...worlds.map(told))
    const isWhole = randomGame(seed, worlds, (step) => {
      see()
      if (step % 50 === 25) worlds[1] = reopened(worlds[1]!, createWorld())
    })
    see()
    if (!isWhole) throw new Error('A step ended with an error.')
  }

function smallTable(look: Look): void {
  let world = listen(small())
  look(told(world))
  for (const from of [0, 1200]) {
    let first: unknown
    play(world, from, from + 1200, () => look(first, told(world)), () => (first = told(world))) // prettier-ignore
    world = reopened(world, createWorld())
  }
}

const seeds = (count: number): number[] => Array.from({ length: count }, (_, i) => i + 1)
export const SCENES: Readonly<Record<string, (look: Look) => void>> = {
  'small table': smallTable,
  'large table with pictures': drawn(false),
  'large table in 2D with pictures': drawn(true),
  'pile in 2D on a flipper': pile2D,
  'pile that falls': pile(falls(150), 300),
  'pile under a lid': pile(pressed(80, 600), 640),
  'pile that two flippers shake': pile(shaken(80), 600),
  'balls of three sizes that fall into a box': pile(drops(1, [8, 13.5, 20]), 2400),
  'rare things': rareThings,
  'two layers in 2D': layers,
  'tight places': tightPlaces,
  'steps that end early': endEarly,
  ...Object.fromEntries(seeds(6).map((seed) => [`jam ${seed}`, jam(seed)])),
  // In game 18, the solids leave no room for a ball.
  ...Object.fromEntries(
    seeds(31)
      .filter((seed) => seed !== 18)
      .map((seed) => [`random game ${seed}`, random(seed)]),
  ),
}

/** One scene. Its marks hold what listen() has heard, too. */
export function playOne(scene: (look: Look) => void): Played {
  const marks: number[] = []
  heard = 0
  try {
    scene((...seen) => marks.push(mark(0x811c9dc5, [heard, seen]) >>> 0))
    return { marks }
  } catch (error) {
    return { marks, error: String(error) }
  }
}

export const playAll = (): Record<string, Played> =>
  Object.fromEntries(Object.entries(SCENES).map(([name, scene]) => [name, playOne(scene)]))
