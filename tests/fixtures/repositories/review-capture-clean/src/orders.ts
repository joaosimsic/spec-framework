function orderReference(id: string): string {
  const trimmedIdentifier = id.trim()
  if (trimmedIdentifier.length === 0) {
    return "missing"
  }
  return trimmedIdentifier.toLowerCase()
}

function registerOrderEvents(bus: {
  on(topic: string, handler: (id: string) => string): void
}): void {
  bus.on("orders.shown", orderReference)
}

export const reviewCaptureCleanFixtureReferences = [registerOrderEvents]
