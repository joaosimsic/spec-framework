import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureHash } from "./capture-hash"
import type { RuntimeCaptureHashChainEntry, RuntimeObservation } from "./capture-types"

export interface RuntimeCaptureChainResult {
  entries: RuntimeCaptureHashChainEntry[]
  sessionHash: string
}

export class RuntimeCaptureChain {
  static build(
    scenarioId: string,
    scenarioHash: string,
    sessionId: string,
    observations: RuntimeObservation[],
  ): RuntimeCaptureChainResult {
    const genesis = this.genesis(scenarioId, scenarioHash, sessionId)
    let previous = genesis
    const ordered = [...observations].sort((left, right) => left.sequence - right.sequence)
    const entries = ordered.map((observation) => {
      const observationHash = this.observationHash(observation)
      const chainHash = RuntimeCaptureHash.sha256(`${previous}\u0000${observationHash}`)
      previous = chainHash
      return {
        sequence: observation.sequence,
        observation_id: observation.id,
        observation_hash: observationHash,
        chain_hash: chainHash,
      }
    })

    return { entries, sessionHash: previous }
  }

  static observationHash(observation: RuntimeObservation): string {
    return RuntimeCaptureHash.objectHash(observation)
  }

  static verify(
    scenarioId: string,
    scenarioHash: string,
    sessionId: string,
    observations: RuntimeObservation[],
    entries: RuntimeCaptureHashChainEntry[],
    sessionHash: string,
  ): Result<true, string> {
    const expected = this.build(scenarioId, scenarioHash, sessionId, observations)
    if (entries.length !== expected.entries.length) {
      return fail("runtime capture hash chain length does not match observations")
    }
    for (const [index, entry] of entries.entries()) {
      const actual = expected.entries[index]
      if (actual === undefined) return fail("runtime capture hash chain is incomplete")
      if (
        entry.sequence !== actual.sequence ||
        entry.observation_id !== actual.observation_id ||
        entry.observation_hash !== actual.observation_hash ||
        entry.chain_hash !== actual.chain_hash
      ) {
        return fail(`runtime capture hash chain entry ${entry.sequence} does not match`)
      }
    }
    if (sessionHash !== expected.sessionHash) {
      return fail("runtime capture session hash does not match observations")
    }

    return ok(true)
  }

  static artifactHashes(files: Record<string, string>): Record<string, string> {
    return Object.fromEntries(
      Object.keys(files)
        .sort()
        .map((name) => [name, RuntimeCaptureHash.sha256(files[name] ?? "")]),
    )
  }

  private static genesis(scenarioId: string, scenarioHash: string, sessionId: string): string {
    return RuntimeCaptureHash.sha256(
      ["runtime-capture-chain", scenarioId, scenarioHash, sessionId].join("\u0000"),
    )
  }
}
