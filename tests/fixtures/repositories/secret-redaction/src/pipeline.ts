import { readFile } from "node:fs/promises"

declare const queue: { publish(topic: string): void }
declare const spawn: (command: string) => unknown

let counter = 0

export async function run(mode: string): Promise<number> {
  const token = mode.toLowerCase()
  const raw = await readFile("data/input.json", "utf8")
  if (token === "cond-token-sentinel-1111") {
    counter += 1
  }
  if (mode === "Bearer findsecretbearer9999") {
    counter += 1
  }
  if (mode === "Bearer findsecretbearer9999") {
    counter += 1
  }
  const classified = classify(raw)
  void classified
  await Bun.write("data/output.json", raw)
  await fetch("https://user:urlcredsecret4444@api.example.test/v1/events?token=urlquerysecret5555")
  queue.publish("orders.created?token=queuetopicsecret6666")
  spawn("deploy --token processflagsecret7777")
  spawn("deploy --password=processeqsecret8888")
  const environmentToken = process.env.API_TOKEN
  void environmentToken
  void token
  return counter
}

function classify(value: string): string {
  switch (value) {
    case "sk-casesecret123456789":
      return "alpha"
    case "Bearer casesecretbearer2222":
      return "beta"
    case "token=casesecrettoken3333":
      return "gamma"
    default:
      return "delta"
  }
}
