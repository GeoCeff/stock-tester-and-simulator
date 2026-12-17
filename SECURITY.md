# Security Policy

## Supported version

Only the latest version on `main` (2.x) receives security fixes.

## Reporting a vulnerability

Open a GitHub issue if the report contains no exploit details. Otherwise contact the repository
owner privately through GitHub. Include a short description, steps to reproduce, expected and
actual behavior, and the affected files or configuration.

## Security model

Stock Lab is a single-user local application. It is not designed to be exposed to a network.

- The server binds to `127.0.0.1` only and rejects requests whose `Host` or `Origin` is not local.
- Secrets (`OPENAI_API_KEY`) are read from the environment of the server process. They are never
  stored in the repository, in `data/`, or sent to the browser. Nothing in this repository needs
  a committed key.
- `data/` (account IDs, orders, audit log) is gitignored.
- News headlines, AI output and IBKR fields are untrusted. The UI escapes them before rendering.
- TLS verification is disabled only for a `localhost` IBKR gateway, which uses a self-signed
  certificate.
- Live orders need an explicit startup flag plus every server-side gate in
  [docs/SAFETY_GATES.md](docs/SAFETY_GATES.md). The browser cannot bypass them.
