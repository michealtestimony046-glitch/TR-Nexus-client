import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';

const routeMeta = {
  '/about': ['About T&R Labs', 'Learn about T&R Labs testing participation and QA support.'],
  '/services': ['T&R Labs Services', 'Compare testing and QA services from T&R Labs.'],
  '/faq': ['T&R Labs FAQ', 'Answers about T&R Labs testing support and services.'],
  '/blog': ['T/R Labs Blog | Google Play Testing Guides', 'Practical guides about Google Play Closed Testing, Android app testing, tester coordination, and launch preparation.'],
  '/blog/google-play-closed-testing-requirements': ['Google Play Closed Testing Requirements: 12 Testers, 14 Days & Production Access | T/R Labs', "Learn how Google's 12-tester, 14-day closed testing requirement works, how to organize participation, and what to prepare before requesting production access."],
  '/contact': ['Contact T&R Labs', 'Contact T&R Labs about your app testing needs.'],
  '/streak-checker': ['Streak Checker | T&R Labs', 'Check whether your Google Play 14-day testing streak is safe, simulate tester dropouts, and keep a daily log.'],
  '/my-tests': ['My Tests | T&R Labs', 'Save apps in My Tests, log daily tester counts, simulate dropouts, and check whether your 14-day streak is safe.'],
  '/portal': ['Client Portal | T&R Labs', 'View T&R Labs project updates and support.'],
  '/intake': ['Service Intake | T&R Labs', 'Submit a service request to T&R Labs.'],
  '/login': ['Sign in | T&R Labs', 'Sign in to your T&R Labs account.'],
  '/settings': ['Account Settings | T&R Labs', 'Manage your T&R Labs account settings.'],
  '/setters': ['Setters Wanted | T&R Labs', 'Become a T&R Labs setter and earn based on qualified leads.']
};
const socialTags = (url, title, description, checker = false) => {
  const isArticle = url.startsWith('/blog/') && url !== '/blog';
  const image = checker ? 'https://portal.trlabs.tech/og-streak-checker.png' : 'https://portal.trlabs.tech/og-image.png?v=2';
  const alt = checker ? 'Streak Checker by T&R Labs: check whether a Google Play 14-day streak is safe, simulate tester dropouts, and keep a daily log.' : 'T&R Labs: Google Play testing support with real testers and daily streak monitoring.';
  const jsonLd = isArticle ? `<script type=\"application/ld+json\">${JSON.stringify([
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'T/R Labs', url: 'https://portal.trlabs.tech', logo: 'https://portal.trlabs.tech/logo.png' },
    { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: title, description, url: `https://portal.trlabs.tech${url}`, datePublished: '2026-12-15', dateModified: '2026-12-15', author: { '@type': 'Organization', name: 'T/R Labs' }, publisher: { '@type': 'Organization', name: 'T/R Labs', url: 'https://portal.trlabs.tech' }, image },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://portal.trlabs.tech' }, { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://portal.trlabs.tech/blog' }, { '@type': 'ListItem', position: 3, name: title, item: `https://portal.trlabs.tech${url}` }] },
  ])}</script>` : '';
  return `<title>${title}</title><link rel="canonical" href="https://portal.trlabs.tech${url}"><meta name="description" content="${description}"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:type" content="${isArticle ? 'article' : 'website'}"><meta property="og:url" content="https://portal.trlabs.tech${url}"><meta property="og:image" content="${image}"><meta property="og:image:alt" content="${alt}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}">${jsonLd}`;
};

// API_URL can be overridden in dev via .env (e.g. API_URL=http://localhost:3001)
// On Vercel this proxy is never used — the frontend calls VITE_API_URL directly.
const API_PROXY_TARGET = process.env.API_URL || 'http://localhost:3001';

export default defineConfig({
  plugins: [
    react(),
    { name: 'route-social-metadata', closeBundle() { const root = path.resolve('dist'); const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); for (const [route, [title, description]] of Object.entries(routeMeta)) { const dir = path.join(root, route.slice(1)); fs.mkdirSync(dir, { recursive: true }); const cleaned = index.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<link rel="canonical"[^>]*>/g, '').replace(/<meta(?=[^>]*(?:property|name)="(?:og:[^"]+|twitter:[^"]+)|name="description")[^>]*>/g, ''); const html = cleaned.replace('</head>', `${socialTags(route, title, description, route === '/streak-checker')}\n</head>`); fs.writeFileSync(path.join(dir, 'index.html'), html); } const urls = Object.keys(routeMeta).map((route) => `  <url><loc>https://portal.trlabs.tech${route}</loc></url>`).join('\n'); fs.writeFileSync(path.join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`); } },
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: true,
        type: 'module',
        navigateFallback: 'index.html',
      },
      includeAssets: ['favicon.svg', 'logo.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'T&R Labs',
        short_name: 'T&R Labs',
        description: 'Real-user app testing, Google Play closed-testing support, TestFlight participation, and QA reports.',
        theme_color: '#0b0f19',
        background_color: '#0b0f19',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
        ]
      },
      workbox: {
        cacheId: 'tr-agency-v2',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: { cacheName: 'images', expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 } }
          }
        ]
      }
    })
  ],
  server: {
    host: '0.0.0.0',
    port: 5000,
    allowedHosts: true,
    hmr: { clientPort: 443 },
    proxy: {
      '/api': {
        target: API_PROXY_TARGET,
        changeOrigin: true,
      }
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 5000,
    allowedHosts: true
  }
});
