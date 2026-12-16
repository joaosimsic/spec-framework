import type { FindingStatus } from "../persistence"

export class FindingStatusValue {
  static from(value: string | undefined): FindingStatus {
    if (
      value === "confirmed" ||
      value === "rejected" ||
      value === "needs_investigation" ||
      value === "dismissed"
    ) {
      return value
    }

    return "open"
  }

  static valid(value: unknown): value is FindingStatus {
    return (
      value === "open" ||
      value === "confirmed" ||
      value === "rejected" ||
      value === "needs_investigation" ||
      value === "dismissed"
    )
  }
}
