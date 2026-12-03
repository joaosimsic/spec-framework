import { StorageService } from "../storage/store"

export class ReportingService {
  private readonly storage = new StorageService()

  report(value: string): string {
    return this.storage.save(value)
  }
}
