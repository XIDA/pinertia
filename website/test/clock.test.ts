// The press that a visitor sees counted is the real time between the two touches, whatever the frames do. It plays here with a clock of its own.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { Clock } from '../src/table/clock.ts'
import { ShotTable } from '../src/table/shot.ts'
import { ShotView } from '../src/table/shot-view.ts'
import type { Stage } from '../src/table/stage.ts'
import { chanceOf } from './play-hero.ts'

/** Just enough of a page: a table that is always on the screen, and frames that come when the test says so. */
let frames: ((now: number) => void)[] = []
const paint = [{}, {}, {}]
const stage = { ball: {}, stripe: {}, paints: { ink: paint, coral: paint, rail: paint }, level: 0, simplest: 1, setLevel() {}, draw() {} } as unknown as Stage
const hidden = {} as Element
const element = { querySelector: () => null } as unknown as HTMLElement
Object.assign(globalThis, {
  document: { hidden: false, addEventListener() {} },
  addEventListener() {},
  requestAnimationFrame: (frame: (now: number) => void) => frames.push(frame),
  IntersectionObserver: class {
    private readonly tell: (entries: object[]) => void
    constructor(tell: (entries: object[]) => void) {
      this.tell = tell
    }
    observe(target: object): void {
      this.tell([{ target, isIntersecting: target !== hidden }])
    }
  },
})
const draw = (now: number): void => {
  const all = frames
  frames = []
  for (const frame of all) frame(now)
}
const at = (timeStamp: number): Event => ({ timeStamp }) as Event

for (const [name, isMoving] of [['a page that rests', false], ['a page that moves already', true]] as const)
  test(`${name}: the moment of a press is the exact time since the ball started`, () => {
    const chance = chanceOf(7)
    for (let round = 0; round < 12; round++) {
      frames = []
      const clock = new Clock(stage)
      const shot = new ShotView(stage, element, true)
      clock.add(shot)
      let now = 1000 * chance()
      const next = (): void => draw((now += 8 + 25 * chance()))
      for (let i = 0; i < 5; i++) next()
      if (isMoving) {
        shot.replay(1)
        clock.wake()
        for (let i = 0; i < 7; i++) next()
      }
      const start = now + 6 * chance()
      if (isMoving) assert.equal(frames.length, 1, 'the clock runs')
      shot.start(clock.since(at(start)))
      const press = start + 950 + 100 * chance()
      while (now < press - 30) next()
      // The browser tells of a press between two frames, or only after the next one.
      if (round % 2 === 0) draw((now = press + 3))
      const moment = shot.flip(clock.since(at(press)))
      assert.ok(Math.abs(moment - (press - start) / 1000) < 1e-9, `it counts ${moment * 1000} ms, and it was ${press - start} ms`)
      // The flipper that one sees knows this moment, too: the ball flies where the line says.
      const [way, own] = [new ShotTable().shot(moment).way, shot['seen'].world]
      while (shot.time! < moment + 0.05) shot.go(1 / STEPS_PER_SECOND)
      const { x, y } = own.balls[0]!
      assert.ok(way.some(([a, b]) => Math.hypot(a - x, b - y) < 0.01), 'the ball is on its line')
    }
  })

test('when the browser tells late of the start, the ball does not jump with the press', () => {
  frames = []
  const clock = new Clock(stage)
  const shot = new ShotView(stage, element, true)
  clock.add(shot)
  shot.replay(1)
  clock.wake()
  let now = 0
  while (now < 100) draw((now += 16))
  shot.start(clock.since(at(now - 40)))
  while (now < 1100) draw((now += 16))
  const place = (): readonly number[] => shot['play'].ball(shot['seen'].ball)!.at
  const before = place()
  shot.flip(clock.since(at(now)))
  assert.ok(Math.hypot(...place().map((one, i) => one - before[i]!)) < 0.01, `from ${before} to ${place()}`)
})

test('a table goes on while one sees only its buttons, and rests when both are off the screen', () => {
  for (const [area, isRunning] of [[element, true], [undefined, false]] as const) {
    frames = []
    const clock = new Clock(stage)
    let seconds = 0
    clock.add({ element: hidden as HTMLElement, isAwake: true, go: (more) => (seconds += more), show() {} }, area)
    clock.wake()
    for (let now = 0; now <= 480; now += 16) draw(now)
    assert.equal(seconds.toFixed(3), isRunning ? '0.480' : '0.000')
  }
})

test('a table is drawn as it stands from its first picture on, also before the browser says that it is on the screen', () => {
  frames = []
  const shown: string[] = []
  const pictures: string[] = []
  const clock = new Clock({ ...stage, draw: () => pictures.push(shown.join(' ')) } as unknown as Stage)
  const part = (name: string) => ({ element: hidden as HTMLElement, isAwake: false, go() {}, show: () => void shown.push(name) })
  clock.add(part('first'))
  clock.wake()
  draw(16)
  assert.deepEqual(pictures, ['first'])
  // Another size builds the first table again, and nobody has shown that one yet.
  clock.add(part('second'))
  shown.length = 0
  clock.redraw()
  assert.equal(pictures.at(-1), 'first second')
})

test('when the page stands still, the ball waits, too, and the station can tell it from the two times', () => {
  frames = []
  const clock = new Clock(stage)
  const shot = new ShotView(stage, element, true)
  clock.add(shot)
  shot.start(clock.since(at(0)))
  let now = 0
  while (now < 500) draw((now += 16))
  draw((now += 460))
  const moment = shot.flip(clock.since(at(now + 10)))
  assert.ok(Math.abs(moment - (now + 10 - 360) / 1000) < 1e-9, `${moment}`)
})

test('while nothing can be drawn, a press has a time, too, and the game goes on after that', () => {
  frames = []
  const clock = new Clock(stage)
  const shot = new ShotView(stage, element, true)
  clock.add(shot)
  clock.isOff = true
  assert.equal(clock.since(at(500)), 0)
  shot.start(clock.since(at(500)))
  shot.flip(clock.since(at(600)))
  clock.isOff = false
  clock.wake()
  for (let now = 1000; now < 1400; now += 16) draw(now)
  assert.ok(shot.time! > 0.3 && shot.time! < 0.5, `${shot.time}`)
})

test('a job that wakes the clock at its end gets another frame, and then everything rests', () => {
  frames = []
  const clock = new Clock(stage)
  let left = 0
  clock.add({ element, get isAwake() { return left > 0 }, go: (seconds) => (left -= seconds), show() {} })
  // The 1,000 balls: the job works them out, and then the table wants to show them.
  clock.work(() => {
    left = 0.1
    clock.wake()
    return true
  })
  let now = 0
  for (let i = 0; i < 20; i++) draw((now += 16))
  assert.ok(left <= 0, `${left} s are still to be shown`)
  assert.equal(frames.length, 0, 'the clock rests')
})
