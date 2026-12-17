#!/usr/bin/env bun
import { runBackend } from "../src/backend/service"

function executeRun(): void {
  console.log(runBackend())
}

const command = process.argv[2]
switch (command) {
  case "run":
    executeRun()
    break
}
