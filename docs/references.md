# References

## Tools composed by the generated spec product

- TypeScript compiler API: [typescriptlang.org/docs/handbook/compiler-options](https://www.typescriptlang.org/docs/handbook/compiler-options.html)
- Bun SQLite: [bun.sh/docs/api/sqlite](https://bun.sh/docs/api/sqlite)
- React and Vite for the workbench, and Ajv for schema validation (see
  `package.json`)

The remaining tools in this document are landscape and research references,
not composed dependencies or generated exports.

### Retired tools (not composed)

LikeC4, StrictDoc, and Quint are retired curated-spec tools under decision
[0016](design-decisions/0016-generated-spec-product.md). They are absent from
`package.json`, are not inputs or exports of the current product, and are kept
here only as historical landscape references:

- LikeC4: [likec4.dev](https://likec4.dev/)
- StrictDoc: [features](https://strictdoc-project.github.io/features)
- Quint: [quint.sh](https://quint.sh/), [FAQ and LLM kit](https://quint.sh/faq), [formal verification tool reference](https://quint.sh/guides/formal-verification-tools)
- Structurizr: [structurizr.com](https://structurizr.com/), [AI and MCP](https://docs.structurizr.com/ai)
- Doorstop: [doorstop.readthedocs.io](https://doorstop.readthedocs.io/)
- OpenFastTrace: [openfasttrace.itsallcode.org](https://openfasttrace.itsallcode.org/)
- SysML v2: [release repository](https://github.com/Systems-Modeling/SysML-v2-Release)
- GitHub Spec Kit: [github/spec-kit](https://github.com/github/spec-kit)
- SpecD: [specd-sdd/SpecD](https://github.com/specd-sdd/SpecD)
- Reqvire: [reqvire-org/reqvire](https://github.com/reqvire-org/reqvire), [documentation](https://www.reqvire.org)

## Semantic standards and tooling

- RDF 1.1: [W3C recommendation](https://www.w3.org/TR/rdf11-concepts/)
- OWL 2: [W3C recommendation](https://www.w3.org/TR/owl2-overview/)
- SKOS: [W3C recommendation](https://www.w3.org/TR/skos-reference/)
- SHACL: [W3C recommendation](https://www.w3.org/TR/shacl/)
- SPARQL 1.1: [W3C recommendation](https://www.w3.org/TR/sparql11-overview/)
- Oxigraph: [oxigraph.org](https://oxigraph.org/)
- Apache Jena: [jena.apache.org](https://jena.apache.org/)
- Model Context Protocol: [modelcontextprotocol.io](https://modelcontextprotocol.io/)

## Formal methods

- TLA+: [lamport.azurewebsites.net/tla/tla.html](https://lamport.azurewebsites.net/tla/tla.html)
- Alloy: [alloytools.org](https://alloytools.org/)
- Apalache: [apalache-mc.org](https://apalache-mc.org/)
- Verus: [verus-lang.github.io/verus/guide/](https://verus-lang.github.io/verus/guide/)
- Kani: [model-checking.github.io/kani/](https://model-checking.github.io/kani/)
- Prusti: [viperproject.github.io/prusti-dev/](https://viperproject.github.io/prusti-dev/)

## Requirements and traceability

- EARS: [requirements syntax overview](https://alistairmavin.com/ears/)
- OpenFastTrace tracing model: [user guide](https://openfasttrace.itsallcode.org/user_guide/user_guide.html)
- StrictDoc traceability: [user guide](https://strictdoc.readthedocs.io/en/latest/latest/docs/strictdoc_01_user_guide-TRACE.html)

## Context and research

- InfoQ, "Spec Driven Development: When Architecture Becomes Executable" (2026): [article](https://www.infoq.com/articles/spec-driven-development)
- arXiv, "Grounding AI Agents in Contracts: An Empirical Evaluation of Spec-Driven Test Generation" (2026): [2608.17177](https://arxiv.org/abs/2608.17177)
- arXiv, "Beyond Type-checking: Towards Holistic Evaluation of Formal Specification Generation" (2026): [2610.10604](https://arxiv.org/abs/2610.10604)
- arXiv, "TLA-Prover: Verifiable TLA+ Specification Synthesis" (2026): [2606.06133](https://arxiv.org/abs/2606.06133)
- Thoughtworks Technology Radar, Quint (November 2026): [entry](https://www.thoughtworks.com/en-us/radar/languages-and-frameworks/quint)
