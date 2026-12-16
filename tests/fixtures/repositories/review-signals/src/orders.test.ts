export function validateFixture(input: string): string {
  const trimmed = input.trim()
  if (trimmed.length === 0) {
    throw new Error("empty")
  }
  return trimmed.toLowerCase()
}
