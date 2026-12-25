// The bar at the top says which part of the page one sees, and the menu at its end has what has no room. It needs no table, so it also works without the 3D picture. What has room decides src/components/FitBar.astro.
import { closes } from './closes.ts'

const root = document.documentElement
const bar = document.querySelector<HTMLElement>('#bar')!
const links = [...bar.querySelectorAll<HTMLAnchorElement>('.parts a')]
const first = document.querySelector('#hero')!
/** Which link belongs to what one sees. On a small phone, the footer is higher than the window, and it belongs to the last part. */
const parts = new Map<Element, HTMLAnchorElement | undefined>([[first, undefined], ...links.map((link) => [document.querySelector(link.hash)!.closest('section')!, link] as const), [document.querySelector('footer')!, links.at(-1)]])

const languages = bar.querySelector<HTMLDetailsElement>('.languages')!
const theme = bar.querySelector<HTMLElement>('.theme')!
const more = bar.querySelector<HTMLDetailsElement>('#more')!

/** Each line of the menu does the same as what it stands for. */
function lineOf(one: HTMLElement): HTMLElement {
  if (one instanceof HTMLAnchorElement) {
    const link = one.cloneNode(true) as HTMLAnchorElement
    link.removeAttribute('data-over')
    if (link.matches('.icon')) {
      // The word of npm is a part of its picture, and GitHub has only one.
      link.textContent = link.textContent.trim() || 'GitHub'
      link.removeAttribute('class')
    }
    return link
  }
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = (one === theme ? theme : languages.querySelector('summary')!).getAttribute('aria-label')
  button.addEventListener('click', () => {
    if (one === theme) return theme.click()
    languages.open = true
    languages.querySelector<HTMLElement>('[aria-current]')!.focus()
  })
  return button
}
const fill = (): void => {
  if (!more.open) return
  const over = [...bar.querySelectorAll<HTMLElement>('[data-over]')]
  const other = over.find((one) => !one.closest('.parts'))
  more.querySelector('ul')!.replaceChildren(
    ...over.map((one) => {
      const line = document.createElement('li')
      // A line between the parts of this page and all others.
      line.classList.toggle('apart', one === other && one !== over[0])
      line.append(lineOf(one))
      return line
    }),
  )
}
more.addEventListener('toggle', fill)
// Somebody may have opened it before this script was there.
fill()
more.addEventListener('click', ({ target, detail }) => {
  if (!(target as Element).closest('li')) return
  more.open = false
  const { activeElement } = document
  if (!more.contains(activeElement)) return
  // After a click with the mouse, the space bar belongs to the flippers.
  if (detail === 0) more.querySelector('summary')!.focus()
  else (activeElement as HTMLElement).blur()
})
closes(more)

/* One line across the window decides. It lies a little above the middle, where the heading of a new part stands when one begins to read it. */
const seen = new Set<Element>()
const watcher = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) seen[isIntersecting ? 'add' : 'delete'](target)
    const here = [...seen].map((part) => parts.get(part)).find((link) => link)
    const isPast = !seen.has(first)
    if (isPast === root.hasAttribute('data-past') && here === links.find((link) => link.hasAttribute('aria-current'))) return
    root.toggleAttribute('data-past', isPast)
    for (const link of links) link === here ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current')
    // The bar gets another order, so its menu closes.
    more.open = false
    bar.dispatchEvent(new Event('part'))
  },
  { rootMargin: '-40% 0px -60% 0px' },
)
for (const part of parts.keys()) watcher.observe(part)
