import { readFile } from "node:fs/promises"

declare const database: { query(sql: string): unknown }
declare const Database: new (path: string) => { query(sql: string): unknown }
declare const spawn: (command: string, args: string[]) => unknown

export async function ingest(endpoint: string): Promise<void> {
  await fetch("https://api.example.test/v1/events?token=secret-token")
  await fetch(endpoint)
  await readFile("data/input.json")
  await Bun.write("data/input.json", "value")
  const token = process.env.API_TOKEN
  void token
  new Database("app.db")
  database.query("select 1")
  database.query("insert into events values (1)")
  spawn("git", ["status"])
  console.error("failed")
}
