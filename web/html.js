import react from '@vitejs/plugin-react'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { createServer } from 'vite'

const stage = '<div id="stage"></div>'
const isHome = html => html.includes('property="og:image"')

/** The hashed name of a source file in this build. */
function builtName(bundle, source) {
  const file = Object.values(bundle).find(entry => entry.originalFileNames?.includes(source))
  if (!file) throw new Error(`${source} is missing from the build.`)
  return file.fileName
}

async function renderHome(root) {
  const server = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    plugins: [react()],
    // Node can't import the font licenses, so Vite handles them.
    ssr: { noExternal: [/^@fontsource/] },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  try {
    const { default: App } = await server.ssrLoadModule('/src/App.jsx')
    return renderToString(createElement(App))
  } finally {
    await server.close()
  }
}

/** Writes the homepage content into index.html, so crawlers that skip JavaScript can read it. */
export function prerender() {
  let root
  return {
    name: 'prerender',
    apply: 'build',
    configResolved(config) { root = config.root },
    transformIndexHtml: {
      order: 'post',
      async handler(html, { bundle }) {
        if (!isHome(html)) return
        if (!html.includes(stage)) throw new Error(`index.html needs ${stage} for the prerendered homepage.`)
        const home = await renderHome(root)
        const linked = home.replace(/"\/(src\/[^"?]+)"/g, (_, source) => `"./${builtName(bundle, source)}"`)
        return html.replace(stage, () => `<div id="stage">${linked}</div>`)
      },
    },
  }
}

/** Search engines and link previews need absolute addresses, but the build uses relative ones. `site` is the public homepage. */
export function siteAddress(site) {
  const home = site && new URL(site.endsWith('/') ? site : `${site}/`)
  return {
    name: 'site-address',
    apply: 'build',
    buildStart() {
      if (!home) this.warn('SITE_URL is not set. The build has no canonical address or sitemap, and link previews may not show an image.')
    },
    generateBundle() {
      if (!home) return
      const sitemap = new URL('sitemap.xml', home).href
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${home.href}</loc></url>\n</urlset>\n`,
      })
      // Crawlers only read robots.txt at the root of a domain.
      if (home.pathname === '/') this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`,
      })
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!home || !isHome(html)) return
        // The tag still holds a placeholder here, so read the hashed name from the bundle.
        const image = new URL(builtName(bundle, 'src/og.png'), home).href
        return {
          html: html.replace(/(property="og:image" content=")[^"]+/, (_, tag) => tag + image),
          tags: [
            { tag: 'link', attrs: { rel: 'canonical', href: home.href }, injectTo: 'head' },
            { tag: 'meta', attrs: { property: 'og:url', content: home.href }, injectTo: 'head' },
          ],
        }
      },
    },
  }
}
