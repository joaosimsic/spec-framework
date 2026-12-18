export function greetingForName(name: string): string {
  const trimmedName = name.trim()
  if (trimmedName.length === 0) {
    return "Hello, traveller"
  }
  return `Hello, ${trimmedName}`
}

export function initialsForName(name: string): string {
  const words = name.trim().split(/\s+/)
  let initials = ""
  for (const word of words) {
    initials = `${initials}${word.charAt(0).toUpperCase()}`
  }
  return initials
}
