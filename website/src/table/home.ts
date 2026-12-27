// Brings the homepage to life: one canvas, one clock, and the tables that stand on the page. A table is built when the visitor comes near it.
import { Clock } from './clock.ts'
import { DebugSwitch, type View } from './debug-switch.ts'
import { DemoButton } from './demo-button.ts'
import { firstScreen } from './first-screen.ts'
import { onKeys } from './keys.ts'
import { firstGame, sayTimes } from './live.ts'
import { Lead } from './lead.ts'
import { find, isCalm, Slider, type Page, type Station } from './page.ts'
import { shotStation } from './shot-station.ts'
import { Stage, type Place } from './stage.ts'
import { Tape } from './tape.ts'
import { words } from './words.ts'

const root = document.documentElement

/** From where to where something stands in the page, in pixels. */
interface Room {
  readonly top: number
  readonly bottom: number
}

function start(): void {
  // The page may have given up already.
  root.dataset['stage'] = 'wait'
  const stage = new Stage(find<HTMLCanvasElement>('stage'))
  const clock = new Clock(stage)
  const bar = find('bar')
  /** The page itself begins below its bar, which is so high. */
  let edge = bar.offsetHeight
  /** Where each table and its whole part of the page stand. Measured only when the page changes, and not for each frame. */
  const rooms = new Map<Station, readonly [table: Room, area: Room]>()
  const lead = new Lead<Station>(
    {
      now: () => performance.now(),
      get scrolled() { return scrollY },
      get height() { return innerHeight - edge },
      get isBusy() { return Slider.dragged.size > 0 },
      see: (station, isWhole) => {
        const { top, bottom } = rooms.get(station)![isWhole ? 1 : 0]
        return { from: Math.max(0, top - scrollY - edge), to: Math.min(innerHeight, bottom - scrollY) - edge, high: bottom - top }
      },
      later: (act, ms) => setTimeout(act, ms),
    },
    isCalm.matches,
    (history.state as { isStopped?: boolean } | null)?.isStopped,
  )
  const page: Page = {
    stage,
    clock,
    get isStill() { return lead.isPaused },
    ask: (part) => lead.ask(stations.find((one) => one.part === part)!),
  }
  const stations: Station[] = []
  clock.runs = (part) => stations.some((one) => one.part === part && lead.runs(one))
  /* Who comes back from another page finds the pause and the debug drawing as they were. The browser keeps this with its place in the history, and each part of the page has its own. */
  const remember = (): void => history.replaceState({ ...history.state, isStopped: lead.isStopped, view: debug.view }, '')
  addEventListener('hashchange', remember)
  const pause = new DemoButton('pause', () => change(() => lead.toggle()))
  const sayPause = (): void => {
    pause.say(words.t(lead.isRunning ? 'table.pause' : 'table.go'))
    root.toggleAttribute('data-still', lead.isPaused)
    root.toggleAttribute('data-stands', !lead.isRunning)
  }
  clock.onFrame = () => {
    lead.look()
    sayPause()
  }
  const change = (act: () => void): void => {
    act()
    remember()
    sayPause()
    clock.wake()
  }
  // The wish for less motion may come while the page is open.
  isCalm.addEventListener('change', () => change(() => lead.calm(isCalm.matches)))
  // Before the thing itself: the buttons of a demo keep their press for themselves, and the first one after a long rest must count, too.
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'focus']) addEventListener(type, () => lead.hear(), { passive: true, capture: true })

  const debug = new DebugSwitch(stage, clock, (group) => stations.find((one) => one.part.group === group)?.game())
  debug.onChange = remember
  const measures: (() => void)[] = []
  const stand = (station: Station): void => {
    const { part } = station
    const area = part.element.closest<HTMLElement>('section, header')!
    let place: Place
    const measure = (): void => {
      const [box, whole] = [part.element.getBoundingClientRect(), area.getBoundingClientRect()]
      const { x, y, pixels } = station.corner(box)
      place = { x: x + scrollX, y: y + scrollY, pixels }
      const inPage = ({ top, bottom }: DOMRect): Room => ({ top: top + scrollY, bottom: bottom + scrollY })
      rooms.set(station, [inPage(box), inPage(whole)])
    }
    measures.push(measure)
    measure()
    stations.push(station)
    lead.add(station)
    stage.add({ group: part.group, place: () => place })
    clock.add(part, area)
    // Whatever somebody does here comes first, also while everything else stands. A finger that goes down may still want to scroll.
    const isWish = (event: Event): boolean => {
      const target = event.target as Element
      // These are for all demos at once.
      if (target.closest('.demo-buttons')) return false
      // On the first screen, a button is for something else than its table.
      if (part.element === area && target.closest('a, button, .command')) return false
      if (event.type === 'keydown') return [' ', 'Enter'].includes((event as KeyboardEvent).key) && target.closest('button') !== null
      if (event.type === 'pointerdown' && (event as PointerEvent).pointerType !== 'mouse') return false
      return part.element === area || target.closest('.table, button, input') !== null
    }
    for (const type of ['pointerdown', 'click', 'input', 'keydown'])
      area.addEventListener(type, (event) => {
        if (isWish(event)) lead.ask(station)
        clock.wake()
      }, { capture: true })
  }
  stand(firstScreen(page))
  root.dataset['stage'] = 'on'
  const { view } = (history.state ?? {}) as { view?: View }
  if (view && view !== 'table') void debug.see(view)

  /* The other tables. The code of all below the first one comes only when the visitor is near. If it does not come, the outlines stay. */
  const fetch = <Code>(code: Promise<Code>, act: (code: Code) => void): void => void code.then(act, () => {})
  const tape = new Tape()
  const first = firstGame(tape)
  const builders: Readonly<Record<string, (ready: (station: Station) => void) => void>> = {
    shot: (ready) => ready(shotStation(page)),
    wall: (ready) => fetch(import('./wall-station.ts'), ({ wallStation }) => ready(wallStation(page))),
    // Its first game takes a moment, so it is played in pieces. The list of features may have done it already.
    tape: (ready) =>
      fetch(import('./tape-station.ts'), ({ tapeStation }) =>
        clock.work((isLate) => {
          if (!first(isLate)) return false
          ready(tapeStation(page, tape))
          return true
        }),
      ),
    // The table in one piece, and its first ball in another one.
    loop: (ready) =>
      fetch(import('./loop-station.ts'), ({ LoopTable, loopStation }) => {
        let table: InstanceType<typeof LoopTable> | undefined
        clock.work(() => {
          if (!table) {
            table = new LoopTable()
            return false
          }
          ready(loopStation(page, table))
          return true
        })
      }),
    balls: (ready) => fetch(import('./crowd-station.ts'), ({ crowdStation }) => ready(crowdStation(page))),
    code: (ready) => fetch(import('./code-station.ts'), ({ codeStation }) => ready(codeStation(page))),
    flat: (ready) => fetch(import('./flat-station.ts'), ({ flatStation }) => ready(flatStation(page))),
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

  sayTimes(clock, first)
  onKeys(lead, stations[0]!, () => clock.isOff)

  /* The page has another size, or its text needs other room. */
  const measure = (): void => {
    if (clock.isOff) return
    edge = bar.offsetHeight
    stage.resize()
    for (const one of stations) one.resize?.()
    for (const one of measures) one()
    clock.redraw()
    clock.wake()
  }
  const observer = new ResizeObserver(measure)
  for (const one of [document.body, bar]) observer.observe(one)
  addEventListener('resize', measure)
  void document.fonts.ready.then(measure)

  /* A small script in the page changes between light and dark. */
  new MutationObserver(() => {
    stage.recolor()
    debug.recolor()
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
