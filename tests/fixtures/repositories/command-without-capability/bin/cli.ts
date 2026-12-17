#!/usr/bin/env bun
import { frobnicate } from "../src/frobnicate"

function runFrobnicate(): void {
  console.log(frobnicate({ value: "widget" }))
}

const command = process.argv[2]
switch (command) {
  case "frobnicate":
    runFrobnicate()
    break
}
