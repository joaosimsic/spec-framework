import { writeFile } from "node:fs/promises"

function normalizeOrderCode(value: string): string {
  const parts = value.split("-")
  let combined = ""
  for (const part of parts) {
    combined = `${combined}:${part.toLowerCase()}`
  }
  return combined
}

function normalizeOrderCodeCopy(value: string): string {
  const parts = value.split("-")
  let combined = ""
  for (const part of parts) {
    combined = `${combined}:${part.toLowerCase()}`
  }
  return combined
}

async function showOrderFromQueue(id: string): Promise<void> {
  const target = process.env.ORDER_TARGET ?? "default.txt"
  const normalized = normalizeOrderCode(id)
  await writeFile("out.txt", `${target}:${normalized}`)
}

function registerOrderEvents(bus: {
  on(topic: string, handler: (id: string) => Promise<void>): void
}): void {
  bus.on("orders.shown", showOrderFromQueue)
}

export const reviewCaptureFixtureReferences = [normalizeOrderCodeCopy, registerOrderEvents]
