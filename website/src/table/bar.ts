// The bar at the top says which part of the page one sees. It needs no table, so it also works without the 3D picture.
const root = document.documentElement
const links = [...document.querySelectorAll<HTMLAnchorElement>('#bar .parts a')]
const parts = new Map(links.map((link) => [document.querySelector(link.hash)!.closest('section')!, link] as const))
const first = document.querySelector('#hero')!
const row = document.querySelector('#bar .parts')!

/* One line across the window decides. It lies a little above the middle, where the heading of a new part stands when one begins to read it. */
const watcher = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (target === first) root.toggleAttribute('data-past', !isIntersecting)
      const link = parts.get(target as HTMLElement)
      if (!isIntersecting) link?.removeAttribute('aria-current')
      else if (link) {
        link.setAttribute('aria-current', 'true')
        // On a very narrow phone, not all of them fit side by side.
        const [box, all] = [link.getBoundingClientRect(), row.getBoundingClientRect()]
        row.scrollBy({ left: (box.left + box.right - all.left - all.right) / 2 })
      }
    }
  },
  { rootMargin: '-40% 0px -60% 0px' },
)
for (const part of [first, ...parts.keys()]) watcher.observe(part)

/* The edge of a row says that there is more. With large letters, the other pages need more room than a phone has, too. */
for (const one of [row, document.querySelector('#bar .sites')!]) {
  const soften = (): void => {
    one.classList.toggle('before', one.scrollLeft > 1)
    one.classList.toggle('after', one.scrollLeft + one.clientWidth < one.scrollWidth - 1)
  }
  one.addEventListener('scroll', soften, { passive: true })
  new ResizeObserver(soften).observe(one)
}
