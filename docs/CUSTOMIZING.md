# Customize the Community reference application

Community demonstrates one way to compose E&S Risk Lens Core. Use it as a starting point for your own organization's interface and deployment while retaining the shared evidence, review and history contracts.

The source contains no underlying project database. Fresh deployments start empty. Hosted demonstration materials, real reference projects, client records, detailed policy content and model weights remain separately controlled inputs.

## Choose your composition

| Layer | Where to work | Preserve |
| --- | --- | --- |
| Domain behavior and typed records | The public Core interfaces, including `src/lib/engagement-domain.js`, `src/lib/document-attributes.js` and `src/lib/es-ai-contracts.js`. | Stable source/version identities, scoped authority and distinct historical, expert and model layers. |
| Practitioner interface | Community's `src/components/` modules and local application shell. | Inspectable citations, clear draft/review states, keyboard access and readable controls. |
| Default presentation | Community's `src/styles/theme.css` and feature styles such as `src/styles/local-workspace.css`; the shared foundation is Core's `vendor/app-core/styles/theme.css`. | Light/dark contrast, visible focus and adequate touch targets. |
| Deployment composition | Community's `server/local-workspace.mjs`, documented CLI and the pinned Core dependency. | Loopback defaults and a separate private data directory; independently authenticated authority if you build a multi-user service. |
| Requirements and project inputs | Explicit intake of material you are permitted to store and process. | Ownership, source-use decisions, citations and the distinction between public availability and permission. |

Use `examples/organization.json` as an authored implementation brief for a fork or downstream composition. It is not automatically loaded as application settings and confers no identity, role, document rights or project access.

## Change styles through the application

Open **Account settings → App stylesheets**, or use the local `/app-styles` page with the selected account and app `risk-lens`. Upload `examples/theme.css` or edit CSS in the form, preview it, save a named version, then explicitly select and apply its stylesheet stack.

Saved sheets have retained versions. Later sheets override earlier ones. Select earlier versions to roll back, or choose **Use default app styles** to disable the stack without deleting its history. Download the saved CSS or the stylesheet JSON backup separately from your engagement dossiers.

The sample uses `:scope` so its presentation rules remain within the application root. Stylesheet sources cannot load external assets or scripts. Do not hide access, review-state or evidence warnings in a custom theme.

For a source-level palette, adjust the paired tokens in `src/styles/theme.css`, for example:

```css
:root {
  --app-theme-accent-light: #175d7a;
  --app-theme-accent-soft-light: #e2f0f5;
  --app-theme-accent-dark: #89cfe6;
  --app-theme-accent-soft-dark: #153541;
}
```

The shared foundation maps palette values to semantic roles such as `--app-accent`, `--app-background`, `--app-text` and `--app-border`. The app exposes aliases such as `--green`, `--bg`, `--ink` and `--line`. Check both system modes, focus indicators, tables, forms and small screens after a change.

## Configure work without changing its meaning

Create local accounts, projects and engagements for your own work. Supply the requirement definitions and documents you are permitted to use. The initial framework and project registers are empty. Add your own framework identity and permitted requirement definitions through the supported Core interfaces before importing a detailed pack. No institutional register, criterion corpus or hosted example database is distributed.

For a source composition, the public framework API accepts your own identity metadata:

```js
import {registerFrameworkDefinition} from "@categori/es-risk-lens-core/lib/framework-register.js";

registerFrameworkDefinition({
  id: "organization-criteria",
  institution: "Your organization",
  name: "Your assessment criteria",
  edition: "Your version"
});
```

Register the definition during your composition's startup. This process-level API does not load a policy document, persist a catalogue or grant source-use permission; your composition supplies those separate configuration and intake steps.

Use `npm run cli -- help` to inspect the commands available in the current release. Build organization-specific screens and defaults around the public contracts. Display names, branding and responsibility labels do not grant service access or source rights.

## Add an optional AI route

Manual work does not require a model. A downstream composition can use the public AI contracts to connect an explicitly configured, authorized local, customer-network or compatible remote route. Keep credentials outside the repository and ask for only the source context the operation needs.

Preserve the draft schema, citations, dates, uncertainty and human review operations. Accepting a model draft is distinct from professional approval, report issue or action closure. Do not add automatic remote fallback or infer training permission from document availability.

## Verify your changes

Run the repository's `npm test` and `npm run test:installation` checks, then exercise your changed workflow with minimal invented inputs. Check empty first-run behavior, source custody, history, authorized export/restore and denied access, as well as your interface changes.

When preparing a multi-user or hosted deployment, keep its identity, storage, permissions and operations configuration separate from the public source. Premium hosting, advanced maintained connectors and separately licensed material can be added through explicit boundaries rather than changing the shared record semantics.
