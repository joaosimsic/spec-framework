export function normalizeLabel(value: string): string {
  return value.trim().toLowerCase()
}

export function passThroughLabel(value: string): string {
  return normalizeLabel(value)
}

export function selectStatus(value: number): string {
  if (value > 10) {
    return "high"
  }
  if (value > 10) {
    return "low"
  }
  return "none"
}

export function constantStatus(value: number): string {
  if (value > 10) {
    return "high"
  } else {
    return "high"
  }
}
