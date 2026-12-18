import { attemptAsync } from "../core/result"
import { RuntimeCaptureRedactor } from "./capture-redactor"
import type {
  RuntimeSandboxOutput,
  RuntimeSandboxOutputSlice,
  RuntimeSandboxTextWait,
} from "./sandbox-types"

interface OutputChunk {
  stream: "stdout" | "stderr"
  text: string
  start: number
  end: number
}

const OUTPUT_LIMIT = 65536

export class RuntimeSandboxOutputBuffer implements RuntimeSandboxOutput {
  private readonly chunks: OutputChunk[] = []
  private readonly waiters = new Set<() => void>()
  private total = 0
  private droppedUntil = 0
  private tail = ""
  private streamCount = 0
  private streamsEnded = 0
  private ended = false

  constructor(
    stdout: ReadableStream<Uint8Array> | null,
    stderr: ReadableStream<Uint8Array> | null,
  ) {
    const streams: Array<{ name: "stdout" | "stderr"; stream: ReadableStream<Uint8Array> }> = []
    if (stdout !== null) streams.push({ name: "stdout", stream: stdout })
    if (stderr !== null) streams.push({ name: "stderr", stream: stderr })
    this.streamCount = streams.length
    if (this.streamCount === 0) this.ended = true
    for (const entry of streams) void this.consume(entry.name, entry.stream)
  }

  mark(): number {
    return this.total
  }

  since(cursor: number): RuntimeSandboxOutputSlice {
    let stdoutCharacters = 0
    let stderrCharacters = 0
    const payloadParts: string[] = []
    for (const chunk of this.chunks) {
      if (chunk.end <= cursor) continue
      const offset = Math.max(chunk.start, cursor) - chunk.start
      const text = chunk.text.slice(offset)
      const length = chunk.end - Math.max(chunk.start, cursor)
      if (chunk.stream === "stdout") stdoutCharacters += length
      else stderrCharacters += length
      if (text !== "") payloadParts.push(text)
    }
    const payloadText = payloadParts.join("")
    return {
      cursor: this.total,
      stdoutCharacters,
      stderrCharacters,
      truncated: cursor < this.droppedUntil,
      sinkPayloadSummary:
        payloadText === "" ? null : RuntimeCaptureRedactor.sinkPayload(payloadText),
    }
  }

  waitForOutput(cursor: number, timeoutMs: number): Promise<RuntimeSandboxOutputSlice> {
    if (this.total > cursor || this.ended || timeoutMs <= 0)
      return Promise.resolve(this.since(cursor))
    return new Promise((resolve) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | null = null
      const listener = (): void => {
        if (this.total > cursor || this.ended) finish()
      }
      const finish = (): void => {
        if (settled) return
        settled = true
        if (timer !== null) clearTimeout(timer)
        this.waiters.delete(listener)
        resolve(this.since(cursor))
      }
      this.waiters.add(listener)
      timer = setTimeout(finish, timeoutMs)
      listener()
    })
  }

  waitForText(target: string, timeoutMs: number): Promise<RuntimeSandboxTextWait> {
    if (this.tail.includes(target)) return Promise.resolve("matched")
    if (this.ended) return Promise.resolve("ended")
    return new Promise((resolve) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | null = null
      const listener = (): void => {
        if (this.tail.includes(target)) finish("matched")
        else if (this.ended) finish("ended")
      }
      const finish = (outcome: RuntimeSandboxTextWait): void => {
        if (settled) return
        settled = true
        if (timer !== null) clearTimeout(timer)
        this.waiters.delete(listener)
        resolve(outcome)
      }
      this.waiters.add(listener)
      timer = setTimeout(() => finish("timeout"), timeoutMs)
      listener()
    })
  }

  private async consume(
    streamName: "stdout" | "stderr",
    stream: ReadableStream<Uint8Array>,
  ): Promise<void> {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    while (true) {
      const chunk = await attemptAsync(() => reader.read())
      if (chunk[1] !== null || chunk[0] === null || chunk[0].done) break
      const text = decoder.decode(chunk[0].value, { stream: true })
      if (text !== "") this.append(streamName, text)
    }
    this.finishStream()
  }

  private append(stream: "stdout" | "stderr", text: string): void {
    const start = this.total
    this.total += text.length
    this.chunks.push({ stream, text, start, end: this.total })
    this.tail = `${this.tail}${text}`.slice(-OUTPUT_LIMIT)
    this.trim()
    this.notify()
  }

  private trim(): void {
    let buffered = this.chunks.reduce((sum, chunk) => sum + chunk.text.length, 0)
    while (buffered > OUTPUT_LIMIT) {
      const first = this.chunks[0]
      if (first === undefined) break
      const excess = buffered - OUTPUT_LIMIT
      if (first.text.length <= excess) {
        this.chunks.shift()
        this.droppedUntil = first.end
        buffered -= first.text.length
        continue
      }
      const start = first.start + excess
      this.chunks[0] = { ...first, text: first.text.slice(excess), start }
      this.droppedUntil = start
      buffered -= excess
    }
  }

  private finishStream(): void {
    this.streamsEnded += 1
    if (this.streamsEnded < this.streamCount) return
    this.ended = true
    this.notify()
  }

  private notify(): void {
    for (const waiter of [...this.waiters]) waiter()
  }
}
