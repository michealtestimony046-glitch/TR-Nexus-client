import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { StaticRouter } from 'react-router';
import { normalizeArticle } from '../src/blog-frontmatter.js';

const root = process.cwd();
const outputDir = path.join(root, 'dist');
const publicRoutes = ['/', '/about', '/services', '/faq', '/blog', '/contact', '/streak-checker', '/setters'];
const contentDir = path.join(root, 'src/content');
const articleRoutes = fs.readdirSync(contentDir)
  .filter((name) => name.endsWith('.md'))
  .map((name) => normalizeArticle(fs.readFileSync(path.join(contentDir, name), 'utf8'), path.join('src/content', name)))
  .filter((article) => article.isPublished)
  .map((article) => `/blog/${article.slug}`);
const routes = [...publicRoutes, ...articleRoutes];

const vite = await createServer({
  configFile: false,
  root,
  plugins: [react()],
  optimizeDeps: { noDiscovery: true, entries: [] },
  server: { middlewareMode: true, preTransformRequests: false },
  appType: 'custom',
  logLevel: 'silent',
});

try {
  const { default: App } = await vite.ssrLoadModule('/src/App.jsx');
  for (const route of routes) {
    const rendered = renderToStaticMarkup(
      React.createElement(StaticRouter, { location: route }, React.createElement(App)),
    );
    const file = route === '/' ? path.join(outputDir, 'index.html') : path.join(outputDir, route.slice(1), 'index.html');
    let html = fs.readFileSync(file, 'utf8');
    const emptyRoot = '<div id="root"></div>';
    if (!html.includes(emptyRoot)) throw new Error(`Expected an empty React mount in ${file}`);
    html = html.replace(emptyRoot, `<div id="root">${rendered}</div>`);
    fs.writeFileSync(file, html);
    console.log(`Prerendered ${route} (${rendered.length.toLocaleString()} HTML characters)`);
  }
} finally {
  await vite.close();
}
