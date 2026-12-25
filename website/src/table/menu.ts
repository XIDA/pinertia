// The menu of languages: it closes like any other menu, a link keeps the part of the page that one sees, and a choice is kept for the next visit.
import { matchLocale } from 'whisper-i18n'
import { CHOICE } from '../choice.ts'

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

/** The first line of the menu follows the browser and says which language that is. It decides as src/components/FirstVisit.astro does, and without a script it is not there. */
const auto = menu.querySelector<HTMLAnchorElement>('#auto')!
const languages = [...menu.querySelectorAll<HTMLAnchorElement>('a[lang]')]
const tag = matchLocale(navigator.languages ?? [], languages.map(({ hreflang }) => hreflang))
/** English comes first in the menu, and is for everybody else. */
const own = languages.find(({ hreflang }) => hreflang === tag) ?? languages[0]!
const name = auto.querySelector('span')!
name.textContent = own.textContent
name.lang = auto.hreflang = own.hreflang
auto.href = own.href
auto.parentElement!.hidden = false
/** The language of this page. */
const here = languages.find(({ ariaCurrent }) => ariaCurrent)!
/** Only one line is the current one: "Auto", if nothing else is chosen and the page is in the language of the browser, or else the language itself. */
const mark = (): void => {
  let kept: string | null = null
  try {
    kept = localStorage.getItem(CHOICE)
  } catch {}
  const isAuto = !kept && own === here
  auto.ariaCurrent = isAuto ? 'page' : null
  here.ariaCurrent = isAuto ? null : 'page'
}
mark()

/** The last part of the page that begins above the middle of the window. None on the first screen. */
const partNow = (): string => [...document.querySelectorAll<HTMLElement>('main > section[id], #get')].findLast((part) => part.getBoundingClientRect().top < innerHeight / 2)?.id ?? ''

for (const link of [auto, ...document.querySelectorAll<HTMLAnchorElement>('.languages a[lang], .languages-list a')]) {
  // Before the browser follows it, also into a new tab.
  for (const type of ['pointerdown', 'click']) link.addEventListener(type, () => (link.hash = partNow()))
  link.addEventListener('click', (event) => {
    try {
      if (link === auto) localStorage.removeItem(CHOICE)
      else localStorage.setItem(CHOICE, link.hreflang)
    } catch {}
    if (link.hreflang !== here.hreflang) return
    // The page is there already.
    mark()
    if (!menu.contains(link)) return
    event.preventDefault()
    menu.open = false
    // After a click with the mouse, the space bar belongs to the flippers.
    if (event.detail === 0) menu.querySelector('summary')!.focus()
  })
}
