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
- `data/` (account settings, paper orders, audit log) is gitignored.
- News headlines, AI output and imported CSV fields are untrusted. The UI escapes them before rendering.
- Stock Lab has no broker integration and no route that can place a real order.
