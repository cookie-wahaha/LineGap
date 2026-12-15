import type { FontFamilySetting, ThemeMeta } from '@shared/types'

export const FONT_STACKS: Record<Exclude<FontFamilySetting, 'theme'>, string> = {
  system:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif",
  serif: "Georgia, 'Noto Serif SC', 'Songti SC', SimSun, serif",
  kai: "'KaiTi', 'STKaiti', 'Kaiti SC', KaiTi, serif"
}

export function resolveFontFamily(
  theme: ThemeMeta | null,
  setting: FontFamilySetting
): string {
  if (setting === 'theme') {
    return theme?.fontFamily ?? FONT_STACKS.system
  }
  return FONT_STACKS[setting]
}

export function buildUserSettingsCss(): string {
  return [
    '.markdown-body {',
    '  font-size: var(--md-font-size) !important;',
    '  max-width: var(--md-content-width) !important;',
    '  font-family: var(--md-font-family) !important;',
    '}'
  ].join('\n')
}
