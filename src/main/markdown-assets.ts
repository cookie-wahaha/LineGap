import { protocol } from 'electron'
import { promises as fs } from 'node:fs'
import { extname } from 'node:path'

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon'
}

const MAX_ASSET_BYTES = 50 * 1024 * 1024

export function isAllowedAssetPath(path: string): boolean {
  return Boolean(MIME_TYPES[extname(path).toLowerCase()])
}

export function registerAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'mdasset',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true
      }
    }
  ])
}

export function installAssetProtocol(): void {
  protocol.handle('mdasset', async (request) => {
    const url = new URL(request.url)

    if (url.hostname !== 'local') {
      return new Response('Not found', { status: 404 })
    }

    const path = url.searchParams.get('p')
    if (!path || !isAllowedAssetPath(path)) {
      return new Response('Not found', { status: 404 })
    }

    try {
      const info = await fs.stat(path)
      if (!info.isFile() || info.size > MAX_ASSET_BYTES) {
        return new Response('Not found', { status: 404 })
      }

      const data = await fs.readFile(path)
      return new Response(data, {
        headers: {
          'content-type': MIME_TYPES[extname(path).toLowerCase()],
          'cache-control': 'no-cache'
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}
