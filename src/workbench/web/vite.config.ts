import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

const apiTarget = process.env.SPEC_WORKBENCH_API_TARGET ?? "http://127.0.0.1:4173"
const webPort = Number(process.env.SPEC_WORKBENCH_WEB_PORT ?? "5173")

export default defineConfig({
  base: "/",
  plugins: [react()],
  server: {
    port: webPort,
    strictPort: true,
    proxy: {
      "/api/": {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
  },
})
