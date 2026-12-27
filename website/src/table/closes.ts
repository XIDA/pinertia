// A menu behind a button closes as people know it: with Escape, a click somewhere else, or when the focus goes away.
export function closes(menu: HTMLDetailsElement): void {
  const summary = menu.querySelector('summary')!
  addEventListener('keydown', ({ key }) => {
    if (key !== 'Escape' || !menu.open) return
    menu.open = false
    summary.focus()
  })
  // After a click with the mouse, the space bar belongs to the flippers.
  summary.addEventListener('click', ({ detail }) => {
    if (detail > 0) summary.blur()
  })
  // Before the thing itself, because some of them keep a press for themselves.
  for (const type of ['pointerdown', 'focusin'])
    addEventListener(type, ({ target }) => {
      if (!menu.contains(target as Node)) menu.open = false
    }, { capture: true })
}
