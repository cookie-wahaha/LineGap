import MarkdownIt from 'markdown-it'
import anchor from 'markdown-it-anchor'
import taskLists from 'markdown-it-task-lists'
import footnote from 'markdown-it-footnote'
import texmath from 'markdown-it-texmath'
import katex from 'katex'
import hljs from 'highlight.js/lib/common'
import { slugifyHeading } from './slug'
import { sanitizeHtml } from './sanitize'

const md = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: false,
  typographer: false
})

md.use(anchor, {
  slugify: slugifyHeading,
  tabIndex: false,
  level: [1, 2, 3, 4, 5, 6]
})

md.use(taskLists, {
  enabled: true,
  label: true,
  labelAfter: true
})

md.use(footnote)

md.use(texmath, {
  engine: katex,
  delimiters: 'dollars',
  katexOptions: {
    throwOnError: false,
    strict: 'ignore'
  }
})

md.renderer.rules.fence = (tokens, idx) => {
  const token = tokens[idx]
  const info = token.info ? token.info.trim().split(/\s+/)[0] : ''

  if (info === 'mermaid') {
    const source = md.utils.escapeHtml(token.content)
    return `<div class="mermaid-block"><pre class="mermaid-src">${source}</pre></div>\n`
  }

  if (info && hljs.getLanguage(info)) {
    const highlighted = hljs.highlight(token.content, {
      language: info,
      ignoreIllegals: true
    }).value
    const safeInfo = md.utils.escapeHtml(info)
    return `<pre class="code-block" data-lang="${safeInfo}"><code class="hljs language-${safeInfo}">${highlighted}</code></pre>\n`
  }

  return `<pre class="code-block"><code class="hljs">${md.utils.escapeHtml(token.content)}</code></pre>\n`
}

export interface RenderOptions {
  dark?: boolean
}

export function renderMarkdown(source: string, _options: RenderOptions = {}): string {
  return sanitizeHtml(md.render(source))
}
