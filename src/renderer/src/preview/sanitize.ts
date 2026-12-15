import DOMPurify from 'dompurify'

const FORBID_TAGS = [
  'script',
  'iframe',
  'object',
  'embed',
  'form',
  'style',
  'link',
  'meta',
  'base'
]

export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: {
      html: true,
      mathMl: true,
      svg: true
    },
    FORBID_TAGS,
    FORBID_ATTR: ['srcdoc']
  })
}
