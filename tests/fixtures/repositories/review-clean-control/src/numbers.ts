export function sumOfNumbers(left: number, right: number): number {
  return left + right
}

export function clampWithinRange(value: number, minimum: number, maximum: number): number {
  if (value < minimum) {
    return minimum
  }
  if (value > maximum) {
    return maximum
  }
  return value
}
