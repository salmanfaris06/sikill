import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { prerender, siteAddress } from './html.js'

export default defineConfig({
  base: './',
  plugins: [react(), prerender(), siteAddress(process.env.SITE_URL)],
  build: {
    rolldownOptions: {
      input: ['index.html', '404.html'].map(page => resolve(import.meta.dirname, page)),
    },
  },
})
