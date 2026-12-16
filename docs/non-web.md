# Non-web projects

The generated spec does not assume HTTP.

## Observed boundary kinds

| Kind          | Examples                             | Evidence                            |
| ------------- | ------------------------------------ | ----------------------------------- |
| Library API   | TypeScript exports, package exports  | exported symbols and signatures     |
| CLI           | commands, flags, exit codes, streams | bin entries, shebangs, CLI dispatch |
| File format   | config, archive, data files          | file reads/writes, schemas          |
| IPC           | socket, queue, shared memory         | network/queue data access           |
| Wire protocol | TCP/UDP, RPC                         | network calls and message types     |
| Event         | domain event, telemetry              | queue and event calls               |
| Hardware      | registers, buses                     | configured external evidence        |

## Generated behavior

For a library + CLI + file format repository, the generated spec can show:

- CLI entry points;
- exported library functions and classes;
- file reads and writes;
- external dependencies;
- observed contracts from package exports and CLI metadata;
- flows from CLI or public functions to sources and sinks.

The target source-system-sink lineage model is channel-agnostic: a CLI argument,
file read, library parameter, or configuration value can be a source boundary;
a file write, stream output, returned value, or external protocol call can be a
sink boundary. Directional roles apply to every observed boundary kind, not only
HTTP. See [data lineage](architecture/data-lineage.md).

## Limits

- Static analysis cannot prove runtime behavior.
- Protocol semantics may require configured external checks.
- Hardware behavior may require manual inspection or simulation evidence.
- Unknown APIs remain unknown.

## Rule

Do not invent HTTP endpoints to fit an API-shaped tool. Record the observed
surface and its evidence.
