// One of the two buttons that src/components/DemoButtons.astro gives to each demo. It is the same one everywhere: a press counts for all demos, and all of them say the same.

export class DemoButton {
  private readonly all: readonly HTMLElement[]

  constructor(does: 'debug' | 'pause', press: (button: HTMLElement) => void) {
    this.all = [...document.querySelectorAll<HTMLElement>(`[data-does='${does}']`)]
    for (const one of this.all) {
      one.addEventListener('click', ({ detail }) => {
        press(one)
        // After a click with the mouse, the space bar belongs to the flippers again.
        if (detail > 0) one.blur()
      })
      // It lies on the table, and a press of it is none of the table.
      for (const type of ['pointerdown', 'click']) one.addEventListener(type, (event) => event.stopPropagation())
    }
  }

  /** What it does next. */
  say(name: string): void {
    for (const one of this.all) if (one.title !== name) one.ariaLabel = one.title = name
  }

  has(target: EventTarget | null): boolean {
    return this.all.some((one) => one.contains(target as Node))
  }
}
