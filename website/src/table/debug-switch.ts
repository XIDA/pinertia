// The button of each demo that shows the debug drawing: first the table with its lines, then only the lines, and then the table again.
import type { Group } from 'three'
import type { Clock } from './clock.ts'
import type { Debug } from './debug.ts'
import { DemoButton } from './demo-button.ts'
import { find, type Game } from './page.ts'
import type { Stage } from './stage.ts'
import { words } from './words.ts'

/** What one sees, in the order of the button. */
export const VIEWS = ['table', 'both', 'lines'] as const
export type View = (typeof VIEWS)[number]

export class DebugSwitch {
  view: View = 'table'
  /** Hears of each change. */
  onChange: (() => void) | undefined
  private debug: Debug | undefined
  /** Somebody has just pressed the button and done nothing else since then, so the note may come. */
  private isAsked = false
  private readonly button: DemoButton
  /** Says what one sees now, and what the signs mean, until somebody goes on. */
  private readonly note = find('debug-note')
  private readonly stage: Stage
  private readonly clock: Clock

  /** `gameOf` finds the game of a table. */
  constructor(stage: Stage, clock: Clock, gameOf: (group: Group) => Game | undefined) {
    this.stage = stage
    this.clock = clock
    stage.onTable = (group) => {
      const game = this.view !== 'table' && gameOf(group)
      if (game) this.debug?.draw(game)
    }
    this.button = new DemoButton('debug', (button) => {
      this.isAsked = true
      this.hang(button)
      void this.see(VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length]!)
    })
    const goOn = ({ type, target, key }: Event & { readonly key?: string }): void => {
      // Another press of the button changes the note, so it must not blink before that.
      if (this.button.has(target) && (type === 'pointerdown' || key === 'Enter' || key === ' ')) return
      this.isAsked = false
      this.say('')
    }
    for (const type of ['pointerdown', 'keydown', 'wheel', 'scroll']) addEventListener(type, goOn, { capture: true, passive: true })
  }

  recolor(): void {
    this.debug?.recolor()
  }

  async see(view: View): Promise<void> {
    this.view = view
    let isLost = false
    if (view !== 'table' && !this.debug)
      try {
        const { Debug } = await import('./debug.ts')
        this.debug ??= new Debug(this.stage)
      } catch {
        isLost = true
        this.view = 'table'
      }
    this.stage.see(this.view !== 'lines', this.view !== 'table')
    document.documentElement.dataset['view'] = this.view
    const name = words.t('table.debug.name', { view: words.t(`table.debug.${this.view}`) })
    this.button.say(name)
    if (this.isAsked) this.say(isLost ? words.t('table.debug.lost') : name)
    this.onChange?.()
    this.clock.redraw()
  }

  /** The note hangs below the button that was pressed, or above it if there is less room below. */
  private hang(button: HTMLElement): void {
    const [{ clientWidth, clientHeight }, { top, right, bottom }] = [document.documentElement, button.parentElement!.getBoundingClientRect()]
    const [over, under] = bottom > clientHeight * 0.7 ? ['auto', `${clientHeight - top}px`] : [`${bottom}px`, 'auto']
    this.note.style.setProperty('--at', `${over} ${clientWidth - right}px ${under} auto`)
  }

  private say(text: string): void {
    const [seen, signs] = this.note.children as unknown as [HTMLElement, HTMLElement]
    if (seen.textContent === text) return
    seen.textContent = text
    signs.hidden = this.view === 'table'
  }
}
