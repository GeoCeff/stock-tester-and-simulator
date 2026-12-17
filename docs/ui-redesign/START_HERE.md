# Stock Lab | Opus redesign kit

Copy this whole folder into your repository (for example `docs/ui-redesign/`). Do not copy its reference assets into the production UI.

1. On a machine with internet, run `python fetch_references.py` (or `py fetch_references.py` on Windows). This retrieves official screenshots into `references/official/`; see the reference guide for manual alternatives. Original offline layout mockups already exist in `references/concepts/`.
2. Open Claude Opus in the repository root. Paste the launch prompt below, substituting the path if needed.
3. Complete one phase per session when usage is constrained. Ask Opus to resume from `UI_REDESIGN_PROGRESS.md` rather than re-pasting all the files.

## Launch prompt

> Read `docs/ui-redesign/MASTER_PROMPT.md` in full, then `DESIGN_SPEC.md`, `IMPLEMENTATION_PLAN.md`, `ACCEPTANCE_TESTS.md` and `references/README.md` in the same folder. Inspect the local concept PNGs and the official platform screenshots; download or open the linked originals if missing. Audit the actual Stock Lab repository before making changes. Begin Phase 0 and proceed only through the next coherent, verifiable phase within the current session. Maintain `UI_REDESIGN_PROGRESS.md` in the repository. Do not merely produce advice or a mockup: implement the approved scope in the actual frontend. Never connect to or transmit orders to a real brokerage during testing. Preserve all execution gates, all 21 existing analysis tabs, data contracts and behavior. Keep Stock Lab's own branding. Use the design spec as the target and the actual code as the source of truth for supported functionality. Report real test results and limitations.

## Resume prompt

> Resume the Stock Lab UI redesign. Read the progress document, current git diff, relevant phase in the implementation plan and design spec. Verify the preceding phase's acceptance criteria, implement the next unfinished phase, capture screenshots and run appropriate tests in a non-transmitting environment. Update the progress document before finishing. Do not redo completed work or change trading logic.

## Contents

- `MASTER_PROMPT.md` — controlling instructions, product context and requirements.
- `DESIGN_SPEC.md` — precise layout, tokens, component specifications and state behavior.
- `IMPLEMENTATION_PLAN.md` — bounded phased implementation and handoffs.
- `ACCEPTANCE_TESTS.md` — visual, functional and safety verification matrix.
- `references/README.md` — source URLs, component mappings and local concept images.
- `fetch_references.py` — standard-library screenshot downloader (optional).

The official screenshot URLs were verified through web access, but the file-creation environment could not fetch their binary contents. No official screenshot is falsely represented as bundled. Local PNGs are original Stock Lab concepts with fictitious demo values; they are not broker screenshots or an implementation of your repository.
