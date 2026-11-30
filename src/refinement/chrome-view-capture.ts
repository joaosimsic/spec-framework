import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { CdpConnection } from "./cdp"
import type { CapturedView, ViewCapture } from "./types"

interface ChromeHandle {
  process: { kill(): void }
  connection: CdpConnection
  userDataDirectory: string
}

export class ChromeViewCapture implements ViewCapture {
  async capture(url: string, outputDirectory: string): Promise<Result<CapturedView, string>> {
    const [chrome, chromeError] = await this.launch()
    if (chromeError !== null || chrome === null) return fail(chromeError ?? "chrome unavailable")
    const [files, captureError] = await attemptAsync(async () => {
      const session = await this.session(chrome.connection)
      if (session[1] !== null || session[0] === null) throw new Error(session[1] ?? "no session")
      const page = session[0]
      await this.command(
        chrome.connection,
        "Emulation.setDeviceMetricsOverride",
        {
          width: 1440,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false,
        },
        page,
      )
      await this.command(chrome.connection, "Page.navigate", { url }, page)
      const mapped = await this.waitFor(
        chrome.connection,
        page,
        "document.querySelector('.tree-row-main') !== null && document.querySelector('.boot-screen') === null",
      )
      if (!mapped) throw new Error("workbench map did not render")
      await Bun.sleep(600)
      const captured: string[] = []
      captured.push(
        await this.screenshot(chrome.connection, page, join(outputDirectory, "map.png")),
      )
      const text = await this.evaluate(chrome.connection, page, "document.body.innerText")
      if (typeof text !== "string") throw new Error("workbench text is unavailable")
      const textPath = join(outputDirectory, "map-text.txt")
      await Bun.write(textPath, text)
      captured.push(textPath)
      const nodeOpened = await this.evaluate(
        chrome.connection,
        page,
        [
          "(() => {",
          "  const dot = document.querySelector('.kind-dot-component');",
          "  const button = dot === null ? null : dot.closest('button');",
          "  if (button === null) return false;",
          "  button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));",
          "  return true;",
          "})()",
        ].join("\n"),
      )
      if (nodeOpened === true) {
        const opened = await this.waitFor(
          chrome.connection,
          page,
          "document.querySelector('.node-dossier') !== null",
          8000,
        )
        if (!opened) throw new Error("node dossier did not render")
        captured.push(
          await this.screenshot(chrome.connection, page, join(outputDirectory, "node.png")),
        )
      }
      if (!captured.includes(join(outputDirectory, "node.png"))) {
        await Bun.write(
          join(outputDirectory, "node.png"),
          await Bun.file(join(outputDirectory, "map.png")).arrayBuffer(),
        )
        captured.push(join(outputDirectory, "node.png"))
      }
      await this.evaluate(
        chrome.connection,
        page,
        [
          "(() => {",
          "  const item = [...document.querySelectorAll('.rail-item')].find((button) => button.textContent?.trim() === 'Review');",
          "  if (item === undefined) return false;",
          "  item.click();",
          "  return true;",
          "})()",
        ].join("\n"),
      )
      const reviewing = await this.waitFor(
        chrome.connection,
        page,
        "document.querySelector('.review-navigator') !== null",
        8000,
      )
      if (!reviewing) throw new Error("review surface did not render")
      captured.push(
        await this.screenshot(chrome.connection, page, join(outputDirectory, "review.png")),
      )

      return captured
    })
    chrome.connection.close()
    chrome.process.kill()
    await rm(chrome.userDataDirectory, { recursive: true, force: true })
    if (captureError !== null || files === null) return fail(captureError ?? "capture failed")

    return ok({ files })
  }

  static executable(): string | null {
    const configured = process.env["SPEC_LOOP_CHROME"]
    if (configured !== undefined && configured !== "") return configured
    for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
      const found = Bun.which(name)
      if (found !== null) return found
    }

    return null
  }

  private async launch(): Promise<Result<ChromeHandle, string>> {
    const executable = ChromeViewCapture.executable()
    if (executable === null) return fail("chrome or chromium is required for the end-user view")
    const userDataDirectory = await mkdtemp(join(tmpdir(), "spec-refinement-chrome-"))
    const [child, spawnError] = attempt(() =>
      Bun.spawn(
        [
          executable,
          "--headless=new",
          "--disable-gpu",
          "--disable-dev-shm-usage",
          "--no-sandbox",
          "--no-first-run",
          "--no-default-browser-check",
          "--hide-scrollbars",
          "--mute-audio",
          "--remote-debugging-port=0",
          `--user-data-dir=${userDataDirectory}`,
          "about:blank",
        ],
        { stdout: "ignore", stderr: "pipe" },
      ),
    )
    if (spawnError !== null || child === null) {
      await rm(userDataDirectory, { recursive: true, force: true })
      return fail(spawnError ?? "chrome did not start")
    }
    const [endpoint, endpointError] = await this.endpoint(child, 15000)
    if (endpointError !== null || endpoint === null) {
      child.kill()
      await rm(userDataDirectory, { recursive: true, force: true })
      return fail(endpointError ?? "chrome debugging endpoint unavailable")
    }
    const [connection, connectionError] = await CdpConnection.connect(endpoint)
    if (connectionError !== null || connection === null) {
      child.kill()
      await rm(userDataDirectory, { recursive: true, force: true })
      return fail(connectionError ?? "chrome debugging connection failed")
    }

    return ok({ process: child, connection, userDataDirectory })
  }

  private async endpoint(
    process: { stderr: unknown },
    timeoutMs: number,
  ): Promise<Result<string, string>> {
    const stderr = process.stderr
    if (
      typeof stderr !== "object" ||
      stderr === null ||
      !("getReader" in stderr) ||
      typeof stderr.getReader !== "function"
    ) {
      return fail("chrome diagnostics stream is unavailable")
    }
    const reader = (stderr as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    const deadline = Date.now() + timeoutMs
    let buffer = ""
    while (Date.now() < deadline) {
      const remaining = Math.max(1, deadline - Date.now())
      const read = await Promise.race([
        reader.read(),
        Bun.sleep(remaining).then(() => ({ done: true, value: undefined }) as const),
      ])
      if (read.value !== undefined) buffer += decoder.decode(read.value, { stream: true })
      const match = buffer.match(/DevTools listening on (ws:\/\/\S+)/)
      if (match?.[1] !== undefined) return ok(match[1].trim())
      if (read.done) break
    }

    return fail("chrome did not expose a DevTools endpoint")
  }

  private async session(connection: CdpConnection): Promise<Result<string, string>> {
    const target = await connection.send("Target.createTarget", { url: "about:blank" })
    if (target[1] !== null || target[0] === null) return fail(target[1] ?? "chrome target failed")
    const targetId = this.stringField(target[0], "targetId")
    if (targetId === null) return fail("chrome target has no id")
    const attached = await connection.send("Target.attachToTarget", { targetId, flatten: true })
    if (attached[1] !== null || attached[0] === null)
      return fail(attached[1] ?? "chrome attach failed")
    const sessionId = this.stringField(attached[0], "sessionId")

    return sessionId === null ? fail("chrome session has no id") : ok(sessionId)
  }

  private async command(
    connection: CdpConnection,
    method: string,
    params: Record<string, unknown>,
    sessionId: string,
  ): Promise<void> {
    const result = await connection.send(method, params, sessionId)
    if (result[1] !== null) throw new Error(result[1])
  }

  private async evaluate(
    connection: CdpConnection,
    sessionId: string,
    expression: string,
  ): Promise<unknown> {
    const result = await connection.send(
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    )
    if (result[1] !== null || result[0] === null) throw new Error(result[1] ?? "evaluation failed")
    const record = result[0] as Record<string, unknown>
    const value = record["result"]
    if (typeof value !== "object" || value === null) return null

    return (value as Record<string, unknown>)["value"] ?? null
  }

  private async waitFor(
    connection: CdpConnection,
    sessionId: string,
    expression: string,
    timeoutMs = 15000,
  ): Promise<boolean> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const value = await this.evaluate(connection, sessionId, expression)
      if (value === true) return true
      await Bun.sleep(200)
    }

    return false
  }

  private async screenshot(
    connection: CdpConnection,
    sessionId: string,
    path: string,
  ): Promise<string> {
    const result = await connection.send(
      "Page.captureScreenshot",
      { format: "png", fromSurface: true },
      sessionId,
    )
    if (result[1] !== null || result[0] === null) throw new Error(result[1] ?? "screenshot failed")
    const data = this.stringField(result[0], "data")
    if (data === null) throw new Error("screenshot has no data")
    await Bun.write(path, Buffer.from(data, "base64"))

    return path
  }

  private stringField(value: unknown, key: string): string | null {
    if (typeof value !== "object" || value === null) return null
    const field = (value as Record<string, unknown>)[key]

    return typeof field === "string" ? field : null
  }
}
