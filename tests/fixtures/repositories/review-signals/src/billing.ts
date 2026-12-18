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

export function normalizeBillingCode(value: string): string {
  const parts = value.split("-")
  let combined = ""
  for (const part of parts) {
    combined = `${combined}:${part.toLowerCase()}`
  }
  return combined
}

export function normalizeBillingCodeCopy(value: string): string {
  const parts = value.split("-")
  let combined = ""
  for (const part of parts) {
    combined = `${combined}:${part.toLowerCase()}`
  }
  return combined
}
