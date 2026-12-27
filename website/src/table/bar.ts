// The bar at the top says which part of the page one sees, and the menu at its end has all that has no room or is not needed often. It needs no table, so it also works without the 3D picture. What has room decides src/components/FitBar.astro.
import { closes } from './closes.ts'

const root = document.documentElement
const bar = document.querySelector<HTMLElement>('#bar')!
const links = [...bar.querySelectorAll<HTMLAnchorElement>('.parts a')]
const first = document.querySelector('#hero')!
/** Which link belongs to what one sees. On a small phone, the footer is higher than the window, and it belongs to the last part. */
const parts = new Map<Element, HTMLAnchorElement | undefined>([[first, undefined], ...links.map((link) => [document.querySelector(link.hash)!.closest('section')!, link] as const), [document.querySelector('footer')!, links.at(-1)]])

const more = bar.querySelector<HTMLDetailsElement>('#more')!
const over = more.querySelector('#over')!
/** What had no room when the menu was filled. */
let known = ''

/** Its first lines are the links that have no room in the bar now. What stands below them is always there. */
const fill = (): void => {
  if (!more.open) return
  const links = [...bar.querySelectorAll<HTMLAnchorElement>('a[data-over]')]
  const now = links.map((one) => `${one.href} ${one.hasAttribute('aria-current')}`).join()
  // The same ones keep the focus.
  if (now === known) return
  known = now
  over.replaceChildren(
    ...links.map((one) => {
      const [line, link] = [document.createElement('li'), one.cloneNode(true) as HTMLAnchorElement]
      for (const name of ['data-over', 'class']) link.removeAttribute(name)
      line.append(link)
      return line
    }),
  )
}
more.addEventListener('toggle', fill)
// Somebody may have opened it before this script was there.
fill()
/* A link closes it. What only changes something, such as light and dark, leaves it open, so one sees what it does and can press it again. */
more.addEventListener('click', ({ target, detail }) => {
  if (!(target as Element).closest('a')) return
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
