// The menu of languages: it closes like any other menu, a link keeps the part of the page that one sees, and a choice is kept for the next visit.
const menu = document.querySelector<HTMLDetailsElement>('#languages')!

addEventListener('keydown', ({ key }) => {
  if (key !== 'Escape' || !menu.open) return
  menu.open = false
  menu.querySelector('summary')!.focus()
})
/* A click or the focus somewhere else. */
for (const type of ['pointerdown', 'focusin'])
  addEventListener(type, ({ target }) => {
    if (!menu.contains(target as Node)) menu.open = false
  })

/** The last part of the page that begins above the middle of the window. None on the first screen. */
const partNow = (): string => [...document.querySelectorAll<HTMLElement>('main > section[id], #get')].findLast((part) => part.getBoundingClientRect().top < innerHeight / 2)?.id ?? ''

for (const link of document.querySelectorAll<HTMLAnchorElement>('.languages a, .languages-list a')) {
  // Before the browser follows it, also into a new tab.
  for (const type of ['pointerdown', 'click']) link.addEventListener(type, () => (link.hash = partNow()))
  link.addEventListener('click', () => {
    try {
      // As the address says it. FirstVisit.astro reads it.
      localStorage.setItem('pinertia-language', `${link.hreflang.toLowerCase()}/`)
    } catch {}
  })
}
