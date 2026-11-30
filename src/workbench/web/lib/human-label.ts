const PREFIXES = /^(?:SYSTEM|SUBSYSTEM|FAMILY|COMPONENT|APP|API|DATA|EXTERNAL) /

export class HumanLabel {
  static of(value: string): string {
    return value.replace(PREFIXES, "").trim() || value
  }
}
