// The bar at the top says which part of the page one sees. It needs no table, so it also works without the 3D picture.
const root = document.documentElement
const links = [...document.querySelectorAll<HTMLAnchorElement>('#bar .parts a')]
const parts = new Map(links.map((link) => [document.querySelector(link.hash)!.closest('section')!, link] as const))
const first = document.querySelector('#hero')!

/* One line across the window decides. It lies a little above the middle, where the heading of a new part stands when one begins to read it. */
const watcher = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (target === first) root.toggleAttribute('data-past', !isIntersecting)
      const link = parts.get(target as HTMLElement)
      if (isIntersecting) link?.setAttribute('aria-current', 'true')
      else link?.removeAttribute('aria-current')
    }
  },
  { rootMargin: '-40% 0px -60% 0px' },
)
for (const part of [first, ...parts.keys()]) watcher.observe(part)
