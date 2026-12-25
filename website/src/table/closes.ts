// A menu behind a button closes as people know it: with Escape, a click somewhere else, or when the focus goes away.
export function closes(menu: HTMLDetailsElement, button: () => HTMLElement = () => menu.querySelector('summary')!): void {
  addEventListener('keydown', ({ key }) => {
    if (key !== 'Escape' || !menu.open) return
    menu.open = false
    button().focus()
  })
  // After a click with the mouse, the space bar belongs to the flippers.
  const summary = menu.querySelector('summary')!
  summary.addEventListener('click', ({ detail }) => {
    if (detail > 0) summary.blur()
  })
  for (const type of ['pointerdown', 'focusin'])
    addEventListener(type, ({ target }) => {
      if (!menu.contains(target as Node)) menu.open = false
    })
}
