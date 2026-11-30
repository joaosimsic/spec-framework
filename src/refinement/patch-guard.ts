export class PatchGuard {
  static subjectLiterals(
    patchText: string,
    subjectName: string,
    subjectPaths: string[],
  ): string[] {
    const name = subjectName.trim()
    const namePattern =
      name === "" ? null : new RegExp(`\\b${this.escape(name)}\\b`, "i")
    const paths = subjectPaths.map((path) => path.trim()).filter((path) => path !== "")
    for (const line of patchText.split(/\r?\n/)) {
      if (!line.startsWith("+") || line.startsWith("+++")) continue
      if (paths.some((path) => line.includes(path))) {
        return ["patch contains a subject path literal"]
      }
      if (namePattern !== null && namePattern.test(line)) {
        return ["patch contains a subject-specific literal"]
      }
    }

    return []
  }

  private static escape(value: string): string {
    return value.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")
  }
}
