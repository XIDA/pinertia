// What an app shows of a shared link to the documentation. Starlight gives it the bare title of a page, such as "Brand", and many apps show nothing beside it. So here it names the engine, too, as a tab does.
import { defineRouteMiddleware } from '@astrojs/starlight/route-data'

export const onRequest = defineRouteMiddleware(({ locals }) => {
  const { head } = locals.starlightRoute
  const put = (property: string, content: string): void => {
    head.find(({ attrs }) => attrs?.['property'] === property)!.attrs!['content'] = content
  }
  put('og:title', head.find(({ tag }) => tag === 'title')!.content!)
  put('og:locale', 'en_US')
})
