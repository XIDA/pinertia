// The debug drawing lies exactly on the picture, on each table and also between two steps, and its button goes through its three views.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Box3, InstancedMesh, Matrix4, Mesh, SphereGeometry, Vector3, type InstancedBufferGeometry, type InterleavedBufferAttribute, type Material, type Object3D } from 'three'
import { demoButton, body, byId, Fake, fire, pageWith, wait } from './fake-page.ts'

const style = { getPropertyValue: () => '#1457d9' }
Object.assign(globalThis, { getComputedStyle: () => style })
Object.assign(document.documentElement, { dataset: {} })
const { Debug } = await import('../src/table/debug.ts')
const { LINES } = await import('../src/table/stage.ts')
const { DebugSwitch } = await import('../src/table/debug-switch.ts')
const { shotStation } = await import('../src/table/shot-station.ts')
const { codeStation } = await import('../src/table/code-station.ts')
const { tapeStation } = await import('../src/table/tape-station.ts')
const { wallStation } = await import('../src/table/wall-station.ts')
const { loopStation } = await import('../src/table/loop-station.ts')
const { crowdStation } = await import('../src/table/crowd-station.ts')
const { flatStation } = await import('../src/table/flat-station.ts')
const { HeroView } = await import('../src/table/hero-view.ts')
const { layoutAt } = await import('./play-hero.ts')
const { LoopTable } = await import('../src/table/loop.ts')
const { Tape } = await import('../src/table/tape.ts')
type Page = import('../src/table/page.ts').Page
type Game = import('../src/table/page.ts').Game
type Station = import('../src/table/page.ts').Station
type Stage = import('../src/table/stage.ts').Stage

const stage = { size: { width: 800, height: 600 } } as Stage
const place = new Vector3()
/** The places of these kinds in the list of the looks. */
const [STILL, MOVING, BALL, HELD] = [0, 1, 5, 6] as const

/** The middle of each ball in the picture, as the group of the lines sees it. */
function ballsOf({ group }: Game): Vector3[] {
  const found: Vector3[] = []
  group.updateWorldMatrix(true, true)
  const add = (at: Vector3): void => {
    const mine = group.worldToLocal(at.clone())
    if (!found.some((one) => one.distanceTo(mine) < 1e-6)) found.push(mine)
  }
  group.traverse((one) => {
    if (!(one instanceof Mesh) || !(one.geometry instanceof SphereGeometry)) return
    for (let up: typeof one.parent = one; up && up !== group; up = up.parent) if (!up.visible) return
    if (one instanceof InstancedMesh) {
      const matrix = new Matrix4()
      for (let i = 0; i < one.count; i++) {
        one.getMatrixAt(i, matrix)
        add(place.setFromMatrixPosition(matrix.premultiply(one.matrixWorld)))
      }
    } else add(one.getWorldPosition(place))
  })
  return found
}

/** Where the lines of these kinds begin, as the group sees them. */
function startsOf({ group }: Game, ...kinds: number[]): Vector3[] {
  // First the edges of the lines, and then the lines.
  const [edges, { geometry, scale }] = group.children.filter((one) => one instanceof Mesh && 'instanceCount' in one.geometry) as [Mesh, Mesh<InstancedBufferGeometry>]
  assert.deepEqual([edges.geometry, edges.scale], [geometry, scale])
  const { array } = (geometry.getAttribute('from') as InterleavedBufferAttribute).data
  return Array.from({ length: geometry.instanceCount }, (_, i) => i * 8).filter((at) => kinds.includes(array[at + 3]!)).map((at) => new Vector3().fromArray(array, at).multiply(scale))
}

/** The middle of each ball in the lines: of its first circle. In 3D, two more circles follow, and in 2D, one line. */
function linesOf(game: Game): Vector3[] {
  const starts = startsOf(game, BALL, HELD)
  const each = game.is2D ? 25 : 72
  assert.equal(starts.length % each, 0)
  return Array.from({ length: starts.length / each }, (_, ball) => {
    const middle = new Vector3()
    for (const at of starts.slice(ball * each, ball * each + 24)) middle.add(at)
    return middle.divideScalar(24)
  })
}

/** The first screen, which plays by itself. */
function heroStation({ stage }: Page): Station {
  const view = new HeroView(stage, layoutAt(1440, 900), () => {})
  const part = { element: document.body, group: view.group, isAwake: true, go: (seconds: number) => view.go(seconds), show: (seconds: number) => view.show(seconds) }
  return { part, main: document.body, game: () => ({ from: view.play, group: view.group }), corner: () => ({ x: 0, y: 0, pixels: 1 }), next() {} }
}

const tape = new Tape()
tape.play()
const playTape = (page: Page): Station => tapeStation(page, tape)
/** From this height, the ball gets around. */
const roll = (page: Page): Station => ((byId('loop-slider').value = '209'), loopStation(page, new LoopTable()))
for (const [name, make, least] of [
  ['shot', shotStation, 100],
  ['wall', wallStation, 50],
  ['tape', playTape, 100],
  ['loop', roll, 100],
  ['balls', crowdStation, 1000],
  ['code', codeStation, 100],
  ['flat', flatStation, 100],
  ['hero', heroStation, 100],
] as const)
  test(`the lines of a ball lie on the ball, also between two steps: ${name}`, () => {
    const { station } = pageWith(make)
    const debug = new Debug(stage)
    let [seen, worst] = [0, 0]
    station.next()
    for (let frame = 0; frame < 300; frame++) {
      if (!station.part.isAwake) station.next()
      // No frame falls on a step.
      wait(17.3, 17.3)
      const game = station.game()
      debug.draw(game)
      const [balls, lines] = [ballsOf(game), linesOf(game)]
      assert.equal(lines.length, balls.length, 'each ball has its lines')
      for (const line of lines) {
        const off = Math.min(...balls.map((ball) => ball.distanceTo(line)))
        worst = Math.max(worst, off)
        seen++
      }
    }
    console.log(`${name}: ${seen} times, at most ${worst.toFixed(4)} mm beside it`)
    assert.ok(seen >= least, `only ${seen} times`)
    assert.ok(worst < 0.1, `${worst} mm`)
  })

/** The room that all of it takes, as the group sees it. */
const roomOf = (group: Object3D, ...parts: Object3D[]): Box3 => {
  group.updateWorldMatrix(true, true)
  const room = new Box3()
  for (const one of parts) room.expandByObject(one, true)
  return room.applyMatrix4(group.matrixWorld.clone().invert())
}
const isNear = (a: Box3, b: Box3, most: number, what: string): void => {
  for (const [one, other] of [[a.min, b.min], [a.max, b.max]] as const) assert.ok(one.distanceTo(other) < most, `${what}: ${JSON.stringify([a, b])}`)
}

test('the lines of a flipper lie on the flipper while it goes up', () => {
  const { station } = pageWith(shotStation)
  const debug = new Debug(stage)
  // Other numbers make another one, so ask for it each time.
  const view = station.part as unknown as { flipper: Object3D }
  const seen = new Set<number>()
  station.next()
  for (let frame = 0; frame < 120; frame++) {
    wait(17.3, 17.3)
    const game = station.game()
    debug.draw(game)
    const [lines, picture] = [new Box3().setFromPoints(startsOf(game, MOVING)), roomOf(game.group, view.flipper)]
    isNear(lines, picture, 0.6, `frame ${frame}`)
    seen.add(Math.round(lines.max.y))
  }
  assert.ok(seen.size > 2, 'it has moved')
})

test('while the table sinks or stands up, its lines go with it', () => {
  const { station } = pageWith(flatStation)
  const debug = new Debug(stage)
  const view = station.part as unknown as { solids: Object3D; turn(is2D: boolean, isDone: boolean): void }
  const heights = new Set<number>()
  for (const is2D of [true, false, true]) {
    view.turn(is2D, false)
    for (let frame = 0; frame < 80; frame++) {
      station.part.go(1 / 60)
      station.part.show(1 / 60)
      const game = station.game()
      debug.draw(game)
      const lines = new Box3().setFromPoints(startsOf(game, STILL))
      isNear(lines, roomOf(game.group, view.solids), 0.6, `${is2D ? '2D' : '3D'}, frame ${frame}`)
      heights.add(Math.round(lines.max.z))
    }
  }
  assert.ok(heights.size > 15, 'it takes a while')
})

test('the path of the ball in the loop lies above the lines', () => {
  const { station } = pageWith(roll)
  const debug = new Debug(stage)
  const game = station.game()
  debug.draw(game)
  const all: Mesh[] = []
  game.group.traverse((one) => one instanceof Mesh && one.layers.isEnabled(LINES) && all.push(one))
  const [lines, paths] = [all.filter(({ geometry }) => 'instanceCount' in geometry), all.filter(({ geometry }) => !('instanceCount' in geometry))]
  assert.ok(lines.length === 2 && paths.length > 0)
  // Three.js draws what is transparent after everything else, and in this order.
  for (const { renderOrder, material } of paths) assert.ok((material as Material).transparent && lines.every((line) => line.renderOrder < renderOrder))
})

test('no line crosses out the words around a table: walls that nobody sees have none', () => {
  for (const [name, make] of [['tape', playTape], ['loop', roll], ['balls', crowdStation]] as const) {
    const { station } = pageWith(make)
    const debug = new Debug(stage)
    station.next()
    wait(500)
    const game = station.game()
    debug.draw(game)
    const [lines, picture] = [new Box3().setFromPoints(startsOf(game, STILL)), roomOf(game.group, ...game.group.children.filter((one) => !(one instanceof Mesh && 'instanceCount' in one.geometry)))]
    assert.ok(lines.max.z < picture.max.z + 1 && lines.max.y < picture.max.y + 1, `${name}: ${JSON.stringify([lines, picture])}`)
  }
})

test('the button goes from the table to both, to only the lines, and back, and says so', async () => {
  const calls: unknown[] = []
  const seen = { ...stage, see: (...what: unknown[]) => calls.push(what) } as unknown as Stage
  const made = new DebugSwitch(seen, { redraw: () => calls.push('drawn') } as never, () => undefined)
  for (let i = 0; i < 2; i++) byId('debug-note').append(new Fake())
  const [text, signs] = byId('debug-note').children as unknown as [{ textContent: string }, { hidden: boolean }]
  for (const [view, tables, lines] of [['both', true, true], ['lines', false, true], ['table', true, false], ['both', true, true]] as const) {
    calls.length = 0
    fire(demoButton('debug'), 'pointerdown')
    fire(demoButton('debug'), 'click')
    await new Promise((ok) => setTimeout(ok, 20))
    assert.equal(made.view, view)
    assert.deepEqual(calls, [[tables, lines], 'drawn'])
    assert.equal(document.documentElement.dataset['view'], view)
    assert.match(text.textContent, /^Debug drawing: /)
    assert.equal((demoButton('debug') as unknown as { title: string }).title, text.textContent)
    assert.equal(signs.hidden, view === 'table')
    // The button of another demo says the same, and goes on from there.
    assert.equal((demoButton('debug', 1) as unknown as { title: string }).title, text.textContent)
  }
  fire(demoButton('debug', 1), 'click')
  await new Promise((ok) => setTimeout(ok, 20))
  assert.equal(made.view, 'lines')
  // The button itself changes the note, and does not empty it before.
  fire(demoButton('debug'), 'pointerdown')
  assert.notEqual(text.textContent, '')
  for (const key of ['Enter', ' ']) fire(demoButton('debug'), 'keydown', { key })
  assert.notEqual(text.textContent, '')
  for (const [where, type, key] of [[body, 'keydown', ' '], [body, 'pointerdown', ''], [body, 'wheel', ''], [body, 'scroll', ''], [demoButton('debug'), 'keydown', 'Escape']] as const) {
    fire(demoButton('debug'), 'click')
    await new Promise((ok) => setTimeout(ok, 20))
    assert.notEqual(text.textContent, '')
    fire(where, type, { key })
    assert.equal(text.textContent, '', type)
  }
})

test('somebody goes on before the lines are there: they come, but not the note', async () => {
  // Another page, with a button that has not loaded anything yet.
  pageWith(flatStation)
  for (let i = 0; i < 2; i++) byId('debug-note').append(new Fake())
  const made = new DebugSwitch({ ...stage, see() {} } as unknown as Stage, { redraw() {} } as never, () => undefined)
  fire(demoButton('debug'), 'click')
  fire(body, 'keydown', { key: 'Escape' })
  await new Promise((ok) => setTimeout(ok, 50))
  assert.equal(made.view, 'both')
  assert.match((demoButton('debug') as unknown as { title: string }).title, /its lines$/)
  assert.equal(byId('debug-note').children[0]!.textContent, '')
})
