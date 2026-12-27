// What hands do on the stations: press, hold, swipe, drag, and all of it at the same time.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Fake, body, byId, costs, fire, now, pageWith, wait } from './fake-page.ts'

// They ask for the page as soon as they are loaded, so it must be there first.
const { shotStation } = await import('../src/table/shot-station.ts')
const { codeStation } = await import('../src/table/code-station.ts')
const { tapeStation } = await import('../src/table/tape-station.ts')
const { wallStation } = await import('../src/table/wall-station.ts')
const { loopStation } = await import('../src/table/loop-station.ts')
const { crowdStation } = await import('../src/table/crowd-station.ts')
const { flatStation } = await import('../src/table/flat-station.ts')
const { LoopTable } = await import('../src/table/loop.ts')
const { Slider } = await import('../src/table/page.ts')
const { onKeys } = await import('../src/table/keys.ts')
const { Lead } = await import('../src/table/lead.ts')
const { Tape, LENGTH } = await import('../src/table/tape.ts')
const { firstGame, sayHit, sayTimes } = await import('../src/table/live.ts')
type Station = import('../src/table/page.ts').Station
type Page = import('../src/table/page.ts').Page
type ShotView = import('../src/table/shot-view.ts').ShotView

const said = (id: string): string => byId(id).textContent
/** Presses and lets go. */
const click = (id: string, details = {}): void => {
  fire(byId(id), 'pointerdown', details)
  fire(byId(id), 'pointerup', details)
  fire(byId(id), 'click', details)
}
/** The target was hit in what one sees now. */
function isHit({ part }: Station): boolean {
  while (part.isAwake) {
    wait(16)
    if ((part as ShotView)['glow'] > 0) return true
  }
  return false
}

test('a try is counted with its exact time, and the same shot plays again', () => {
  const { station } = pageWith(shotStation)
  click('shot-go')
  const start = now
  assert.equal(said('shot-go'), 'Flip!')
  wait(1020)
  // The slider would show 1,036.7 ms, and that is a miss.
  const press = 1.036749
  fire(byId('shot-go'), 'pointerdown', { at: start + press * 1000 })
  fire(byId('shot-go'), 'pointerup')
  assert.match(said('shot-result'), /^You pressed after 1,036\.7\u00a0ms\. That hits the target\./)
  assert.ok(isHit(station))
  wait(6000)
  assert.ok(!station.part.isAwake)
  station.next()
  assert.ok(isHit(station), 'it is the same shot, and not the one of the slider')
  assert.match(said('shot-result'), /1,036\.7\u00a0ms\. That hits/)
})

test('a try far outside of the slider is told, and then the show goes on', () => {
  const { station } = pageWith(shotStation)
  click('shot-go')
  const start = now
  wait(300)
  click('shot-go', { at: start + 320 })
  assert.match(said('shot-result'), /^You pressed after 320\.0\u00a0ms\. That is too early/)
  assert.equal(said('shot-press-value'), 'under 900.0\u00a0ms')
  wait(6000)
  station.next()
  assert.equal(said('shot-result'), 'A press after 1,036.0\u00a0ms misses the target.')
})

for (const pointerType of ['touch', 'pen'])
  test(`a swipe over the table is no press: ${pointerType}`, () => {
    const { station } = pageWith(shotStation)
    const table = byId('shot-table')
    fire(table, 'pointerdown', { pointerType })
    fire(table, 'pointercancel', { pointerType })
    assert.ok(!station.part.isAwake, 'a swipe rolls no ball')
    fire(table, 'pointerdown', { pointerType })
    assert.ok(!station.part.isAwake, 'it may still become a swipe')
    fire(table, 'pointerup', { pointerType })
    assert.ok(station.part.isAwake)
    const before = 'A press after 1,038.0\u00a0ms hits the target.'
    wait(330)
    fire(table, 'pointerdown', { pointerType })
    wait(30)
    fire(table, 'pointercancel', { pointerType })
    assert.equal(said('shot-result'), before)
    assert.equal(said('shot-go'), 'Roll your ball')
    assert.ok(!station.part.isAwake)
  })

/** A ball of the visitor rolls since so many ms. */
const roll = (ms: number): Station => {
  const { station } = pageWith(shotStation)
  click('shot-go')
  wait(ms)
  return station
}

test('only the hand that has flipped lets go', () => {
  const table = byId('shot-table')
  roll(1040)
  const own = byId('shot-table')
  assert.notEqual(own, table)
  fire(own, 'pointerdown', { pointerType: 'touch', pointerId: 1 })
  fire(own, 'pointerdown', { pointerType: 'touch', pointerId: 2 })
  fire(own, 'pointerup', { pointerType: 'touch', pointerId: 2 })
  fire(own, 'pointercancel', { pointerType: 'touch', pointerId: 1 })
  assert.doesNotMatch(said('shot-result'), /You pressed/, 'it was a swipe')

  roll(1040)
  const go = byId('shot-go')
  fire(go, 'keydown', { key: 'Enter' })
  fire(go, 'pointerleave')
  assert.doesNotMatch(said('shot-result'), /You pressed/, 'the key is still down')
  fire(go, 'keyup', { key: 'Enter' })
  assert.match(said('shot-result'), /^You pressed after 1,040\.0\u00a0ms/)
})

test('the show waits while somebody still holds the flipper of their shot', () => {
  const station = roll(1037)
  const table = byId('shot-table')
  fire(table, 'pointerdown')
  wait(6000)
  const before = said('shot-result')
  station.next()
  assert.equal(said('shot-result'), before)
  assert.ok(!station.part.isAwake)
  fire(table, 'pointerup')
  assert.match(said('shot-result'), /^You pressed after 1,040\.0\u00a0ms/)
})

test('two keys at the same time are one press, and the key that has rolled the ball may still be down', () => {
  const key = (station: Station, side: 'left' | 'right', on: boolean): void => station.press!(side, on, { type: on ? 'keydown' : 'keyup', timeStamp: now } as Event, side)
  const both = roll(1040)
  key(both, 'left', true)
  key(both, 'right', true)
  key(both, 'left', false)
  key(both, 'right', false)
  assert.match(said('shot-result'), /^You pressed after 1,040\.0\u00a0ms/)
  assert.equal(said('shot-go'), 'Roll your ball')

  const { station } = pageWith(shotStation)
  key(station, 'left', true)
  wait(1040)
  key(station, 'right', true)
  key(station, 'left', false)
  key(station, 'right', false)
  assert.match(said('shot-result'), /^You pressed after 1,040\.0\u00a0ms/)
})

test('a key that goes up late does not change what the slider says now', () => {
  const { station } = pageWith(shotStation)
  const press = (on: boolean, at = now): void => station.press!('right', on, { type: on ? 'keydown' : 'keyup', timeStamp: at } as Event)
  press(true)
  press(false)
  const start = now
  wait(1040)
  press(true, start + 1040)
  const slider = byId('shot-press')
  slider.value = '11000'
  fire(slider, 'input')
  press(false)
  assert.equal(slider.value, '11000')
  assert.doesNotMatch(said('shot-result'), /You pressed/)
})

test('while a ball of the visitor rolls, the page says nothing about the last one, and a stop ends the try', () => {
  const { station } = pageWith(shotStation)
  click('shot-go')
  assert.equal(said('shot-result'), 'The line still shows the last shot.')
  station.stop!()
  assert.equal(said('shot-go'), 'Roll your ball')
  assert.match(said('shot-result'), /1,038\.0\u00a0ms hits/)
  // Nobody presses, and the ball is gone.
  click('shot-go')
  wait(6000)
  assert.equal(said('shot-go'), 'Roll your ball')
  assert.equal(said('shot-result'), 'You did not press, so the ball is gone. Roll another one.')
})

test('a button that is held with the keyboard counts from the moment when it goes down', () => {
  pageWith(shotStation)
  const go = byId('shot-go')
  assert.ok(fire(go, 'keydown', { key: 'Enter' }).isPrevented, 'no click comes after it')
  fire(go, 'keyup', { key: 'Enter' })
  const start = now
  wait(1030)
  fire(go, 'keydown', { key: ' ', at: start + 1037 })
  fire(go, 'keydown', { key: ' ', at: start + 1060, repeat: true })
  fire(go, 'keyup', { key: ' ' })
  assert.match(said('shot-result'), /^You pressed after 1,037\.0\u00a0ms/)
})

test('one sees the flipper as long as the slider says, and what somebody has chosen stays', () => {
  const { station } = pageWith(codeStation)
  const longest = (): number => {
    const view = station.part as ShotView
    let most = 0
    view['flipper'].traverse((one) => {
      const places = (one as { geometry?: { attributes: { position?: { array: ArrayLike<number> } } } }).geometry?.attributes.position?.array
      for (let i = 0; places && i < places.length; i += 3) most = Math.max(most, places[i]!)
    })
    return most
  }
  const slider = byId('slide-length')
  for (const length of [60, 85]) {
    slider.value = String(length)
    fire(slider, 'input')
    wait(16)
    assert.ok(Math.abs(longest() - length - 6) < 0.5, `${length} mm: it ends at ${longest()}`)
  }
  assert.match(said('code-result'), /^The ball arrives \d+\u00a0mm to the (left|right) of the middle\.$/)
  station.next()
  assert.equal(slider.value, '85')
  const other = pageWith(codeStation).station
  click('code-table')
  other.next()
  assert.equal(byId('slide-length').value, '70', 'also after a click on the table')
})

test('the many shots give way to a newer one', () => {
  for (const act of [() => click('wall-go'), () => fire(byId('wall-slider'), 'input')]) {
    pageWith(wallStation)
    click('wall-many')
    act()
    wait(3000)
    assert.doesNotMatch(said('wall-result'), /balls/)
    assert.equal(byId('wall').dataset['many'], undefined)
  }
  const { station } = pageWith(wallStation)
  click('wall-many')
  station.next()
  wait(4000)
  assert.match(said('wall-result'), /^1,000 balls.* 1,000 hits, 0 through\. That was/, 'a round of the show waits for them')
  assert.ok(!station.part.isAwake, 'nothing is drawn while they only stay')
  assert.ok(station.part.stays! >= 5000, 'but the next round waits longer')
  station.next()
  assert.match(said('wall-result'), /^At \d+\u00a0m\/s, the wall stops the ball\. A look only at the end of each step would find it [\d,]+\u00a0mm behind the wall\.$/)
  assert.equal(byId('wall').dataset['many'], undefined)
})

test('a window of another width plays the many shots again', () => {
  for (const ms of [0, 1000, 4000]) {
    const { station } = pageWith(wallStation)
    click('wall-many')
    wait(ms)
    byId('wall-table').clientWidth = 500
    station.resize!()
    wait(4000)
    assert.match(said('wall-result'), /^1,000 balls.* 1,000 hits, 0 through/, `after ${ms} ms`)
    assert.equal(byId('wall').dataset['many'], '')
  }
})

test('a drag of a slider starts nothing while everything stands, and a hand on the controls keeps their values', async () => {
  for (const [make, id, value] of [[shotStation, 'shot-press', '10200'], [wallStation, 'wall-slider', '100'], [codeStation, 'slide-length', '80']] as const)
    for (const isStill of [true, false]) {
      const { station, page } = pageWith(make)
      page.isStill = isStill
      const slider = byId(id)
      fire(slider, 'pointerdown')
      slider.value = value
      fire(slider, 'input')
      fire(slider, 'pointerup')
      await new Promise((done) => setTimeout(done, 1))
      assert.equal(station.part.isAwake, !isStill, id)
    }
  for (const [make, id] of [[shotStation, 'shot'], [wallStation, 'wall'], [codeStation, 'code']] as const) {
    const { station } = pageWith(make)
    station.next()
    byId(id).found['.controls:hover, input:focus'] = new Fake()
    const slider = byId({ shot: 'shot-press', wall: 'wall-slider', code: 'slide-length' }[id])
    const { value } = slider
    station.next()
    assert.equal(slider.value, value, id)
  }
})

const played = new Tape()
played.play()
const known = played.known()
const tapePage = () => {
  played.return(known)
  const { station } = pageWith((page) => tapeStation(page, played))
  station.next()
  return station
}
const flip = (station: Station, on: boolean): void => station.press!('left', on, { type: on ? 'keydown' : 'keyup', timeStamp: now } as Event, 'KeyA')

test('a swipe over a flipper of the tape leaves the old game, but not if another hand has played, too', () => {
  const station = tapePage()
  const button = byId('tape-right')
  wait(1000)
  fire(button, 'pointerdown', { pointerType: 'touch' })
  wait(100)
  assert.ok(played.end < LENGTH)
  fire(button, 'pointercancel', { pointerType: 'touch' })
  assert.equal(played.end, LENGTH, 'the whole old game is there')

  flip(station, true)
  const from = played.now
  wait(400)
  fire(button, 'pointerdown', { pointerType: 'touch' })
  wait(100)
  fire(button, 'pointercancel', { pointerType: 'touch' })
  assert.ok(played.now > from + 100, 'the game of the other hand goes on')
  assert.ok(played.world.moved('left') > 0, 'and holds its flipper')
  flip(station, false)
  wait(200)
  assert.ok(played.world.moved('left') < 0)
})

test('on a page that stands still, the button of a flipper plays from the moment when a finger goes down', () => {
  played.return(known)
  const { station, page } = pageWith((page) => tapeStation(page, played))
  let asked: unknown
  Object.assign(page, { isStill: true, ask: (part: unknown) => (asked = part) })
  page.clock.runs = (part) => part === asked
  const button = byId('tape-left')
  fire(button, 'pointerdown', { pointerType: 'touch' })
  wait(100)
  fire(button, 'pointercancel', { pointerType: 'touch' })
  assert.deepEqual([played.now, played.end, station.part.isAwake], [0, LENGTH, false], 'a swipe leaves it as it was')
  fire(button, 'pointerdown', { pointerType: 'touch' })
  wait(240)
  assert.ok(played.now > 50 && played.world.moved('left') > 0, 'the flipper is up')
  fire(button, 'pointerup', { pointerType: 'touch' })
  wait(240)
  assert.ok(played.world.moved('left') < 0, 'and down again')
})

test('a swipe over a flipper while the tape goes back does not stop it', () => {
  tapePage()
  while (!said('tape-result').startsWith('Back')) wait(16)
  wait(32)
  const button = byId('tape-right')
  fire(button, 'pointerdown', { pointerType: 'touch' })
  fire(button, 'pointercancel', { pointerType: 'touch' })
  const from = played.now
  wait(64)
  assert.ok(played.now < from, `it went from ${from} to ${played.now}`)
})

test('the tape waits while a finger holds its slider, and goes on after that', () => {
  tapePage()
  wait(500)
  const slider = byId('tape-slider')
  fire(slider, 'pointerdown')
  const at = played.now
  wait(400)
  assert.equal(played.now, at)
  fire(slider, 'pointerup')
  fire(slider, 'blur')
  return new Promise<void>((done) => setTimeout(() => {
    wait(100)
    assert.ok(played.now > at)
    done()
  }))
})

test('a tape that the visitor has stopped stays where it is, and a swipe over its table is no press', () => {
  const station = tapePage()
  wait(500)
  click('tape-go')
  const at = played.now
  station.next()
  wait(100)
  assert.equal(played.now, at)
  fire(byId('tape-table'), 'pointerdown', { pointerType: 'touch' })
  fire(byId('tape-table'), 'pointercancel', { pointerType: 'touch' })
  assert.deepEqual([played.now, played.end], [at, LENGTH])
})

test('a stop of the whole page stops the tape, its button says so, and it goes on from there', () => {
  const station = tapePage()
  wait(500)
  assert.equal(said('tape-go'), 'Stop')
  station.stop!()
  assert.equal(said('tape-go'), 'Play')
  const at = played.now
  station.next()
  assert.deepEqual([played.now, said('tape-go')], [at, 'Stop'])
})

test('a slider knows whether a finger holds it', () => {
  pageWith(wallStation)
  const slider = byId('wall-slider')
  fire(slider, 'pointerdown', { pointerId: 7 })
  assert.equal(Slider.dragged.size, 1)
  fire(byId('wall'), 'pointerup', { pointerId: 8 })
  assert.equal(Slider.dragged.size, 1)
  fire(slider, 'pointercancel', { pointerId: 8 })
  assert.equal(Slider.dragged.size, 1)
  fire(slider, 'pointercancel', { pointerId: 7 })
  assert.equal(Slider.dragged.size, 0)
  fire(slider, 'pointerdown', { pointerId: 7 })
  fire(byId('wall'), 'blur')
  assert.equal(Slider.dragged.size, 0, 'another window hears how it lets go')
})

/** The page hears only the keys of the last one. Those of the tests before are deaf. */
let pages = 0
function hearKeys(lead: InstanceType<typeof Lead<Station>>, first: Station, isOff = () => false): void {
  const own = ++pages
  onKeys(lead, first, () => own !== pages || isOff())
}

test('the keys belong to the table that plays, and further down on the page, letters are off when everything stands', () => {
  const presses: string[] = []
  const element = new Fake()
  const main = Object.assign(new Fake('button'), { click: () => presses.push('main') })
  const station = { part: { element, isAwake: false }, main, next() {}, press: (side: string, on: boolean) => presses.push(`${side} ${on ? 'up' : 'down'}`) } as unknown as Station
  const first = { ...station, part: { element: new Fake(), isAwake: false } } as unknown as Station
  const lead = new Lead<Station>({ now: () => now, scrolled: 0, height: 600, isBusy: false, see: (one) => ({ from: 0, to: one === station ? 600 : 0, high: 600 }), later() {} }, false)
  lead.add(station)
  let isOff = false
  hearKeys(lead, first, () => isOff)
  const press = (key: string, target = body, details = {}): string[] => {
    presses.length = 0
    fire(target, 'keydown', { key, code: `Code ${key}`, ...details })
    fire(target, 'keyup', { key, code: `Code ${key}`, ...details })
    return [...presses]
  }
  const left = ['left up', 'left down']
  for (const key of ['a', 'A', 'ArrowLeft']) assert.deepEqual(press(key), left, key)
  assert.deepEqual(press('ф', body, { code: 'KeyA' }), left, 'the place of the key counts, too')
  assert.deepEqual(press('a', body, { ctrlKey: true }), [])
  assert.deepEqual(press('a', new Fake('input')), [])
  assert.deepEqual(press(' '), ['main'], 'the space bar is for the main button')
  assert.deepEqual(press(' ', element), ['left up', 'right up', 'left down', 'right down'])
  assert.deepEqual(press(' ', new Fake('a')), [], 'it belongs to a link that has the focus')
  presses.length = 0
  fire(body, 'keydown', { key: 'a', code: 'KeyA' })
  fire(body, 'blur')
  assert.deepEqual(presses, left, 'another window hears how the key goes up')
  fire(body, 'keyup', { key: 'a', code: 'KeyA' })
  lead.isPaused = true
  assert.deepEqual(press('a'), [])
  assert.deepEqual(press('ArrowLeft'), left)
  assert.deepEqual(press('a', element), left)
  isOff = true
  assert.deepEqual(press('ArrowLeft'), [], 'nothing can be drawn')
})

test('on the first screen, the space bar moves both flippers, but not from a link', () => {
  const presses: string[] = []
  const first = { part: { element: new Fake(), isAwake: false }, main: new Fake(), next() {}, press: (side: string, on: boolean, _: Event, who: string) => presses.push(`${side} ${on ? 'up' : 'down'} ${who}`) } as unknown as Station
  const lead = new Lead<Station>({ now: () => now, scrolled: 0, height: 600, isBusy: false, see: () => ({ from: 0, to: 600, high: 600 }), later() {} }, false)
  lead.add(first)
  hearKeys(lead, first)
  for (const [target, all] of [[new Fake('a'), 0], [new Fake('button'), 0], [body, 4]] as const) {
    presses.length = 0
    fire(target, 'keydown', { key: ' ', code: 'Space' })
    fire(target, 'keyup', { key: ' ', code: 'Space' })
    assert.equal(presses.length, all, target.tag)
    // By this name, the first screen knows which of its keys lights up.
    assert.ok(presses.every((press) => press.endsWith(' Space')))
  }
})

test('on the first screen, the keys that it names always play, and the space bar never scrolls there', () => {
  const presses: string[] = []
  const first = { part: { element: new Fake(), isAwake: false }, main: new Fake(), next() {}, press: (side: string, on: boolean) => on && presses.push(side) } as unknown as Station
  const lead = new Lead<Station>({ now: () => now, scrolled: 0, height: 600, isBusy: false, see: () => ({ from: 0, to: 600, high: 600 }), later() {} }, false)
  lead.add(first)
  hearKeys(lead, first)
  /** What a key does: the flippers that go up, and if the page still scrolls or presses the button. */
  const press = (key: string, target = body): string => {
    presses.length = 0
    const { isPrevented } = fire(target, 'keydown', { key, code: key })
    fire(target, 'keyup', { key, code: key })
    return `${presses.join(' ')}${isPrevented ? '' : ' page'}`
  }
  lead.isPaused = true
  assert.deepEqual([press(' '), press('a'), press('d')], ['left right', 'left page', 'right page'], 'while everything stands')
  lead.isPaused = false
  const button = Object.assign(new Fake('button'), { hasFocus: true, blur() { this.hasFocus = false } })
  assert.equal(press(' ', button), ' page', 'the keyboard has come to this button')
  fire(button, 'pointerdown')
  assert.deepEqual([press(' ', button), button.hasFocus], ['left right', false], 'the mouse has pressed it')
  fire(button, 'keydown', { key: 'Tab', code: 'Tab' })
  assert.equal(press(' ', button), ' page', 'the keyboard has come back')
})

/** The stations below the first screen, each with its main button. */
const stationsBelow = {
  'shot-go': shotStation, 'wall-go': wallStation, 'tape-go': (page: Page) => (played.return(known), played.seek(0), (played.again = played.same = 0), tapeStation(page, played)), 'loop-go': (page: Page) => ((byId('loop-slider').value = '209'), loopStation(page, new LoopTable())),
  'balls-go': (page: Page) => crowdStation(page, 0.005), 'code-go': codeStation, 'flat-go': flatStation,
}
/** The station with the keys of the page. `seen` is the share of its table that one sees, and `button` where its main button stands in the window. */
function withKeys(id: keyof typeof stationsBelow, isPaused = false) {
  const { station, page } = pageWith(stationsBelow[id])
  page.isStill = isPaused
  const sight = { now: () => now, scrolled: 0, height: 600, isBusy: false, seen: 1, see: () => ({ from: 0, to: 600 * sight.seen, high: 600 }), later() {} }
  const lead = new Lead<Station>(sight, isPaused)
  lead.add(station)
  hearKeys(lead, {} as Station)
  const press = (target = body, ms = 0, key = ' '): boolean => {
    const { isPrevented } = fire(target, 'keydown', { key, code: key })
    if (ms > 0) wait(ms)
    fire(target, 'keyup', { key, code: key })
    return isPrevented
  }
  return { station, sight, lead, press }
}

test('at each station, the space bar does what its main button does, also while everything stands', () => {
  for (const id of Object.keys(stationsBelow) as (keyof typeof stationsBelow)[])
    for (const isPaused of [false, true]) {
      const all = [false, true].map((isKey) => {
        const { station, press } = withKeys(id, isPaused)
        assert.equal(station.main, byId(id), id)
        assert.ok(id === 'balls-go' || !station.part.isAwake, `${id}: nothing has begun`)
        if (isKey) assert.ok(press(), `${id}: the page does not scroll`)
        else click(id)
        const { isAwake } = station.part
        wait(200)
        return { isAwake, words: said(id), result: said(id.replace('go', 'result')) }
      })
      assert.ok(all[1]!.isAwake, `${id}: something moves`)
      if (id !== 'balls-go') assert.deepEqual(all[1], all[0], id)
    }
})

test('the space bar counts from the time of its press, and holds what a finger can hold', () => {
  const { press } = withKeys('shot-go')
  press()
  const start = now
  assert.equal(said('shot-go'), 'Flip!')
  wait(1020)
  fire(body, 'keydown', { key: ' ', code: ' ', at: start + 1036.749 })
  fire(body, 'keyup', { key: ' ', code: ' ' })
  assert.match(said('shot-result'), /^You pressed after 1,036\.7\u00a0ms\. That hits the target\./)

  const more = withKeys('balls-go')
  more.press()
  wait(600)
  const one = balls()
  more.press(body, 900)
  wait(600)
  assert.ok(balls() >= one + 30, `${balls()} balls after ${one}`)
})

test('the space bar belongs to what the keyboard has reached, and to the page where no demo is', () => {
  const { sight, press } = withKeys('wall-go')
  assert.ok(!press(new Fake('a')), 'a link')
  assert.ok(!press(byId('wall-many')), 'another button')
  assert.ok(!press(new Fake('input')), 'a slider')
  fire(byId('wall-many'), 'pointerdown')
  assert.ok(press(byId('wall-many')), 'the mouse has pressed it before')
  assert.ok(press(new Fake('input')), 'the mouse has moved it before')
  sight.seen = 0.2
  const box = { left: 0, right: 100, width: 100, height: 40 }
  byId('wall-go').getBoundingClientRect = () => ({ ...box, top: 100, bottom: 140 })
  assert.ok(press(), 'one sees little of the table, but its button')
  byId('wall-go').getBoundingClientRect = () => ({ ...box, top: -140, bottom: -100 })
  assert.ok(!press(), 'only the edge of a table is left')
})

test('each station plays round after round by itself', () => {
  played.return(known)
  for (const make of [shotStation, wallStation, codeStation, flatStation, (page: Page) => tapeStation(page, played), (page: Page) => ((byId('loop-slider').value = '209'), loopStation(page, new LoopTable()))]) {
    const { station } = pageWith(make)
    const lead = new Lead<Station>({ now: () => now, scrolled: 0, height: 600, isBusy: false, see: () => ({ from: 0, to: 600, high: 600 }), later() {} }, false)
    lead.add(station)
    let rounds = 0
    const { next } = station
    station.next = () => {
      rounds++
      next()
      assert.ok(station.part.isAwake, `round ${rounds}`)
    }
    for (const end = now + 40_000; rounds < 3 && now < end; ) {
      lead.look()
      wait(16)
    }
    assert.equal(rounds, 3, String(make))
  }
})

const balls = (): number => Number(/^(\d+) balls/.exec(said('balls-result'))![1])

test('a click brings ten balls, a button that is held brings more and more, and a swipe brings none', async () => {
  const { station } = pageWith(crowdStation)
  station.next()
  wait(900)
  assert.match(said('balls-result'), /^10 balls\. The page measures/, 'the first second is slower than all others, and says nothing')
  wait(900)
  assert.match(said('balls-result'), /^10 balls take/)
  click('balls-go')
  wait(48)
  assert.equal(said('balls-result'), '20 balls. The page measures how long the engine takes for them.', 'the old time says nothing about them')
  wait(600)
  assert.equal(balls(), 20)
  assert.match(said('balls-result'), /^20 balls take (less than 0\.1|\d+\.\d)\u00a0ms of a frame of 16\.7\u00a0ms\. \d\d% is left/)
  const go = byId('balls-go')
  fire(go, 'pointerdown', { pointerType: 'touch' })
  wait(100)
  fire(go, 'pointercancel', { pointerType: 'touch' })
  wait(1000)
  assert.equal(balls(), 20, 'it was a swipe')
  click('balls-go', { pointerType: 'touch' })
  click('balls-table', { clientY: 200 })
  wait(600)
  assert.equal(balls(), 40, 'a tap on the button, and one on the table')
  fire(go, 'keydown', { key: 'Enter' })
  fire(go, 'keyup', { key: 'Enter' })
  wait(600)
  assert.equal(balls(), 50, 'a key')
  fire(go, 'pointerdown')
  wait(1050)
  fire(go, 'pointerup')
  wait(700)
  assert.equal(balls(), 100, 'one at once, and four more in a second')
  click('balls-back')
  assert.equal(balls(), 10)

  // A finger that stays, and then scrolls.
  click('balls-go')
  wait(600)
  fire(go, 'pointerdown', { pointerType: 'touch' })
  await new Promise((done) => setTimeout(done, 300))
  wait(600)
  assert.equal(balls(), 50, 'ten at once, and twenty more while it stays')
  fire(go, 'pointercancel', { pointerType: 'touch' })
  assert.equal(said('balls-result'), '20 balls. The page measures how long the engine takes for them.')
  wait(600)
  assert.equal(balls(), 20, 'a swipe takes back what it began')
})

test('a finger that stays and then scrolls leaves the show as it was', async () => {
  const { station } = pageWith(crowdStation)
  const go = byId('balls-go')
  fire(go, 'pointerdown', { pointerType: 'touch' })
  await new Promise((done) => setTimeout(done, 300))
  wait(300)
  fire(go, 'pointercancel', { pointerType: 'touch' })
  assert.ok(!station.part.isAwake, 'nothing moved before it')
  station.next()
  wait(3300)
  assert.equal(balls(), 20, 'the show brings its own balls')
})

test('a button that is held brings nothing while nobody sees the table, or when the window loses the focus or the tab goes away', () => {
  const { page } = pageWith(crowdStation)
  const go = byId('balls-go')
  let isSeen = true
  page.clock.runs = () => isSeen
  fire(go, 'keydown', { key: 'Enter' })
  wait(300)
  isSeen = false
  wait(3000)
  isSeen = true
  page.clock.wake()
  fire(body, 'blur')
  wait(2000)
  assert.equal(balls(), 30)
  fire(go, 'keyup', { key: 'Enter' })
  fire(go, 'keydown', { key: 'Enter' })
  wait(300)
  fire(body, 'visibilitychange')
  wait(2000)
  assert.equal(balls(), 50)
})

test('the show stops at 50 balls, and the balls of a visitor are not taken away', () => {
  const { station } = pageWith(crowdStation)
  assert.equal(said('balls-result'), '10 balls. The page measures how long the engine takes for them.')
  station.next()
  wait(18_000)
  assert.equal(balls(), 50)
  assert.ok(!station.part.isAwake)
  station.next()
  wait(600)
  assert.equal(balls(), 10, 'the next round begins again')
  click('balls-go')
  wait(31_000)
  assert.equal(balls(), 20)
  assert.ok(!station.part.isAwake, 'after a while, it rests')
  station.next()
  wait(600)
  assert.equal(balls(), 20)
})

test('a reader for the screen hears one result after a press, and not each new number', () => {
  pageWith(crowdStation).station.next()
  const result = byId('balls-result')
  const heard: string[] = []
  let text = ''
  Object.defineProperty(result, 'textContent', { get: () => text, set: (words: string) => { text = words; if (result.ariaLive === 'polite') heard.push(words) } })
  wait(1000)
  assert.deepEqual(heard, [])
  click('balls-go')
  wait(3000)
  assert.equal(heard.length, 1)
  assert.match(heard[0]!, /^20 balls take/)
  fire(byId('balls-go'), 'keydown', { key: 'Enter' })
  wait(2000)
  assert.equal(heard.length, 1, 'the numbers change all the time while somebody holds the button')
  fire(byId('balls-go'), 'keyup', { key: 'Enter' })
  wait(3000)
  assert.equal(heard.length, 2)
  assert.match(heard[1]!, /^\d+ balls take/)
})

test('when it takes too long, the try ends, the page says why, and the same button starts again', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const [ms, why] of [[2.5, /^20 balls take more than half of a frame on this device\./], [5, /^With 20 balls, the engine takes almost all of several frames in a row/]] as const) {
    const { station } = pageWith(crowdStation)
    station.next()
    click('balls-go')
    wait(1200)
    assert.ok(station.part.isAwake)
    costs(ms, () => wait(1000))
    assert.ok(!station.part.isAwake)
    assert.match(said('balls-result'), why)
    station.next()
    assert.ok(!station.part.isAwake, 'the result stays')
    assert.equal(said('balls-go'), 'Start again')
    click('balls-go')
    click('balls-table', { clientY: 200 })
    assert.match(said('balls-result'), why, 'one of many fast presses does not take it away')
    t.mock.timers.tick(1200)
    click('balls-go')
    wait(600)
    assert.equal(balls(), 10)
    assert.equal(said('balls-go'), 'Add 10 balls')
    // Whoever has gone on already is not held up by the end of the last try.
    costs(5, () => wait(1000))
    assert.equal(said('balls-go'), 'Start again')
    click('balls-back')
    click('balls-go')
    wait(600)
    assert.equal(balls(), 20)
  }
})

test('a clock that is too coarse ends no try and moves no ruler, but frames that come late still end it', () => {
  const { station } = pageWith((page) => crowdStation(page, 100))
  const marks: string[] = []
  byId('balls-ruler').style['setProperty'] = (_: string, value: string) => marks.push(value)
  station.next()
  wait(1200)
  costs(5, () => wait(1000))
  assert.ok(station.part.isAwake)
  assert.match(said('balls-result'), /^10 balls\. The clock of this browser is too coarse/)
  assert.ok(marks.length > 0 && marks.every((mark) => mark === '0'), marks.join())
  wait(3000, 64)
  assert.match(said('balls-result'), /^With \d+ balls, this device draws fewer than 20 frames in a second\./)
})

test('the table is as fast as it says, also when the frames of the screen are few', () => {
  for (const [ms, step] of [[33, 1.6], [48, 1.1]] as const) {
    const { station } = pageWith(crowdStation)
    station.next()
    wait(1500, ms)
    // Each step is measured once.
    const { cost } = station.part as unknown as { cost: { add: (ms: number) => void } }
    let steps = 0
    const { add } = cost
    cost.add = (ms) => (steps++, add.call(cost, ms))
    costs(step, () => wait(60 * ms, ms))
    const due = (60 * ms * 240) / 1000
    assert.ok(Math.abs(steps - due) <= 12, `${steps} of ${due} steps with a frame each ${ms} ms`)
  }
})

test('after the end of a try, the other button goes on with the same balls', () => {
  const { station } = pageWith(crowdStation)
  station.next()
  click('balls-go')
  click('balls-go')
  click('balls-pile')
  wait(1200)
  costs(5, () => wait(300))
  assert.match(said('balls-result'), /^With 30 balls that pile up, /)
  assert.equal(said('balls-pile'), 'Kick them up')
  click('balls-pile')
  assert.equal(said('balls-pile'), 'Let them pile up')
  assert.equal(said('balls-go'), 'Add 10 balls')
  wait(1000)
  assert.equal(balls(), 30)
  assert.ok(station.part.isAwake)
})

test('the list of features tells what this device does, and nothing if its clock is too coarse', () => {
  const { page } = pageWith((page) => shotStation(page))
  const tape = new Tape()
  const first = firstGame(tape)
  sayTimes(page.clock, first)
  assert.equal(said('live-balls'), '')
  page.clock.wake()
  wait(4000)
  assert.match(said('live-balls'), /^10 take [1-9]\d?% of a frame$/)
  assert.match(said('live-game'), /^10\u00a0s played in \d+\.\d\d\u00a0s$/)
  assert.equal(tape.now, LENGTH, 'the station does not play it a second time')
  // Somebody has gone back to the start. Now the tape is theirs.
  tape.seek(0)
  assert.ok(first(() => false))
  assert.equal(tape.now, 0)
  byId('live-balls').textContent = byId('live-game').textContent = ''
  sayTimes(page.clock, firstGame(new Tape(), () => 100), () => 100)
  page.clock.wake()
  wait(4000)
  assert.deepEqual([said('live-balls'), said('live-game')], ['', ''])
  sayHit('t', 1.26)
  assert.equal(said('live-hit'), 'letter t, 1.3\u00a0m/s')
})
