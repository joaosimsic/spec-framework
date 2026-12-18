import { processOrder } from "./process"

async function processCommand(): Promise<void> {
  await processOrder("orders.created")
}

async function inspectCommand(): Promise<void> {
  await processOrder("orders.inspect")
}

export async function main(args: string[]): Promise<void> {
  const command = args[2] ?? ""
  switch (command) {
    case "process":
      await processCommand()
      break
    case "inspect":
      await inspectCommand()
      break
  }
}
