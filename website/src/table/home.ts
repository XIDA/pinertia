// Brings the homepage to life: one canvas, one clock, and the tables that stand on the page. A table is built when the visitor comes near it.
import { Clock } from './clock.ts'
import { codeStation } from './code-station.ts'
import { firstScreen } from './first-screen.ts'
import type { Side } from './hero.ts'
import { loopStation } from './loop-station.ts'
import { LoopTable } from './loop.ts'
import { Lead } from './lead.ts'
import { find, isCalm, type Page, type Station } from './page.ts'
import { shotStation } from './shot-station.ts'
import { Stage, type Place } from './stage.ts'
import { Tape } from './tape.ts'
import { tapeStation } from './tape-station.ts'
import { wallStation } from './wall-station.ts'

const root = document.documentElement

function start(): void {
  // The page may have given up already.
  root.dataset['stage'] = 'wait'
  const stage = new Stage(find<HTMLCanvasElement>('stage'))
  const clock = new Clock(stage)
  /** Where the page itself begins, below its bar. */
  const bar = find('bar')
  const lead = new Lead<Station>(
    {
      now: () => performance.now(),
      get scrolled() { return scrollY },
      get height() { return innerHeight - bar.offsetHeight },
      see: ({ part }, isWhole) => {
        const { top, bottom, height } = (isWhole ? part.element.closest('section, header')! : part.element).getBoundingClientRect()
        const edge = bar.offsetHeight
        return { from: Math.max(0, top - edge), to: Math.min(innerHeight, bottom) - edge, high: height }
      },
      later: (act, ms) => setTimeout(act, ms),
    },
    isCalm.matches,
  )
  const page: Page = {
    stage,
    clock,
    get isStill() { return lead.isPaused },
  }
  const stations: Station[] = []
  clock.runs = (part) => stations.some((one) => one.part === part && lead.runs(one))
  /* The button in the bar says what it does next. */
  const pause = find('pause')
  const say = (): void => {
    const word = lead.isRunning ? 'Pause everything that moves' : 'Let the tables play'
    if (pause.ariaLabel === word) return
    pause.ariaLabel = pause.title = word
    pause.classList.toggle('stands', !lead.isRunning)
  }
  clock.onPicture = () => {
    lead.look()
    say()
  }
  pause.addEventListener('click', ({ detail }) => {
    lead.toggle()
    // After a click with the mouse, the space bar belongs to the flippers again.
    if (detail > 0) pause.blur()
    say()
    clock.wake()
  })
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'focus']) addEventListener(type, () => lead.hear(), { passive: true })

  // Where each table stands in the page. Measured only when the page changes, and not for each picture.
  const measures: (() => void)[] = []
  const stand = (station: Station): void => {
    const { part } = station
    const area = part.element.closest<HTMLElement>('section, header')!
    let place: Place
    const measure = (): void => {
      const { x, y, pixels } = station.corner(part.element.getBoundingClientRect())
      place = { x: x + scrollX, y: y + scrollY, pixels }
    }
    measures.push(measure)
    measure()
    stations.push(station)
    lead.add(station)
    stage.add({ group: part.group, place: () => place })
    clock.add(part, area)
    // Whatever somebody does here comes first, also while everything else stands. A finger that goes down may still want to scroll.
    for (const type of ['pointerdown', 'click', 'input'])
      area.addEventListener(type, (event) => {
        const target = event.target as Element
        const isOwn = part.element === area ? !target.closest('a') : target.closest('.table, button, input')
        if (isOwn && !(type === 'pointerdown' && (event as PointerEvent).pointerType !== 'mouse')) lead.ask(station)
        clock.wake()
      }, { capture: true })
  }
  stand(firstScreen(page))
  root.dataset['stage'] = 'on'

  /* The other tables */
  const builders: Readonly<Record<string, (ready: (station: Station) => void) => void>> = {
    shot: (ready) => ready(shotStation(page)),
    wall: (ready) => ready(wallStation(page)),
    // Its first game takes a moment, so it is played in pieces.
    tape: (ready) => {
      const tape = new Tape()
      clock.work((isLate) => {
        if (!tape.play(isLate)) return false
        ready(tapeStation(page, tape))
        return true
      })
    },
    // The table in one piece, and its first ball in another one.
    loop: (ready) => {
      let table: LoopTable | undefined
      clock.work(() => {
        if (!table) {
          table = new LoopTable()
          return false
        }
        ready(loopStation(page, table))
        return true
      })
    },
    code: (ready) => ready(codeStation(page)),
  }
  const near = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue
        near.unobserve(target)
        builders[target.id]!((station) => {
          stand(station)
          ;(target as HTMLElement).dataset['live'] = ''
          clock.wake()
        })
      }
    },
    { rootMargin: '150% 0%' },
  )
  for (const id of Object.keys(builders)) near.observe(find(id))

  /* The keys belong to the table that plays now. */
  const SIDES: Readonly<Record<string, readonly Side[]>> = { ArrowLeft: ['left'], ArrowRight: ['right'], a: ['left'], KeyA: ['left'], d: ['right'], KeyD: ['right'], ' ': ['left', 'right'] }
  const held = new Map<string, (event: Event) => void>()
  addEventListener('keydown', (event) => {
    const { key, code, target } = event
    // The letter on the key, or its place on other keyboards.
    const sides = SIDES[key] ?? SIDES[key.toLowerCase()] ?? SIDES[code]
    if (!sides || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if ((target as Element).closest('input, textarea, select, pre')) return
    const station = lead.now
    if (!station?.press) return
    // The space bar belongs to the page and to its buttons. Only on the first screen, whose words say so, and on a table that has the focus, it is for both flippers.
    const isOnTable = target === part(station)
    if (key === ' ' && !isOnTable && !(station === stations[0] && target === document.body)) return
    // Letters must be off when somebody turns everything off.
    if (lead.isPaused && !key.startsWith('Arrow') && !isOnTable) return
    if (key === ' ') event.preventDefault()
    if (event.repeat || held.has(code)) return
    lead.ask(station)
    for (const side of sides) station.press(side, true, event, code)
    held.set(code, (event) => sides.forEach((side) => station.press!(side, false, event, code)))
  })
  const part = (station: Station): Element => station.part.element
  const letGo = (code: string, event: Event): void => {
    held.get(code)?.(event)
    held.delete(code)
  }
  addEventListener('keyup', (event) => letGo(event.code, event))
  addEventListener('blur', (event) => [...held.keys()].forEach((code) => letGo(code, event)))

  /* The page has another size, or its text needs other room. */
  const measure = (): void => {
    if (clock.isOff) return
    stage.resize()
    for (const one of stations) one.resize?.()
    for (const one of measures) one()
    clock.redraw()
    clock.wake()
  }
  new ResizeObserver(measure).observe(document.body)
  addEventListener('resize', measure)
  void document.fonts.ready.then(measure)

  /* A small script in the page changes between light and dark. */
  new MutationObserver(() => {
    stage.recolor()
    clock.wake()
  }).observe(root, { attributeFilter: ['data-theme'] })

  /* A browser may take the picture away, for example when the computer slept. Then the page shows its own drawings until it comes back. */
  stage.canvas.addEventListener('webglcontextlost', () => {
    root.dataset['stage'] = 'off'
    clock.isOff = true
  })
  stage.canvas.addEventListener('webglcontextrestored', () => {
    root.dataset['stage'] = 'on'
    clock.isOff = false
    measure()
  })
}

try {
  start()
} catch (error) {
  // Without WebGL, the page is still complete: words, outlines, and the lines of the first shots.
  root.dataset['stage'] = 'off'
  console.warn('The tables need WebGL.', error)
}
