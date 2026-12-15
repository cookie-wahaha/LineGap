import { resolveLocalTarget, toAssetUrl } from '@shared/paths'

const EXTERNAL_IMAGE = /^(?:https?:|data:|blob:|mdasset:)/i

export function rewritePreviewAssets(html: string, docPath: string): string {
  const template = document.createElement('template')
  template.innerHTML = html

  for (const image of Array.from(template.content.querySelectorAll('img'))) {
    const src = image.getAttribute('src')?.trim() ?? ''

    if (!src) {
      image.removeAttribute('src')
      continue
    }

    if (EXTERNAL_IMAGE.test(src)) {
      image.setAttribute('loading', 'lazy')
      image.setAttribute('decoding', 'async')
      continue
    }

    const target = resolveLocalTarget(docPath, src)
    if (!target) {
      image.removeAttribute('src')
      continue
    }

    image.setAttribute('src', toAssetUrl(target.absolutePath))
    image.setAttribute('loading', 'lazy')
    image.setAttribute('decoding', 'async')
  }

  for (const table of Array.from(template.content.querySelectorAll('table'))) {
    const wrapper = document.createElement('div')
    wrapper.className = 'table-wrap'
    table.replaceWith(wrapper)
    wrapper.appendChild(table)
  }

  return template.innerHTML
}
