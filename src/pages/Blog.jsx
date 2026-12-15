import React, { useEffect, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { normalizeArticle, SITE_URL, sortArticles } from "../blog-frontmatter.js";

const rawArticleFiles = import.meta.glob("../content/*.md", { query: "?raw", import: "default", eager: true });
const ARTICLES = sortArticles(Object.entries(rawArticleFiles).map(([sourcePath, markdown]) => normalizeArticle(markdown, sourcePath)).filter((article) => article.isPublished));
const HEADING_RE = /^(#{2,3})\s+(.+)$/;

function slugify(value) { return value.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-"); }

function inlineMarkdown(value) {
  const tokens = [];
  const stash = (node) => `\u0000${tokens.push(node) - 1}\u0000`;
  let text = value.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => stash(<a href={href} target="_blank" rel="noopener noreferrer" key={href}>{label}</a>));
  text = text.replace(/\*\*([^*]+)\*\*/g, (_, content) => stash(<strong key={content}>{content}</strong>));
  text = text.replace(/\*([^*]+)\*/g, (_, content) => stash(<em key={content}>{content}</em>));
  return text.split(/(\u0000\d+\u0000)/g).map((part, index) => { const match = part.match(/^\u0000(\d+)\u0000$/); return match ? React.cloneElement(tokens[Number(match[1])], { key: index }) : part; });
}

export function parseMarkdown(markdown) {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const blocks = []; let paragraph = []; let list = [];
  const flushParagraph = () => { if (paragraph.length) { blocks.push({ type: "p", text: paragraph.join(" ") }); paragraph = []; } };
  const flushList = () => { if (list.length) { blocks.push({ type: "list", items: list }); list = []; } };
  for (const line of lines) {
    if (!line.trim()) { flushParagraph(); flushList(); continue; }
    if (/^\*Updated:/.test(line)) { flushParagraph(); flushList(); continue; }
    if (/^#\s+/.test(line)) { flushParagraph(); flushList(); if (blocks.length === 0) continue; }
    const heading = line.match(HEADING_RE);
    if (heading) { flushParagraph(); flushList(); blocks.push({ type: "heading", level: heading[1].length, text: heading[2] }); continue; }
    if (/^- \[[ xX]\]\s+/.test(line) || /^[-*]\s+/.test(line)) { flushParagraph(); const checked = /^- \[[xX]\]/.test(line); list.push({ text: line.replace(/^- (?:\[[ xX]\]\s+)?/, ""), checked }); continue; }
    if (/^\*[^*].*\*$/.test(line)) { flushParagraph(); flushList(); blocks.push({ type: "note", text: line.slice(1, -1) }); continue; }
    flushList(); paragraph.push(line.trim());
  }
  flushParagraph(); flushList(); return blocks;
}

function useSeo(article) {
  useEffect(() => {
    const isArticle = Boolean(article);
    const title = article?.seoTitle || "T/R Labs Blog | Google Play Testing Guides";
    const description = article?.metaDescription || "Practical guides about Google Play Closed Testing, Android app testing, tester coordination, and launch preparation from T/R Labs.";
    const canonical = article?.canonical || `${SITE_URL}/blog`;
    const image = article?.ogImage || `${SITE_URL}/og-image.png?v=2`;
    document.title = title;
    const values = { description, keywords: article?.keywords?.join(", ") || "Google Play testing, mobile app testing, launch preparation", "og:title": article?.ogTitle || title, "og:description": article?.ogDescription || description, "og:type": isArticle ? "article" : "website", "og:url": canonical, "og:image": image, "twitter:card": "summary_large_image", "twitter:title": article?.ogTitle || title, "twitter:description": article?.ogDescription || description, "twitter:image": image };
    for (const [key, content] of Object.entries(values)) {
      const attr = key.startsWith("og:") ? "property" : "name";
      let tag = document.querySelector(`meta[${attr}="${key}"]`);
      if (!tag) { tag = document.createElement("meta"); tag.setAttribute(attr, key); document.head.appendChild(tag); }
      tag.content = content;
    }
    let canonicalTag = document.querySelector('link[rel="canonical"]');
    if (!canonicalTag) { canonicalTag = document.createElement("link"); canonicalTag.rel = "canonical"; document.head.appendChild(canonicalTag); }
    canonicalTag.href = canonical;
    const scripts = [];
    if (isArticle) {
      const jsonLd = [
        { "@context": "https://schema.org", "@type": "Organization", name: "T/R Labs", url: SITE_URL, logo: `${SITE_URL}/logo.png` },
        { "@context": "https://schema.org", "@type": "BlogPosting", headline: article.title, description: article.metaDescription, url: article.canonical, mainEntityOfPage: article.canonical, datePublished: article.published, dateModified: article.updated, author: { "@type": "Organization", name: article.author, url: SITE_URL }, publisher: { "@type": "Organization", name: "T/R Labs", url: SITE_URL, logo: { "@type": "ImageObject", url: `${SITE_URL}/logo.png` } }, image: article.ogImage, articleSection: article.category, keywords: article.keywords },
        { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: SITE_URL }, { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog` }, { "@type": "ListItem", position: 3, name: article.title, item: article.canonical }] },
      ];
      jsonLd.forEach((data) => { const script = document.createElement("script"); script.type = "application/ld+json"; script.textContent = JSON.stringify(data); document.head.appendChild(script); scripts.push(script); });
    }
    return () => scripts.forEach((script) => script.remove());
  }, [article]);
}

function BlogHome() {
  useSeo(null);
  const featured = ARTICLES[0];
  return <section className="blog-page page-pad-top"><div className="container">
    <header className="blog-hero"><div className="section-tag">// T/R Labs — Technical publication</div><h1>T/R Labs <span>Blog</span></h1><p>Practical guides about Google Play Closed Testing, mobile app testing, and the work that makes launch preparation easier to manage.</p></header>
    {featured && <><div className="blog-featured-label">Featured article</div><Link className="blog-featured" to={`/blog/${featured.slug}`}><div><div className="blog-kicker">{featured.category}</div><h2>{featured.title}</h2><p>{featured.excerpt}</p><div className="blog-card-meta"><span>{featured.published}</span><span>{featured.readingTime}</span></div></div><span className="blog-arrow" aria-hidden="true">↗</span></Link></>}
    <div className="blog-list-heading"><h2>Latest guides</h2><span>{ARTICLES.length} published {ARTICLES.length === 1 ? "article" : "articles"}</span></div>
    <div className="blog-grid">{ARTICLES.map((article) => <Link className="blog-card" to={`/blog/${article.slug}`} key={article.slug}><div className="blog-kicker">{article.category}</div><h3>{article.title}</h3><p>{article.excerpt}</p><div className="blog-card-meta"><span>{article.published}</span><span>{article.readingTime}</span></div></Link>)}</div>
  </div></section>;
}

function ArticleContent({ markdown }) {
  const blocks = useMemo(() => parseMarkdown(markdown), [markdown]);
  return <div className="article-prose">{blocks.map((block, index) => {
    if (block.type === "heading") { const Tag = block.level === 3 ? "h3" : "h2"; return <Tag id={slugify(block.text)} key={index}>{inlineMarkdown(block.text)}</Tag>; }
    if (block.type === "list") return <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{item.checked && <span className="checkmark" aria-hidden="true">✓</span>}{inlineMarkdown(item.text)}</li>)}</ul>;
    if (block.type === "note") return <p className="article-note" key={index}>{inlineMarkdown(block.text)}</p>;
    return <p key={index}>{inlineMarkdown(block.text)}</p>;
  })}</div>;
}

function ArticlePage({ article }) {
  useSeo(article);
  const headings = parseMarkdown(article.content).filter((block) => block.type === "heading");
  const related = ARTICLES.filter((candidate) => candidate.slug !== article.slug && candidate.category === article.category).slice(0, 3);
  return <section className="article-page page-pad-top"><div className="container">
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><Link to="/blog">Blog</Link><span>/</span><span aria-current="page">{article.category}</span></nav>
    <header className="article-header"><div className="blog-kicker">{article.category}</div><h1>{article.title}</h1><p className="article-dek">{article.description}</p><div className="article-byline"><span>By <strong>{article.author}</strong></span><span>Published {article.published}</span><span>Updated {article.updated}</span><span>{article.readingTime}</span></div></header>
    <div className="article-layout"><aside className="article-toc" aria-label="Table of contents"><div className="toc-label">On this page</div><ol>{headings.map((heading) => <li className={heading.level === 3 ? "toc-sub" : ""} key={heading.text}><a href={`#${slugify(heading.text)}`}>{heading.text}</a></li>)}</ol></aside><main><ArticleContent markdown={article.content} /></main></div>
    {related.length > 0 && <section className="related-articles" aria-labelledby="related-title"><div className="blog-list-heading"><h2 id="related-title">Related articles</h2></div><div className="blog-grid">{related.map((item) => <Link className="blog-card" to={`/blog/${item.slug}`} key={item.slug}><div className="blog-kicker">{item.category}</div><h3>{item.title}</h3><p>{item.excerpt}</p></Link>)}</div></section>}
    <div className="article-footer"><Link to="/services">Explore T/R Labs testing services →</Link><Link to="/blog">Back to all guides</Link></div>
  </div></section>;
}

export default function Blog() {
  const { slug } = useParams();
  const article = ARTICLES.find((item) => item.slug === slug);
  if (slug && !article) return <section className="editorial-page page-pad-top"><div className="container"><h1>Article not found</h1><Link className="btn btn-ghost" to="/blog">Back to the blog</Link></div></section>;
  return article ? <ArticlePage article={article} /> : <BlogHome />;
}
