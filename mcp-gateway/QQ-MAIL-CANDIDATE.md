# QQ Mail backend foundation (not deployed)

Separate, server-only QQ credential store and IMAP/SMTP adapter. No production routes, flags, dependencies, or Gmail code are changed by this candidate. No secrets are included.

- Runtime wiring must use the existing verified Goldy Account identity service. Bind using the server-verified UID only, verify IMAP before persisting, keep the dedicated key in the secret manager, and never return or log codes. Deny Firestore client access to the QQ collection. Do not enable binding until that denial has been verified. Do not put auth responses in the service worker cache.
- IMAP can list inbox / provider-identified Sent and read plain text and attachment metadata. Add pagination, UIDVALIDITY-aware IDs, authorized attachment download, per-Goldy-UID and mailbox UI state, authenticated rate limits, and concurrency safeguards before exposing the routes. Never render untrusted message HTML.
- Integrate pinned, audited imapflow, nodemailer and mailparser versions with their exports and verify real server behavior before release. Unit tests use injected substitutes; they do not contact real mailboxes.
- [Render Free compute](https://render.com/docs/free#other-limitations) blocks outbound TCP 465 (and 25/587). Keep QQ SMTP disabled until an approved backend can use QQ SMTP over TLS and a real send test has passed. Do not substitute SES as the QQ From address or claim delivery from SMTP acceptance. For existing messages and Gmail, never overwrite existing grants, state, or the production gateway branch.
- Run `node --test qq-mail.test.mjs` from this directory. End-to-end validation still requires a consented personal QQ mailbox and actual connectivity from the deployed backend.
