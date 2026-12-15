import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeArticle } from './src/blog-frontmatter.js';

const staticRouteMeta = {
  '/about': ['About T&R Labs', 'Learn about T&R Labs testing participation and QA support.'],
  '/services': ['T&R Labs Services', 'Compare testing and QA services from T&R Labs.'],
  '/faq': ['T&R Labs FAQ', 'Answers about T&R Labs testing support and services.'],
  '/blog': ['T/R Labs Blog | Google Play Testing Guides', 'Practical guides about Google Play Closed Testing, Android app testing, tester coordination, and launch preparation.'],
  '/contact': ['Contact T&R Labs', 'Contact T&R Labs about your app testing needs.'],
  '/streak-checker': ['Streak Checker | T&R Labs', 'Check whether your Google Play 14-day testing streak is safe, simulate tester dropouts, and keep a daily log.'],
  '/my-tests': ['My Tests | T&R Labs', 'Save apps in My Tests, log daily tester counts, simulate dropouts, and check whether your 14-day streak is safe.'],
  '/portal': ['Client Portal | T&R Labs', 'View T&R Labs project updates and support.'],
  '/intake': ['Service Intake | T&R Labs', 'Submit a service request to T&R Labs.'],
  '/login': ['Sign in | T&R Labs', 'Sign in to your T&R Labs account.'],
  '/settings': ['Account Settings | T&R Labs', 'Manage your T&R Labs account settings.'],
  '/setters': ['Setters Wanted | T&R Labs', 'Become a T&R Labs setter and earn based on qualified leads.']
};

function publishedContentArticles() {
  const contentDir = path.resolve('src/content');
  if (!fs.existsSync(contentDir)) return [];
  return fs.readdirSync(contentDir).filter((name) => name.endsWith('.md')).map((name) => normalizeArticle(fs.readFileSync(path.join(contentDir, name), 'utf8'), path.join('src/content', name))).filter((article) => article.isPublished);
}

const contentArticles = publishedContentArticles();
const routeMeta = { ...staticRouteMeta, ...Object.fromEntries(contentArticles.map((article) => [`/blog/${article.slug}`, [article.seoTitle, article.metaDescription, article]])) };
const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const socialTags = (url, title, description, checker = false, article = null) => {
  const isArticle = Boolean(article);
  const image = article?.ogImage || (checker ? 'https://portal.trlabs.tech/og-streak-checker.png' : 'https://portal.trlabs.tech/og-image.png?v=2');
  const ogTitle = article?.ogTitle || title;
  const ogDescription = article?.ogDescription || description;
  const articleJsonLd = isArticle ? `<script type="application/ld+json">${JSON.stringify([
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'T/R Labs', url: 'https://portal.trlabs.tech', logo: 'https://portal.trlabs.tech/logo.png' },
    { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: article.title, description: article.metaDescription, url: article.canonical, mainEntityOfPage: article.canonical, datePublished: article.published, dateModified: article.updated, author: { '@type': 'Organization', name: article.author, url: 'https://portal.trlabs.tech' }, publisher: { '@type': 'Organization', name: 'T/R Labs', url: 'https://portal.trlabs.tech', logo: { '@type': 'ImageObject', url: 'https://portal.trlabs.tech/logo.png' } }, image: article.ogImage, articleSection: article.category, keywords: article.keywords },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://portal.trlabs.tech' }, { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://portal.trlabs.tech/blog' }, { '@type': 'ListItem', position: 3, name: article.title, item: article.canonical }] },
  ])}</script>` : '';
  return `<title>${escapeHtml(title)}</title><link rel="canonical" href="https://portal.trlabs.tech${url}"><meta name="description" content="${escapeHtml(description)}"><meta name="keywords" content="${escapeHtml(article?.keywords?.join(', ') || '')}"><meta property="og:title" content="${escapeHtml(ogTitle)}"><meta property="og:description" content="${escapeHtml(ogDescription)}"><meta property="og:type" content="${isArticle ? 'article' : 'website'}"><meta property="og:url" content="https://portal.trlabs.tech${url}"><meta property="og:image" content="${escapeHtml(image)}"><meta property="og:image:alt" content="T/R Labs publication"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(ogTitle)}"><meta name="twitter:description" content="${escapeHtml(ogDescription)}"><meta name="twitter:image" content="${escapeHtml(image)}">${articleJsonLd}`;
};

// API_URL can be overridden in dev via .env (e.g. API_URL=http://localhost:3001)
// On Vercel this proxy is never used — the frontend calls VITE_API_URL directly.
const API_PROXY_TARGET = process.env.API_URL || 'http://localhost:3001';

export default defineConfig({
  plugins: [
    react(),
    { name: 'route-social-metadata', closeBundle() { const root = path.resolve('dist'); const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); for (const [route, [title, description, article]] of Object.entries(routeMeta)) { const dir = path.join(root, route.slice(1)); fs.mkdirSync(dir, { recursive: true }); const cleaned = index.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<link rel="canonical"[^>]*>/g, '').replace(/<meta(?=[^>]*(?:property|name)="(?:og:[^"]+|twitter:[^"]+)|name="description"|name="keywords")[^>]*>/g, ''); const html = cleaned.replace('</head>', `${socialTags(route, title, description, route === '/streak-checker', article)}\n</head>`); fs.writeFileSync(path.join(dir, 'index.html'), html); } const urls = Object.keys(routeMeta).map((route) => `  <url><loc>https://portal.trlabs.tech${route}</loc></url>`).join('\n'); fs.writeFileSync(path.join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`); } },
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
