import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2026-01-01',
  devtools: { enabled: false },
  css: ['~/assets/css/main.css'],
  nitro: {
    experimental: { websocket: true },
  },
  components: [{ path: '~/components', pathPrefix: false }],
  routeRules: {
    // Rooms are fully client-driven over Socket.IO.
    '/room/**': { ssr: false },
  },
  vite: {
    plugins: [tailwindcss()],
    // Pre-bundled so the first dev page load doesn't trigger a reload.
    optimizeDeps: { include: ['socket.io-client', 'qrcode'] },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'ru' },
      title: 'PlayGames',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'Настольные игры для компании прямо в браузере' },
        { name: 'theme-color', content: '#fff7ed' },
      ],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&display=swap&subset=cyrillic',
        },
      ],
    },
  },
})
