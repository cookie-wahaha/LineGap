export interface Rgb {
  r: number
  g: number
  b: number
}

export function normalizeHexColor(value: unknown, fallback = '#000000'): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
    ? value.toLowerCase()
    : fallback
}

export function hexToRgb(value: string): Rgb {
  const hex = normalizeHexColor(value)
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16)
  }
}

export function relativeLuminance(value: string): number {
  const { r, g, b } = hexToRgb(value)
  const channels = [r, g, b].map((channel) => {
    const ratio = channel / 255
    return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

export function isLightColor(value: string): boolean {
  return relativeLuminance(value) > 0.5
}

export function contrastColor(value: string, darkColor = '#2f2408', lightColor = '#ffffff'): string {
  return isLightColor(value) ? darkColor : lightColor
}
