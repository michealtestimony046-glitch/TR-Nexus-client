# Publish a T/R Labs blog article from a phone

The blog is content-file driven. To add an article, create or copy one Markdown file in `src/content/`; do not edit `src/pages/Blog.jsx` or `vite.config.js`.

## GitHub mobile workflow

1. Open the `TR-Nexus-client` repository in GitHub on your phone.
2. Open `src/content/ARTICLE_TEMPLATE.md`, tap the three-dot menu, and choose **Copy path** or **Copy file**. Create a new file in `src/content/`, for example `android-app-testing-checklist.md`.
3. Replace every frontmatter value with the article's metadata. The `slug` must be lowercase and match the final URL. Set `canonical` to `https://portal.trlabs.tech/blog/<slug>`.
4. Replace the template body with the finished Markdown article. Keep `status: draft` and `draft: true` while editing.
5. When it is ready, change only `status: published` and `draft: false`, then commit the file to `main` (or open a pull request if your team reviews changes).
6. The next production build automatically discovers the file and generates the blog card, `/blog/<slug>` route, static HTML metadata, JSON-LD, related-article links, and sitemap entry. Draft files are excluded from all of them.

## Required frontmatter

The template lists every supported field: `slug`, `title`, `excerpt`, `description`, `seoTitle`, `metaDescription`, `canonical`, `ogTitle`, `ogDescription`, `ogImage`, `published`, `updated`, `category`, `keywords`, `author`, `readingTime`, `status`, and `draft`.

Before publishing from a phone, use GitHub's file preview to check the frontmatter indentation and confirm there is exactly one opening and closing `---` fence. A file without valid published frontmatter remains excluded by default.
