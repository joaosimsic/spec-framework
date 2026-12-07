const CHAR_WIDTH_RATIO = 0.64
const LINE_HEIGHT_RATIO = 1.33

export const MAP_TEXT_SIZE = {
  system: 22,
  port: 20,
  node: 20,
  focusedNode: 30,
  clusterName: 22,
  clusterCount: 18,
  edge: 18,
} as const

export function mapTextWidth(text: string, fontSize: number, maxWidth = Infinity): number {
  return Math.min(maxWidth, text.length * fontSize * CHAR_WIDTH_RATIO)
}

export function mapTextHeight(fontSize: number): number {
  return Math.ceil(fontSize * LINE_HEIGHT_RATIO)
}
