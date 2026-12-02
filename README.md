# E&S Risk Lens Community

**A reference application showing how to compose and customize Risk Lens Core for environmental and social practice.**

E&S Risk Lens helps practitioners connect original documents and applicable requirements to findings, action plans and ongoing follow-through. Community demonstrates the shared [Risk Lens Core](https://github.com/categori-se/es-risk-lens-core) workflows on infrastructure you control, and provides a starting point for your own organization, interface and deployment.

Use it for ESIA and management-plan reviews, environmental and social due diligence, corrective-action planning, and periodic monitoring. Keep the project record connected across assignments while preserving each account's evidence custody and each engagement's mandate.

[Project website](https://categori-se.github.io/es-risk-lens-community/) · [Core repository](https://github.com/categori-se/es-risk-lens-core) · [Roadmap](docs/ROADMAP.md) · [Contribute](CONTRIBUTING.md)

Fresh deployments start empty. Hosted demonstrations and worked project materials are separately controlled and are not packaged with this source. The included configuration and styling examples contain no project records.

See [customizing Community](docs/CUSTOMIZING.md) for presentation, organization and workflow extension points.

## A working record from evidence to follow-through

| Work | What it connects |
| --- | --- |
| Define the assignment | Project, client mandate, engagement, scope, review period and applicable requirement editions. |
| Organize documents | Sources, exact versions, useful metadata, thematic attributes and citations. |
| Assess and explain | Evidence coverage, applicability, findings, uncertainty and conflicting information. |
| Plan actions | Proposed measures, responsible parties, deadlines or milestones, and verification evidence. |
| Continue monitoring | Reporting periods, submissions, observations, recurring obligations and changes over time. |
| Review and hand over | Attributable decisions, retained history, reports and authorized exports. |

Projects can connect several institutions and successive financing transactions. A document's publishing institution remains distinct from a lender's reliance on it. Historical lender actions, independent expert judgments and model recommendations remain separate.

## Architecture and operation

Community contains the local application and CLI composition. Core owns shared records, contracts and services. Optional managed hosting, organizational operations and separately licensed content are independent components; they are not required for the manual workflow.

The local service is for one operating-system owner's workspace. Account folders organize that owner's work; they are not a substitute for independently authenticated users in a multi-user service. Store private project data outside the installed application and include it in your own backup arrangements.

The release's package manifest and lockfile define its runtime and dependency versions. See the included installation instructions for the supported commands and optional document tools. Packaged desktop installers are roadmap work.

## Run locally

Install Node.js 24 or later, clone the repository, and run:

```sh
npm ci
npm start -- --data /absolute/path/to/private-workspace
```

Open <http://127.0.0.1:4173>. Keep the service bound to loopback. The dependency lock pins the public Core revision; no Categori account, subscription or model provider is required for manual work.

The in-app command line and local CLI use the same manual workflow contracts:

```sh
npm run cli -- help
npm test
npm run test:installation
```

Supply detailed requirements and source documents that you are permitted to use. The public release does not bundle an institutional policy corpus, client records, model weights or separately installed native document tools.

## AI integrations: current focus

We are improving the interfaces that let models help identify environmental and social risks, compare evidence against requirements, and propose management actions. The work is focused on useful, reviewable output:

- Cite the source version and passage behind a proposed finding or action.
- Preserve dates, transaction scope and applicable policy editions.
- Distinguish historical commitments from expert assessments and model suggestions.
- Use explicit source permissions and processing choices, including local or customer-configured model routes.
- Evaluate recommendations against dated examples and record corrections rather than treating generated text as an approval.

AI is optional. Practitioners retain responsibility for scope, interpretation, findings and professional approval. See the [roadmap](docs/ROADMAP.md) for current work and planned capabilities.

## Help build it

We welcome environmental and social practitioners, developers, document specialists, designers and researchers. Help us improve everyday work: describe a difficult review task, contribute an authorized synthetic example, test an export, improve accessibility, or evaluate a model's cited proposal.

Read [CONTRIBUTING.md](CONTRIBUTING.md), then open an issue or pull request. Share only material you are entitled to publish. Client records, institutional originals, restricted forms, credentials and private service configuration should stay outside the public repository.

## Licence and software credits

Application-owned source is licensed under [Apache-2.0](LICENSE). Risk Lens builds on open-source runtimes, document tools and shared components; their licences and notices remain intact. See [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) and [NOTICE](NOTICE). The software licence does not grant rights to project documents, standards, trademarks or model weights.
