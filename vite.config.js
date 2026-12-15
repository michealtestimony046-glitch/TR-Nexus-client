import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { normalizeArticle, SITE_URL } from './src/blog-frontmatter.js';

const publicRouteMeta = {
  '/': ['T&R Labs | Google Play App Testing & Launch Support', 'T&R Labs helps developers prepare for Google Play launch with real-user closed testing, tester coordination and practical QA support.'],
  '/about': ['About T&R Labs', 'Learn about T&R Labs testing participation and QA support.'],
  '/services': ['T&R Labs Services', 'Compare testing and QA services from T&R Labs.'],
  '/faq': ['T&R Labs FAQ', 'Answers about T&R Labs testing support and services.'],
  '/blog': ['T/R Labs Blog | Google Play Testing Guides', 'Practical guides about Google Play Closed Testing, Android app testing, tester coordination, and launch preparation.'],
  '/contact': ['Contact T&R Labs', 'Contact T&R Labs about your app testing needs.'],
  '/streak-checker': ['Streak Checker | T&R Labs', 'Check whether your Google Play 14-day testing streak is safe, simulate tester dropouts, and keep a daily log.'],
  '/setters': ['Setters Wanted | T&R Labs', 'Become a T&R Labs setter and earn based on qualified leads.'],
};

const privateAppRoutes = {
  '/my-tests': 'My Tests | T&R Labs',
  '/portal': 'Client Portal | T&R Labs',
  '/intake': 'Service Intake | T&R Labs',
  '/login': 'Sign in | T&R Labs',
  '/settings': 'Account Settings | T&R Labs',
  '/auth/callback': 'Signing in | T&R Labs',
  '/admin': 'Admin | T&R Labs',
  '/admin/setters': 'Admin | T&R Labs',
};

function publishedContentArticles() {
  const contentDir = path.resolve('src/content');
  if (!fs.existsSync(contentDir)) return [];
  return fs.readdirSync(contentDir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => normalizeArticle(fs.readFileSync(path.join(contentDir, name), 'utf8'), path.join('src/content', name)))
    .filter((article) => article.isPublished);
}

const contentArticles = publishedContentArticles();
const routeMeta = {
  ...Object.fromEntries(Object.entries(publicRouteMeta).map(([route, meta]) => [route, [...meta, null]])),
  ...Object.fromEntries(contentArticles.map((article) => [`/blog/${article.slug}`, [article.seoTitle, article.metaDescription, article]])),
};
const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeXml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const serializeJsonLd = (value) => JSON.stringify(value).split('<').join(String.fromCharCode(92) + 'u003c');

function socialTags(route, title, description, article = null) {
  const isArticle = Boolean(article);
  const canonical = article?.canonical || `${SITE_URL}${route}`;
  const image = article?.ogImage || (route === '/streak-checker' ? `${SITE_URL}/og-streak-checker.png` : `${SITE_URL}/og-image.png?v=2`);
  const ogTitle = article?.ogTitle || title;
  const ogDescription = article?.ogDescription || description;
  const keywords = article?.keywords?.join(', ') || 'Google Play closed testing, Android app testing, app testing services, T&R Labs';
  const articleJsonLd = isArticle ? `<script type="application/ld+json">${serializeJsonLd([
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'T/R Labs', url: SITE_URL, logo: `${SITE_URL}/logo.png` },
    { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: article.title, description: article.metaDescription, url: canonical, mainEntityOfPage: canonical, datePublished: article.published, dateModified: article.updated, author: { '@type': 'Organization', name: article.author, url: SITE_URL }, publisher: { '@type': 'Organization', name: 'T/R Labs', url: SITE_URL, logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo.png` } }, image: article.ogImage, articleSection: article.category, keywords: article.keywords },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` }, { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/blog` }, { '@type': 'ListItem', position: 3, name: article.title, item: canonical }] },
  ])}</script>` : '';
  return `<title>${escapeHtml(title)}</title><link rel="canonical" href="${escapeHtml(canonical)}"><meta name="description" content="${escapeHtml(description)}"><meta name="keywords" content="${escapeHtml(keywords)}"><meta property="og:site_name" content="T/R Labs"><meta property="og:title" content="${escapeHtml(ogTitle)}"><meta property="og:description" content="${escapeHtml(ogDescription)}"><meta property="og:type" content="${isArticle ? 'article' : 'website'}"><meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:image" content="${escapeHtml(image)}"><meta property="og:image:alt" content="T/R Labs publication"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(ogTitle)}"><meta name="twitter:description" content="${escapeHtml(ogDescription)}"><meta name="twitter:image" content="${escapeHtml(image)}">${articleJsonLd}`;
}

function cleanSeoMetadata(html) {
  return html
    .replace(new RegExp('<title>.*?</title>', 'gi'), '')
    .replace(new RegExp('<link rel="canonical"[^>]*>', 'gi'), '')
    .replace(new RegExp('<meta (?:name|property)="(?:description|keywords|robots|og:[^"]+|twitter:[^"]+)"[^>]*>', 'gi'), '');
}

function outputPath(root, route) {
  return route === '/' ? path.join(root, 'index.html') : path.join(root, route.slice(1), 'index.html');
}

function createPrivateShell(template, title) {
  const cleaned = cleanSeoMetadata(template);
  return cleaned.replace('</head>', `<title>${escapeHtml(title)}</title><meta name="robots" content="noindex, nofollow"></head>`);
}

// API_URL can be overridden in dev via .env (e.g. API_URL=http://localhost:3001).
// On Vercel this proxy is never used — the frontend calls VITE_API_URL directly.
const API_PROXY_TARGET = process.env.API_URL || 'http://localhost:3001';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'route-social-metadata-and-prerender',
      closeBundle() {
        const root = path.resolve('dist');
        const template = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

        for (const [route, [title, description, article]] of Object.entries(routeMeta)) {
          const file = outputPath(root, route);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          const html = cleanSeoMetadata(template).replace('</head>', `${socialTags(route, title, description, article)}</head>`);
          fs.writeFileSync(file, html);
        }

        const privateShell = createPrivateShell(template, 'T&R Labs private area');
        fs.writeFileSync(path.join(root, 'private-shell.html'), privateShell);
        for (const [route, title] of Object.entries(privateAppRoutes)) {
          const file = outputPath(root, route);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, createPrivateShell(template, title));
        }

        const newline = String.fromCharCode(10);
        const sitemapUrls = Object.entries(routeMeta).map(([route, [, , article]]) => {
          const loc = `${SITE_URL}${route}`;
          const lastmod = article?.updated ? `<lastmod>${escapeXml(article.updated)}</lastmod>` : '';
          return `  <url><loc>${escapeXml(loc)}</loc>${lastmod}</url>`;
        }).join(newline);
        const sitemap = `<?xml version="1.0" encoding="UTF-8"?>${newline}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${newline}${sitemapUrls}${newline}</urlset>${newline}`;
        fs.writeFileSync(path.join(root, 'sitemap.xml'), sitemap);

        execFileSync(process.execPath, [path.resolve('scripts/prerender-public-pages.mjs')], { cwd: process.cwd(), stdio: 'inherit' });
      },
    },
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
