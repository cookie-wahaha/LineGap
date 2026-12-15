export interface WorkArea {
  x: number
  y: number
  width: number
  height: number
}

export interface SavedBounds {
  x: number | null
  y: number | null
  width: number
  height: number
}

export function isVisibleOnSomeDisplay(
  bounds: SavedBounds,
  workAreas: WorkArea[]
): boolean {
  if (bounds.x === null || bounds.y === null) return false

  const minVisibleWidth = Math.min(120, bounds.width * 0.5)
  const minVisibleHeight = Math.min(80, bounds.height * 0.5)

  return workAreas.some((area) => {
    const overlapX =
      Math.min(bounds.x! + bounds.width, area.x + area.width) - Math.max(bounds.x!, area.x)
    const overlapY =
      Math.min(bounds.y! + bounds.height, area.y + area.height) - Math.max(bounds.y!, area.y)

    return overlapX >= minVisibleWidth && overlapY >= minVisibleHeight
  })
}
