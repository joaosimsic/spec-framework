export interface MapLabelCandidate {
  id: string
  text: string
  x: number
  y: number
  radius: number
  selected: boolean
  rank: number
}

export interface MapLabel {
  id: string
  text: string
  x: number
  y: number
  width: number
  height: number
  selected: boolean
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface MapLabelBounds {
  x: number
  y: number
  width: number
  height: number
}

export class MapLabelEngine {
  static place(
    candidates: MapLabelCandidate[],
    nodes: MapLabelCandidate[],
    bounds: MapLabelBounds,
  ): MapLabel[] {
    const placed: MapLabel[] = []
    const ordered = [...candidates].sort((left, right) => {
      if (left.selected !== right.selected) return left.selected ? -1 : 1
      if (left.rank !== right.rank) return left.rank - right.rank

      return left.id.localeCompare(right.id)
    })
    for (const candidate of ordered) {
      const size = MapLabelEngine.measure(candidate.text)
      const positions: Box[] = [
        {
          x: candidate.x + candidate.radius + 7,
          y: candidate.y - size.height / 2,
          width: size.width,
          height: size.height,
        },
        {
          x: candidate.x - candidate.radius - 7 - size.width,
          y: candidate.y - size.height / 2,
          width: size.width,
          height: size.height,
        },
        {
          x: candidate.x - size.width / 2,
          y: candidate.y + candidate.radius + 7,
          width: size.width,
          height: size.height,
        },
        {
          x: candidate.x - size.width / 2,
          y: candidate.y - candidate.radius - 7 - size.height,
          width: size.width,
          height: size.height,
        },
      ]
      const box = positions.find((position) => {
        if (!MapLabelEngine.inside(position, bounds)) return false
        if (placed.some((label) => MapLabelEngine.overlaps(position, label, 3))) return false
        return !nodes.some(
          (node) =>
            node.id !== candidate.id &&
            MapLabelEngine.overlaps(position, MapLabelEngine.nodeBox(node), 2),
        )
      })
      const chosen = box ?? (candidate.selected ? positions[0] : undefined)
      if (chosen === undefined) continue
      placed.push({ ...candidate, ...chosen })
    }

    return placed
  }

  private static measure(text: string): { width: number; height: number } {
    return { width: Math.min(360, Math.max(28, text.length * 8.6)), height: 18 }
  }

  private static nodeBox(node: MapLabelCandidate): Box {
    return {
      x: node.x - node.radius,
      y: node.y - node.radius,
      width: node.radius * 2,
      height: node.radius * 2,
    }
  }

  private static inside(box: Box, bounds: MapLabelBounds): boolean {
    return (
      box.x >= bounds.x + 8 &&
      box.y >= bounds.y + 8 &&
      box.x + box.width <= bounds.x + bounds.width - 8 &&
      box.y + box.height <= bounds.y + bounds.height - 8
    )
  }

  private static overlaps(left: Box, right: Box, padding: number): boolean {
    return !(
      left.x + left.width + padding < right.x ||
      right.x + right.width + padding < left.x ||
      left.y + left.height + padding < right.y ||
      right.y + right.height + padding < left.y
    )
  }
}
