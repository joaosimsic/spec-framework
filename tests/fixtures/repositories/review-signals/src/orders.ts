export function validateOrder(input: string): string {
  const trimmed = input.trim()
  if (trimmed.length === 0) {
    throw new Error("empty")
  }
  return trimmed.toLowerCase()
}

export function uniqueFormat(value: string): string {
  let result = value.slice(0, 4)
  for (const char of value) {
    result = `${result}-${char}`
  }
  return result.toUpperCase()
}
