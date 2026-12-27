// The languages in the menu of the bar: a link keeps the part of the page that one sees, and a choice is kept for the next visit.
import { matchLocale } from 'whisper-i18n'
import { CHOICE } from '../choice.ts'

const menu = document.querySelector<HTMLDetailsElement>('#languages')!
const whole = menu.closest<HTMLDetailsElement>('#more')!
// In a low window, all of them may be below the lower edge of the menu.
menu.addEventListener('toggle', () => menu.open && menu.closest('.menu')!.scrollTo(0, menu.offsetTop))
// Who opens the menu again finds it as it was at first.
whole.addEventListener('toggle', () => whole.open || (menu.open = false))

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
const here = languages.find((link) => link.hasAttribute('aria-current'))!
/** Only one line is the current one: "Auto", if nothing else is chosen and the page is in the language of the browser, or else the language itself. */
const mark = (): void => {
  let kept: string | null = null
  try {
    kept = localStorage.getItem(CHOICE)
  } catch {}
  const isAuto = !kept && own === here
  const [now, other] = isAuto ? [auto, here] : [here, auto]
  now.setAttribute('aria-current', 'page')
  other.removeAttribute('aria-current')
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
    if (menu.contains(link)) event.preventDefault()
  })
}
