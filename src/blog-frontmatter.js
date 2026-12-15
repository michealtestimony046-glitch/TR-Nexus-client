const SITE_URL = "https://portal.trlabs.tech";

function unquote(value) {
  const trimmed = value.trim();
  if ((trimmed.startsWith("\"") && trimmed.endsWith("\"")) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) return trimmed.slice(1, -1);
  return trimmed;
}

function parseValue(value) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try { return JSON.parse(trimmed.replace(/'/g, '"')); } catch { return trimmed.slice(1, -1).split(",").map((item) => unquote(item)).filter(Boolean); }
  }
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  return unquote(trimmed);
}

export function parseFrontmatter(markdown) {
  const normalized = markdown.replace(/\r/g, "");
  if (!normalized.startsWith("---\n")) return { data: {}, body: normalized };
  const end = normalized.indexOf("\n---", 4);
  if (end === -1) return { data: {}, body: normalized };
  const header = normalized.slice(4, end);
  const data = {};
  let activeListKey = null;
  for (const line of header.split("\n")) {
    const listItem = line.match(/^\s+-\s+(.+)$/);
    if (listItem && activeListKey) { data[activeListKey].push(parseValue(listItem[1])); continue; }
    const match = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (!rawValue.trim()) { data[key] = []; activeListKey = key; } else { data[key] = parseValue(rawValue); activeListKey = null; }
  }
  return { data, body: normalized.slice(end + 4).replace(/^\n/, "") };
}

export function normalizeArticle(markdown, sourcePath = "") {
  const { data, body } = parseFrontmatter(markdown);
  const slug = String(data.slug || sourcePath.split("/").pop()?.replace(/\.md$/, "") || "").trim();
  const title = String(data.title || "").trim();
  const status = String(data.status || (data.draft === true || !title ? "draft" : "published")).toLowerCase();
  const canonical = String(data.canonical || `${SITE_URL}/blog/${slug}`).replace(/\/$/, "");
  const description = String(data.metaDescription || data.description || data.excerpt || "").trim();
  return {
    ...data,
    slug,
    title,
    excerpt: String(data.excerpt || description).trim(),
    description,
    seoTitle: String(data.seoTitle || `${title} | T/R Labs`).trim(),
    metaDescription: description,
    canonical,
    ogTitle: String(data.ogTitle || data.seoTitle || title).trim(),
    ogDescription: String(data.ogDescription || description).trim(),
    ogImage: String(data.ogImage || `${SITE_URL}/og-image.png?v=2`).trim(),
    author: String(data.author || "T/R Labs").trim(),
    published: String(data.published || data.datePublished || "").trim(),
    updated: String(data.updated || data.dateModified || data.published || "").trim(),
    category: String(data.category || "General").trim(),
    readingTime: String(data.readingTime || "").trim(),
    keywords: Array.isArray(data.keywords) ? data.keywords.map(String) : [],
    status,
    isPublished: status === "published" && data.draft !== true,
    content: body,
    sourcePath,
  };
}

export function sortArticles(articles) {
  return [...articles].sort((a, b) => String(b.published).localeCompare(String(a.published)));
}

export { SITE_URL };
