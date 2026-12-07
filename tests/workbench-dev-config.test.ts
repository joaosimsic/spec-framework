import { describe, expect, test } from "bun:test"
import viteConfig from "../src/workbench/web/vite.config"

describe("workbench dev config", () => {
  test("proxies api requests to the bun workbench", () => {
    expect(viteConfig.server?.port).toBe(Number(process.env.SPEC_WORKBENCH_WEB_PORT ?? "5173"))
    expect(viteConfig.server?.strictPort).toBe(true)
    expect(viteConfig.server?.proxy?.["/api/"]).toMatchObject({
      target: process.env.SPEC_WORKBENCH_API_TARGET ?? "http://127.0.0.1:4173",
      changeOrigin: true,
    })
    expect(viteConfig.server?.proxy?.["/api"]).toBeUndefined()
  })
})
