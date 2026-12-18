import { createHash } from "node:crypto"
import { SecretRedactor } from "../ai/redaction"
import type { IrDataAccess } from "./ir"
import type {
  IrBoundaryChannel,
  IrBoundaryDirection,
  IrBoundaryEndpointKind,
  IrBoundaryOperation,
  IrBoundaryRole,
  IrBoundaryTarget,
} from "./boundary-types"

const SQL_STATEMENT =
  /^\s*(?:select|insert|update|delete|create|alter|drop|replace|truncate|vacuum|attach|detach|pragma|with)\b/i
const DATABASE_FILE = /\.(?:db|sqlite|sqlite3)$/i
const ABSOLUTE_URL = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)/i

export interface ResolvedBoundaryAccess {
  kind: IrBoundaryEndpointKind
  channel: IrBoundaryChannel
  target: IrBoundaryTarget
  role: IrBoundaryRole
  direction: IrBoundaryDirection
  operation: IrBoundaryOperation
  label: string
  fingerprint: string
  unknowns: string[]
}

export class BoundaryTargetResolver {
  static resolve(access: IrDataAccess): ResolvedBoundaryAccess {
    const channel = this.channel(access)
    const target = this.redactTarget(this.target(access, channel.kind, channel.channel))
    const role: IrBoundaryRole = access.kind === "read" ? "source" : "sink"
    const operation = this.operation(access, channel.channel)
    const fingerprint = this.fingerprint(access.source)

    return {
      kind: channel.kind,
      channel: channel.channel,
      target,
      role,
      direction: role === "source" ? "in" : "out",
      operation,
      label: this.label(channel.kind, channel.channel, target),
      fingerprint,
      unknowns: this.unknowns(channel.kind, channel.channel, target),
    }
  }

  private static redactTarget(target: IrBoundaryTarget): IrBoundaryTarget {
    if (target.identity === null) return target
    const identity = SecretRedactor.redactText(target.identity)
    if (identity === target.identity) return target

    return { ...target, identity }
  }

  private static channel(access: IrDataAccess): {
    kind: IrBoundaryEndpointKind
    channel: IrBoundaryChannel
  } {
    if (access.channel === "database") return { kind: "storage", channel: "database" }
    if (access.channel === "filesystem") return { kind: "storage", channel: "filesystem" }
    if (access.channel === "environment") {
      return { kind: "configuration", channel: "environment" }
    }
    if (access.channel === "network") {
      return { kind: "network", channel: this.networkChannel(access.target) }
    }
    if (access.channel === "queue" || access.channel === "event_stream") {
      return { kind: "stream", channel: "queue" }
    }
    if (access.channel === "standard_stream") {
      return { kind: "stream", channel: this.standardStreamChannel(access.source) }
    }
    if (access.channel === "external") return { kind: "process", channel: "process" }

    return { kind: "unknown", channel: "unknown" }
  }

  private static networkChannel(target: string | undefined): IrBoundaryChannel {
    const value = (target ?? "").trim().toLowerCase()
    if (value.startsWith("https://") || value.startsWith("wss://")) return "https"
    if (value.startsWith("http://") || value.startsWith("ws://")) return "http"
    if (value.startsWith("/")) return "http"
    if (value.startsWith("https:")) return "https"
    if (value.startsWith("http:")) return "http"

    return "unknown"
  }

  private static standardStreamChannel(source: string): IrBoundaryChannel {
    const value = source.toLowerCase()
    if (
      value.includes("stderr") ||
      value.includes("console.error") ||
      value.includes("console.warn")
    ) {
      return "stderr"
    }

    return "stdout"
  }

  private static target(
    access: IrDataAccess,
    kind: IrBoundaryEndpointKind,
    channel: IrBoundaryChannel,
  ): IrBoundaryTarget {
    if (kind === "network") return this.networkTarget(access.target)
    if (channel === "database") return this.databaseTarget(access.target)
    if (channel === "filesystem") return this.pathTarget(access.target)
    if (channel === "environment") return this.labeledTarget(access.target, "unknown-source")
    if (channel === "queue") return this.labeledTarget(access.target, "unknown-source")
    if (channel === "stdout" || channel === "stderr") {
      return { status: "resolved", identity: channel, reason: null }
    }
    if (channel === "process") return this.commandTarget(access.target)

    return { status: "unresolved", identity: null, reason: "unknown-source" }
  }

  private static databaseTarget(target: string | undefined): IrBoundaryTarget {
    const value = (target ?? "").trim()
    if (value === "") return { status: "unresolved", identity: null, reason: "unknown-source" }
    if (SQL_STATEMENT.test(value)) {
      return { status: "unresolved", identity: null, reason: "dynamic" }
    }
    const normalized = this.normalizePath(value)
    const identity = DATABASE_FILE.test(normalized)
      ? `sqlite:${normalized}`
      : `database:${normalized}`

    return { status: "resolved", identity, reason: null }
  }

  private static pathTarget(target: string | undefined): IrBoundaryTarget {
    const value = (target ?? "").trim()
    if (value === "") return { status: "unresolved", identity: null, reason: "dynamic" }

    return { status: "resolved", identity: this.normalizePath(value), reason: null }
  }

  private static networkTarget(target: string | undefined): IrBoundaryTarget {
    const value = (target ?? "").trim()
    if (value === "") return { status: "unresolved", identity: null, reason: "dynamic" }
    const match = ABSOLUTE_URL.exec(value)
    if (match === null) {
      return { status: "unresolved", identity: null, reason: "unknown-source" }
    }
    const protocol = (match[1] ?? "").toLowerCase()
    const authority = match[2] ?? ""
    const credentials = authority.lastIndexOf("@")
    const host = (credentials === -1 ? authority : authority.slice(credentials + 1)).toLowerCase()
    if (host === "") return { status: "unresolved", identity: null, reason: "unknown-source" }
    const path = this.normalizeUrlPath(match[3] ?? "")

    return { status: "resolved", identity: `${protocol}://${host}${path}`, reason: null }
  }

  private static commandTarget(target: string | undefined): IrBoundaryTarget {
    const value = (target ?? "").trim().replace(/\s+/g, " ")
    if (value === "") return { status: "unresolved", identity: null, reason: "dynamic" }

    return { status: "resolved", identity: value, reason: null }
  }

  private static labeledTarget(
    target: string | undefined,
    missingReason: IrBoundaryTarget["reason"],
  ): IrBoundaryTarget {
    const value = (target ?? "").trim()
    if (value === "") return { status: "unresolved", identity: null, reason: missingReason }

    return { status: "resolved", identity: value, reason: null }
  }

  private static operation(access: IrDataAccess, channel: IrBoundaryChannel): IrBoundaryOperation {
    if (channel === "process") return "exec"
    if (channel === "queue" && access.kind === "write") return "send"
    if (channel === "queue" && access.kind === "read") return "receive"
    if (access.channel === "network" && access.kind === "write") return "send"

    return access.kind === "read" ? "read" : "write"
  }

  private static label(
    kind: IrBoundaryEndpointKind,
    channel: IrBoundaryChannel,
    target: IrBoundaryTarget,
  ): string {
    if (target.status !== "resolved" || target.identity === null) {
      const prefix = target.status === "ambiguous" ? "Ambiguous" : "Unresolved"
      return `${prefix} ${this.channelLabel(kind, channel)} boundary`
    }
    if (channel === "database") {
      if (target.identity.startsWith("sqlite:")) {
        return `SQLite database ${target.identity.slice("sqlite:".length)}`
      }
      return `Database ${target.identity}`
    }
    if (channel === "filesystem") return `Filesystem ${target.identity}`
    if (channel === "https" || channel === "http") return `Network ${target.identity}`
    if (channel === "environment") return `Environment ${target.identity}`
    if (channel === "queue") return `Queue ${target.identity}`
    if (channel === "stdout") return "Standard output"
    if (channel === "stderr") return "Standard error"
    if (channel === "process") return `Process ${target.identity}`
    if (channel === "library") return `Library ${target.identity}`

    return `${this.channelLabel(kind, channel)} ${target.identity}`
  }

  private static channelLabel(kind: IrBoundaryEndpointKind, channel: IrBoundaryChannel): string {
    if (channel === "database") return "database"
    if (channel === "filesystem") return "filesystem"
    if (channel === "environment") return "environment"
    if (channel === "queue") return "queue"
    if (channel === "process") return "process"
    if (channel === "stdout" || channel === "stderr") return "stream"
    if (channel === "https" || channel === "http") return "network"
    if (channel === "cli") return "CLI"
    if (channel === "library") return "library"
    if (channel === "unknown") return kind === "unknown" ? "I/O" : kind

    return channel
  }

  private static unknowns(
    kind: IrBoundaryEndpointKind,
    channel: IrBoundaryChannel,
    target: IrBoundaryTarget,
  ): string[] {
    if (target.status === "resolved") return []
    const subject = channel === "unknown" ? this.channelLabel(kind, channel) : channel

    return [`${target.status} ${subject} target (${target.reason ?? "unknown-source"})`]
  }

  private static fingerprint(source: string): string {
    const normalized = source.replace(/\s+/g, " ").trim()
    return createHash("sha256").update(normalized, "utf8").digest("hex")
  }

  private static normalizePath(value: string): string {
    const normalized = value.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+/g, "/")
    if (normalized.length > 1 && normalized.endsWith("/")) return normalized.slice(0, -1)

    return normalized
  }

  private static normalizeUrlPath(value: string): string {
    if (value === "" || value === "/") return ""
    if (value.length > 1 && value.endsWith("/")) return value.slice(0, -1)

    return value
  }
}
