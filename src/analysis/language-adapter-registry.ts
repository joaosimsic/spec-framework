import { fail, ok, type Result } from "../core/result"
import { TypeScriptAdapter } from "./adapters/typescript"
import type { LanguageAdapter } from "./language-adapter"
import type { ScannedFile } from "./types"

export interface LanguageAdapterRegistryOptions {
  registry?: LanguageAdapterRegistry
  adapters?: readonly LanguageAdapter[]
}

export class LanguageAdapterRegistry {
  private readonly registeredAdapters: LanguageAdapter[]

  private constructor(adapters: readonly LanguageAdapter[] = []) {
    this.registeredAdapters = [...adapters]
  }

  static create(adapters: readonly LanguageAdapter[]): Result<LanguageAdapterRegistry, string> {
    const registry = new LanguageAdapterRegistry()
    for (const adapter of adapters) {
      const [, registerError] = registry.register(adapter)
      if (registerError !== null) return fail(registerError)
    }

    return ok(registry)
  }

  static createDefault(): Result<LanguageAdapterRegistry, string> {
    return LanguageAdapterRegistry.create([new TypeScriptAdapter()])
  }

  static fromOptions(
    options: LanguageAdapterRegistryOptions = {},
  ): Result<LanguageAdapterRegistry, string> {
    if (options.registry !== undefined) return ok(options.registry)
    if (options.adapters !== undefined) return LanguageAdapterRegistry.create(options.adapters)

    return LanguageAdapterRegistry.createDefault()
  }

  register(adapter: LanguageAdapter): Result<LanguageAdapterRegistry, string> {
    const validationError = this.validationError(adapter)
    if (validationError !== null) return fail(validationError)
    this.registeredAdapters.push(adapter)

    return ok(this)
  }

  adapters(): LanguageAdapter[] {
    return [...this.registeredAdapters].sort((left, right) => left.id.localeCompare(right.id))
  }

  adapterForLanguage(language: string): LanguageAdapter | null {
    const normalizedLanguage = language.trim().toLowerCase()
    const adapter = this.adapters().find((candidate) =>
      candidate.supportedLanguages.some(
        (supportedLanguage) => supportedLanguage.trim().toLowerCase() === normalizedLanguage,
      ),
    )

    return adapter ?? null
  }

  adapterForFile(file: ScannedFile): LanguageAdapter | null {
    return this.adapterForLanguage(file.language)
  }

  adapterForExtension(extension: string): LanguageAdapter | null {
    const language = this.languageForExtension(extension)
    if (language === null) return null

    return this.adapterForLanguage(language)
  }

  languageForExtension(extension: string): string | null {
    return this.extensionLanguages().get(this.normalizeExtension(extension)) ?? null
  }

  extensionLanguages(): Map<string, string> {
    const languagesByExtension = new Map<string, string>()
    for (const adapter of this.adapters()) {
      const extensions = Object.entries(adapter.supportedExtensions).sort(
        ([leftExtension], [rightExtension]) => leftExtension.localeCompare(rightExtension),
      )
      for (const [extension, language] of extensions) {
        languagesByExtension.set(this.normalizeExtension(extension), language)
      }
    }

    return languagesByExtension
  }

  private validationError(adapter: LanguageAdapter): string | null {
    if (adapter.id.trim() === "") return "language adapter id is empty"
    if (adapter.version.trim() === "") return `language adapter '${adapter.id}' version is empty`
    if (adapter.supportedLanguages.length === 0) {
      return `language adapter '${adapter.id}' declares no supported languages`
    }
    if (Object.keys(adapter.supportedExtensions).length === 0) {
      return `language adapter '${adapter.id}' declares no supported extensions`
    }
    if (this.registeredAdapters.some((registered) => registered.id === adapter.id)) {
      return `language adapter '${adapter.id}' is already registered`
    }

    const supportedLanguages = new Set<string>()
    for (const language of adapter.supportedLanguages) {
      const normalizedLanguage = language.trim().toLowerCase()
      if (normalizedLanguage === "") {
        return `language adapter '${adapter.id}' declares an empty supported language`
      }
      if (supportedLanguages.has(normalizedLanguage)) {
        return `language adapter '${adapter.id}' declares language '${language}' more than once`
      }
      supportedLanguages.add(normalizedLanguage)
      const claimingAdapter = this.registeredAdapters.find((registered) =>
        registered.supportedLanguages.some(
          (supportedLanguage) => supportedLanguage.trim().toLowerCase() === normalizedLanguage,
        ),
      )
      if (claimingAdapter !== undefined) {
        return `language '${normalizedLanguage}' is already claimed by adapter '${claimingAdapter.id}'`
      }
    }

    const supportedExtensions = new Set<string>()
    for (const [extension, language] of Object.entries(adapter.supportedExtensions)) {
      const normalizedExtension = this.normalizeExtension(extension)
      const normalizedLanguage = language.trim().toLowerCase()
      if (!supportedLanguages.has(normalizedLanguage)) {
        return `language adapter '${adapter.id}' maps extension '${extension}' to unsupported language '${language}'`
      }
      if (supportedExtensions.has(normalizedExtension)) {
        return `language adapter '${adapter.id}' declares extension '${extension}' more than once`
      }
      supportedExtensions.add(normalizedExtension)
      const claimingAdapter = this.registeredAdapters.find((registered) =>
        Object.keys(registered.supportedExtensions).some(
          (supportedExtension) =>
            this.normalizeExtension(supportedExtension) === normalizedExtension,
        ),
      )
      if (claimingAdapter !== undefined) {
        return `extension '${normalizedExtension}' is already claimed by adapter '${claimingAdapter.id}'`
      }
    }

    return null
  }

  private normalizeExtension(extension: string): string {
    const trimmedExtension = extension.trim().toLowerCase()

    return trimmedExtension.startsWith(".") ? trimmedExtension : `.${trimmedExtension}`
  }
}
