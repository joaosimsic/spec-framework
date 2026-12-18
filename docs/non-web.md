# Non-web projects

The generated spec does not assume HTTP.

## Observed boundary kinds

These are observed surfaces and boundary channels, not entry-point kinds. The
entry-point kind enum stays closed (`cli`, `http_route`, `application_main`,
`library_api`, `event_handler`); file, network, and configuration accesses
appear as directional boundary sources and sinks reachable from those entries.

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

The source-system-sink lineage model is channel-agnostic: a CLI argument,
file read, library parameter, or configuration value can be a source boundary;
a file write, stream output, returned value, or external protocol call can be a
sink boundary. Directional roles apply to every observed boundary kind, not only
HTTP. See [data lineage](architecture/data-lineage.md).

Entry-point detection is narrower than boundary classification. The TypeScript
adapter auto-detects CLI commands from bin `switch` dispatch, callable
`package.json` export surfaces as library APIs (type-only exports excluded),
and queue or event subscription registrations with a literal topic and a named
handler symbol as `event_handler` entries carrying topic metadata. Scheduled
jobs, UI handlers, inline anonymous handlers, and dynamic-topic registrations
are configured-only: declare them as `event_handler` includes in
`spec-framework.json`, with the configured name as the queue topic. File reads
and writes classify as filesystem boundary accesses (including config-file
reads), environment reads as configuration endpoints, `fetch` and socket-style
connect calls as network accesses (non-URL and dynamic targets stay explicitly
unresolved), and queue publish, subscribe, consume, and bus-style
registration or emission calls as queue accesses.

Runtime capture from decision
[0052](design-decisions/0052-interactive-runtime-capture.md) (partially implemented) uses the same
session and observation contract for every adapter: HTTP request composer, CLI
command runner, and queue or event injector. The queue/event adapter is
implemented by writing a canonical newline-delimited JSON envelope to sandbox
stdin from decision
[0065](design-decisions/0065-queue-event-capture-adapter.md); broker-native
transports remain deferred. Non-web inputs are first-class capture actions, not
an HTTP-shaped afterthought.

## Limits

- Static analysis cannot prove runtime behavior.
- Runtime capture records scenario-scoped observations of CLI, queue, file,
  and network boundaries at entry-surface scope; internal callable observation
  remains target direction, and unobserved behavior stays explicit.
- Protocol semantics may require configured external checks.
- Hardware behavior may require manual inspection or simulation evidence.
- Unknown APIs remain unknown.

## Rule

Do not invent HTTP endpoints to fit an API-shaped tool. Record the observed
surface and its evidence.
