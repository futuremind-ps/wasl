# Contributing to Wasl

Thanks for helping Arabic delivery companies dispatch better.

## Development

```bash
npm install
npm run dev        # API :4000, web :5173
npm test           # domain + API tests (node:test)
npm run typecheck  # strict TypeScript, server + client
npm run build
```

## Guidelines

- Keep the domain engine (`server/src/domain.ts`) pure and dependency-free;
  every new rule needs a unit test.
- Arabic-first UI: new strings in Arabic, RTL-safe layout, Western digits for
  money and codes are fine.
- Money is always integer minor units. Never use floats for cash.
- Honest features only: if something is a stub (e.g. WhatsApp sending), label
  it as such in UI and docs.
- Run typecheck + tests before opening a pull request.
