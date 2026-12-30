# Security Policy

## Reporting

Please report vulnerabilities privately to the maintainers instead of opening
a public issue. We aim to respond within a few days.

## Notes for operators

- Set a long random `JWT_SECRET` in production.
- Serve behind HTTPS; auth tokens are stored in `localStorage`.
- Disable the demo seed (`SEED_DEMO=0`) and change/remove the demo account
  before real use.
- Delivery confirmation codes are 4 digits and stored in plain text in v0.1 —
  they are a proof-of-delivery convenience, not a security boundary.
