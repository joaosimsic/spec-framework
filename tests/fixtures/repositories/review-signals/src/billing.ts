export function validateInvoice(input: string): string {
  const trimmed = input.trim()
  if (trimmed.length === 0) {
    throw new Error("empty")
  }
  return trimmed.toLowerCase()
}

export function identity(value: string): string {
  return value
}

export function identityCopy(value: string): string {
  return value
}
