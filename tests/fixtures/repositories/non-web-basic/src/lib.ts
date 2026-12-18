import { processOrder } from "./process"

export interface PublicConfig {
  name: string
}

export type PublicOrderId = string

export async function processPublicOrder(orderId: string): Promise<void> {
  await processOrder(orderId)
}
