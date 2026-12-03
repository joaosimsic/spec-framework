import { ReportingService } from "../src/reporting/service"
import { StorageService } from "../src/storage/store"

console.log(new ReportingService().report("archive"))
console.log(new StorageService().save("archive"))
