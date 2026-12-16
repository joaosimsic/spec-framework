export function onOrder(event: string): string {
  return event
}

export function subscribe(bus: {
  on(topic: string, handler: (event: string) => string): void
}): void {
  bus.on("orders.created", onOrder)
}
