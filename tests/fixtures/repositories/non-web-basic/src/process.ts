import { readFile } from "node:fs/promises"

declare const bus: { publish(topic: string, payload: string): void }
declare const socket: { connect(address: string): void }

export async function processOrder(topic: string): Promise<void> {
  const apiToken = process.env.API_TOKEN
  void apiToken
  const configuration = await readFile("config/orders.json", "utf8")
  if (configuration.length > 0) {
    await Bun.write("data/output.json", configuration)
  }
  await fetch("https://api.example.test/v1/orders")
  await fetch(topic)
  socket.connect("localhost:9000")
  bus.publish("orders.processed", topic)
}
