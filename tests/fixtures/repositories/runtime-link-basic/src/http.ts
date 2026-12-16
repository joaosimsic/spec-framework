export function health(): string {
  return "ok"
}

export function order(id: string): string {
  return id
}

export function registerHealth(server: { get(path: string, handler: () => string): void }): void {
  server.get("/health", health)
}

export function registerOrders(server: {
  get(path: string, handler: (id: string) => string): void
}): void {
  server.get("/orders/:id", order)
}
