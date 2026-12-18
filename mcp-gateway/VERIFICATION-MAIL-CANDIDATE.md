# Goldy Account HTML verification mail — candidate 20261218-2107

Scope: add server-side template and test-only sender adapter. No existing file, production route, deployment, account or database is modified. The currently deployed Render MCP branch is deliberately untouched.

Verified audit (2026-12-18): Firebase project `goldy-apps-account` sends the default English template, with the custom action URL `https://goldy-apps.github.io/account/verify/`; its custom SMTP switch is OFF. Render workspace My Workspace has two existing free services; `goldy-apps-mcp` is from `memory`, `candidate/20261217-1821-mcp`, and already depends on Firebase Admin. Its direct environment variable names do not include Amazon SES or Firebase Admin credential settings. Linked environment groups were not inspected. AWS SES console returned HTTP 403 in the inspection session; production access, region, verified sending identity, quotas, costs and credentials are unconfirmed. No email was sent.

## Candidate module

- `verification-mail.mjs`: validates the original Firebase link against the fixed website and project API key, keeps its exact URL in the HTML button, renders Chinese/English text, references the official website logo, and produces a plain text fallback. SVG may not render in every email client, so the visible Goldy Apps text and alt text provide fallback; confirm in real inbox before launch.
- `createCandidateVerificationSender`: accepts existing Firebase Admin Auth and AWS SDK v3 SESv2 client/command constructor through dependency injection. It requires a verified ID token from this project and uses the email of the existing unverified Firebase user only; no arbitrary destination accepted. Single test recipient, explicitly enabled, in-memory cooldown. No link or token returned. SES acceptance is not inbox delivery.
- `node --test verification-mail.test.mjs`: simulated tests, no real credentials or send.

## Before a live test

1. Confirm SES console region, existing verified From identity, production or sandbox status, sending allowance and cost; use an already verified test recipient if sandboxed. Do not create duplicate resources or incur fees without authorization.
2. Confirm existing Firebase Admin authorization and least privilege necessary for verifying ID tokens and generating email action links. Keep credentials in approved secure server storage; never commit or log them. Verify existing project ID and exact API key. Configure AWS SES credentials securely with send-only scope for the approved identity. Do not put credentials into frontend code.
3. Install/pin the AWS SDK v3 SESv2 package in the existing backend only after credentials and region are confirmed; initialize the existing Admin Auth instance and SESv2 client; inject them into the candidate sender. Perform a narrowly approved live test with a single known existing unverified account and verify SES MessageId, inbox display, click action, and Firebase `emailVerified` change. Do not log the link. Confirm PNG brand asset if SVG is blocked.
4. Only after real inbox success, integrate the approved shared account registration/resend flow on the current canonical frontend. Add durable distributed recipient/IP rate limits and abuse protection before public route activation, retain built-in email fallback until rollout is verified. Do not expose a callable public endpoint from this candidate. No data migration or changes to other app features.

Official references: https://firebase.google.com/docs/auth/admin/email-action-links and https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html
