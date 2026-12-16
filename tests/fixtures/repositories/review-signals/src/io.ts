export async function ingest(input: string): Promise<void> {
  const target = process.env.INGEST_TARGET ?? input
  await fetch(target)
  const handlers: Record<string, () => void> = {}
  handlers[input]?.()
  retry(counter)
  counter += 1
}

let counter = 0

function retry(value: number): void {
  if (value < 2) retry(value + 1)
}
