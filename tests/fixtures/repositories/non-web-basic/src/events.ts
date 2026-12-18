import { processOrder } from "./process"

export interface EventBus {
  on(topic: string, handler: (event: string) => Promise<void>): void
  subscribe(topic: string, handler: (event: string) => Promise<void>): void
}

export async function onOrderCreated(event: string): Promise<void> {
  await processOrder(event)
}

export async function onOrderShipped(event: string): Promise<void> {
  await processOrder(event)
}

export function registerEvents(bus: EventBus): void {
  bus.on("orders.created", onOrderCreated)
  bus.subscribe("orders.shipped", onOrderShipped)
}
