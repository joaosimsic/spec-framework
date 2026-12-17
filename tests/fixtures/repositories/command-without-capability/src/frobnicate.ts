export interface FrobnicateInput {
  value: string
}

export function frobnicate(input: FrobnicateInput): string {
  return input.value.trim()
}
