# Goldy Apps MCP candidate 20261217-1821

Independent Render candidate, not part of the published Memory UI. No database or local persistent store. Default locked; /healthz only confirms process health, not data synchronization.

## Implemented
- Stateless Streamable HTTP /mcp, official MCP SDK.
- Existing Firebase Goldy Account project verification using a fresh Firebase ID token and a single allowlisted UID. The bearer proof is staging-only and expires; it is NOT yet a permanent ChatGPT OAuth integration.
- Existing Drive root identity derived from SHA-256("uid:"+verified UID), same application private appProperties, exact bound Drive permission ID and existing root only. Never creates a replacement root or requests full-drive permission.
- Scoped drive.file refresh grant, must be from the same Google Cloud OAuth app and explicitly consented. If it cannot see the existing root, fail closed; do not silently expand permission. No credentials committed.
- Create note, create reminder record, combined note/reminder, plain-text document, limited search; no historical update or delete until verified conditional-write support. Reminder storage does not establish Apple/system push.
- Request IDs deduplicate normal retries; a single-instance process write lock reduces races. No database; cross-process exactly-once and historical concurrent writes not claimed.

## Secure setup required before enabling
1. Confirm existing Goldy Account UID in Firebase Authentication (project goldy-apps-account). Obtain a server-appropriate OAuth client / explicit drive.file offline grant in the same Google Cloud project as the existing Drive app. Confirm the exact linked Drive permission ID and root accessibility, without broadening access.
2. Set GOLDY_FIREBASE_PROJECT, GOLDY_FIREBASE_API_KEY (existing public web config), GOLDY_ALLOWED_UID, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOLDY_DRIVE_PERMISSION_ID in Render Environment only. Do not put tokens or secrets in GitHub/chat. Set GOLDY_GATEWAY_ENABLED=true only after validation; default false.
3. Complete durable OAuth linking for the existing private ChatGPT plugin. The temporary Firebase ID token is not suitable for persistent plugin connection. Do not configure mcp.json as live before verifying auth and actual reads/writes.
4. Verify user identity, scoped root, an approved test record, visibility in Magic Memory Cloud, idempotent retry, denied cross-account access, revocation, and reminder status. Keep existing main and UI untouched.

No paid plan or new storage is required for the locked candidate; Render free usage has shared workspace quotas and possible overage billing depending on account settings.

## 20261217-2028 candidate increment
- Added read-only `get_memory_record` using existing verified root and record identity; no raw Drive file ID or document HTML returned.
- Byte-bounded UTF-8 JSON parsing preserves Chinese and emoji across request chunks; retry comparison checks reminder repeat field.
- Build now runs existing cold-start preflight tests and new parser/public-record tests. Test success does not establish OAuth, actual Drive access, or system notification delivery.
- Main and the Memory UI remain unchanged. The existing Render Key Value instance reports persistence off; do not use it as the sole durable reminder/OAuth store. Actual OAuth linking, historical edits/deletes, reliable scheduling and Apple signing remain blocked pending verified dependencies.

## 20261217-2034 OAuth candidate increment
- Added authorization-code/PKCE grant primitives with exact registered redirect, resource and client binding, hashed one-time code and opaque token material, 15-minute access lifetime and non-extending refresh rotation.
- Transaction adapter contract requires atomic code consumption and refresh replacement/revocation, durable replay evidence and storage. Test double is not a production adapter. No OAuth HTTP endpoint, consent UI, live token store or permanent ChatGPT authorization is enabled by this increment.
- Build includes four new unit tests. Existing gateway lock and Drive account checks remain unchanged. No main merge, paid service, data migration or credentials added.

## 20261217-2047 OAuth storage and protocol candidate increment
- Added Firestore transaction adapter for code consumption, token family rotation, spent-token rejection, account-bound access and revocation. Targets the existing Goldy Account Firebase project only when a trusted server-side Firestore client and isolated collections are configured; no new Firebase project, database provisioning or credentials added. Unit tests use a transaction double, not a live database.
- Added unmounted OAuth protocol handlers for authorization/resource discovery metadata, approved redirect, token exchange, refresh and account-bound revocation. Requires a verified pre-registered ChatGPT client, trusted one-time Firebase consent/CSRF verifier, server credentials and verified Firestore permissions before routing. The public MCP gateway remains locked; no new active public OAuth endpoints are claimed.
- New collection names: goldyMcpOAuthV1Codes, goldyMcpOAuthV1Families, goldyMcpOAuthV1Tokens. Must deny direct client reads/writes, use narrowly scoped server identity, establish cleanup/retention and test transaction contention against live Firestore before use. Expired tokens are rejected, but durable cleanup is not yet implemented. No migration of Memory or English data.
- Existing dependency audit reported two high and one moderate vulnerability; do not enable production OAuth until reviewed/remediated. No force-upgrade or production main merge performed.

## 20261217-2055 consent security increment
- Added candidate Firestore consent-session adapter and one-time approval flow. Binds the exact validated OAuth request, verified account, expected origin, secure HttpOnly browser cookie and CSRF secret; 5-minute expiration, hashed secrets, atomic consumption. No account passwords handled.
- Existing Firebase Goldy Account remains the identity source. The trusted identity verifier, browser consent page, route wiring, Firestore credentials and live isolation checks remain required. Collection goldyMcpOAuthV1Consent must deny browser access and have retention cleanup. Unit tests use a transaction double, not live storage.
- No public consent endpoint enabled, no credentials or extra billing, no main merge. Existing dependency vulnerabilities remain a release blocker.

## 20261217-2101 authorization page and runtime candidate increment
- Added gateway HTTP endpoints for MCP authorization/resource discovery, authorize, approve, token, revoke; real server now routes these only when explicitly configured and integration-verified. All remain 503-locked by default. Opaque bearer grants replace temporary Firebase bearer in OAuth mode; legacy staging requires a separate opt-in and cannot be used as fallback in OAuth mode.
- Added official-site oauth-connect.html/js candidate bridge directly referencing the existing common Goldy Account UI; explicit approval, popup source/origin/nonce binding, token posted in request body (never URL or permanent browser storage by bridge). No new account system or gateway password collection. Browser bridge is still on the candidate branch, not published on main; no user-facing active link yet. Popup compatibility and CSS, CSP, actual SDK login and consent must be checked on real devices.
- Added Firebase Admin SDK 14.7.0 runtime, restricted to existing goldy-apps-account project, ID-token verification with revocation check, current account status check and Firestore transaction adapters. Runtime requires existing authorized server credential in Render secret env GOLDY_OAUTH_SERVICE_ACCOUNT_JSON, exact registered client ID and redirect list in GOLDY_OAUTH_CLIENT_ID and GOLDY_OAUTH_REDIRECT_URIS, existing UID/Drive configuration, explicit integration verification and enable flags. No credentials added or read, no project provisioning. A release flag is not evidence of actual validation: keep false until live permissions, callback, account/Drive and revocation tests pass. OAuth grant family cleanup, Firebase password-reset propagation to previously issued grants, full OAuth client interoperability and dependency audit remain unverified. No production data or main changes.

## 20261217-2106 dependency-security candidate increment
- Render structured production npm audit identified vulnerabilities in MCP SDK, Zod and transitive Hono node-server. Updated MCP SDK to 1.32.2, Zod to 4.6.7; Render confirmed high severity count reduced to zero with 31 existing tests passing. Pin Hono node-server to 2.1.3, add actual SDK tool registration/call and transport constructor tests; final audit and deployment must be checked before declaring all resolved.
- Configured only the existing project's public Firebase Web API key and explicit false release/staging flags in Render; no secret added, no production grant or access. Server credentials, registered OAuth client/redirect, allowed UID and scoped Google Drive grant remain unconfigured. Existing business data, main branch and billing untouched.

## 20261217-2107 follow-up
- 2106 passed all 33 tests; the audit exposed additional moderate Hono advisories fixed in 2.1.6. Updated override to 2.1.6; verify production audit and deployment before claiming remediation. Authorization remains locked.

## 20261219-2137 — per-account Drive grant candidate
- Uses the existing trusted Goldy Account Firebase Admin connection and a server-only `goldyMcpDriveGrantsV1` collection. Firestore client rules must deny browser reads/writes to this collection. No account, project, database provisioning, or Memory-record migration.
- `GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY` must represent 32 bytes (standard base64, unpadded base64url, or hex) in Render secrets. Keep release flags and the existing owner allowlist unchanged. The application now starts without a global Drive refresh token. A previously configured single-owner grant can be reused once if Google verifies the exact scope and bound Drive identity; a revoke blocks this automatic import. Staging identity remains available where previously configured but is not a Drive authorization fallback.
- The authenticated `GET /drive/grant` returns only status; `DELETE /drive/grant` removes this gateway's stored grant without removing Google-wide consent or any files. No credential is returned. No public connect endpoint added; an account without existing compatible server consent still needs a verified link flow.
- Unit tests verify encrypted storage, UID binding, restricted scope and revocation locally; real consent, Firestore rules, cross-account isolation, real Drive read/write and revocation must be verified independently before calling this a production integration.
- Deployment dependency review: upgraded the already-installed SES v2 SDK within its existing major version and pinned the resolved dependency graph. The SDK request/response was tested with a local transport; no email was sent for this check.


## 20261220 — Google Drive linking callback candidate (locked)
- Added `POST /drive/oauth/start` for the existing Goldy Apps website only, requiring a fresh Firebase ID bearer from the allowlisted Goldy Account and email verification. Returns an explicit Google consent URL; does not grant permission by itself.
- Added `GET /drive/oauth/callback` as the exact redirect URI `https://goldy-apps-mcp.onrender.com/drive/oauth/callback`. The backend uses PKCE S256, a five-minute single-use state in the existing Firestore project, and server-side code exchange. Only the strict `drive.file` scope and a matching, existing Magic Memory Drive root allow encrypted per-account refresh grant storage. Missing root, broad scope, denied consent and replay fail closed; no new root is created.
- New `GOLDY_DRIVE_LINK_ENABLED=true` gate is independent of the ChatGPT OAuth/gateway release flags; this permits a separately secured Drive consent test while the MCP gateway remains locked. Before setting it, register the exact callback URI on the existing Google OAuth Web client and set `GOLDY_DRIVE_REDIRECT_URI` to that same URI. Reuse existing `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Do not publish tokens or secrets. Production also requires `GOLDY_ALLOWED_UID`, `GOLDY_OAUTH_CLIENT_ID`, `GOLDY_OAUTH_REDIRECT_URIS`, `GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY`, and Firestore server permissions. Do not flip `GOLDY_OAUTH_INTEGRATION_VERIFIED` until real account, Firestore, callback, Drive read/write and revocation tests pass.
- Browser integration into the existing website's bind action is still needed; no new UI was silently added. Google consent may not expose a pre-existing root under `drive.file`; that condition deliberately blocks linking rather than expanding scope. New `goldyMcpDriveLinkV1` collection must deny browser reads/writes and have expired-record cleanup configured; one-time states remain stored until cleanup.
- Unit tests are mocked; passing tests do not establish a successful real Google consent or production Drive write.

- Separate `drive-link-runtime.mjs` initializes only when the Drive linking gate and existing Firebase service account, account allowlist, Google client, exact callback URI and encryption key are configured. It does not enable the MCP OAuth or email tool. The website bind flow still requires integration and testing.

## 20261221-1834｜Google 云翻译后台验证候选
- 基准 267982d5aa6be3abd3f66491b9bb92a04c2bfca7。仅调整 Mail 翻译模块、检查脚本及版本，不修改账号、Drive、QQ/Gmail 授权或其他业务。
- 现有 Render 私有翻译密钥，标准 v2；经已验证 Goldy Account、明确点击和云端同意才发送文字。全应用每月40万字符 Firestore 事务预扣，失败不回退计数；无邮件正文日志。
- 可选构建 smoke（GOLDY_MAIL_GOOGLE_TRANSLATION_SMOKE=true）只发送两段合成问候，不使用真实邮件。先验证后台，正式功能开关另行启用。禁止将密钥写入仓库。


## 20261221-1902｜1848 邮件正文修复（Render 部分）
- Gmail 补取 attachmentId 正文、To/CC 和字符集；QQ MIME 修复源代码保留，AWS Lambda 尚未更新，不能宣称 QQ 正文已经修复。
- 64 项后台测试、11 项 QQ/Gmail 专项测试通过（合成数据）。真实邮箱及 iPhone 未验；翻译保持关闭，无额外费用配置变化。


## 20261222-1209 — private memory authorization pilot (formal gateway remains locked)
- Added whole-pair dedicated Drive client JSON precedence with strict callback and public-client format validation; no changes to existing credentials or mail configuration.
- Added configuration-only /drive/ready, no secret values and no write; optional explicitly owner-allowlisted OAuth pilot flag preserves the formal integration verification lock; pilot test writes remain disabled by default.
- Added RFC 9207 issuer identification for an exact ChatGPT stable redirect, optional and disabled unless explicitly configured. The pilot omits SES send tool; existing email endpoints unchanged.
- Unlisted website pilot entry reuses the official Goldy Account UI. No production app UI/data changes. Actual scoped Google consent and root visibility still require the owner account and credential configuration; do not claim an integrated release before real checks.
- Unit suite 68 passed, dependency audit zero; mocked private-pilot browser flow passed without writing business records. This is not an actual Google authorization or ChatGPT tool-call acceptance.

- Optional public-ID-only repair requires an explicit existing-secret suffix allowlist and valid Google secret format, never replaces legacy values. A suffix check is not proof of a usable credential; actual Google token exchange is required.

### Restore the original Google Web client download
The operator can securely paste the existing, unedited Google Web OAuth client JSON into Render's `GOLDY_DRIVE_OAUTH_CLIENT_JSON`. With an explicitly pinned public Drive client ID, the exact current callback URL and the verified active secret suffix allow reuse even if an older JSON export predates the new callback. Google still independently validates the credential pair and redirect during real authorization. Do not upload the credential file to GitHub or expose tokens. The existing generic keys used by other services are unchanged.


## 20261222-1342 — safe operator diagnostics
- Google web client validation now passes on the live 1315 candidate after the owner restored the existing JSON. The Drive link remains locked pending Firebase/runtime initialization.
- Report fixed diagnostic codes only in private Render application logs, never credential values or exception messages; do not change existing keys, data, scopes, access gates, or public APIs. No production MCP authorization is enabled.


## 20261222-1343 — reuse existing Goldy Account Firebase credential
- The existing OAuth service account value failed field validation; the already configured mail Firebase credential passed the same-project format and private-key checks. Both Drive linking and OAuth now prefer a valid original credential and otherwise reuse the existing valid same-project credential, without writing either value, changing permissions or affecting mail. All UID, scope, callback and encryption gates remain unchanged.
- Actual Firebase identity, Firestore access and Google token exchange remain subject to owner authorization and real pilot checks; no production gateway switch enabled.

## 20261222-1348 — existing Memory system root compatibility
- Verified current Drive frontend supports the existing `goldySystemRole: app:memory` folder directly below the personal Drive root, even when it has no legacy owner marker. The private, owner-scoped pilot accepts this specific root only when unique, never if a foreign owner marker is present; it creates or changes no files. The encrypted grant now also authenticates the exact verified root ID; old v1 grants remain readable and cannot use an unpinned system-only root. Existing linked accounts or roots cannot be silently replaced, including in concurrent callbacks.
- Log fixed callback failure codes only and show a localized failure reason; do not expose any OAuth tokens, codes, account IDs or file identifiers. Actual limited scope and per-account identity checks remain mandatory. The formal gateway remains locked until real validation.

## 20261222-1353 — root alias and recoverable pending authorization
- Callback logs confirmed token exchange and Google identity passed but root metadata/listing failed. Use the documented `root` alias in a narrow `files.list` query rather than requiring access to root metadata; validate exact returned folder, sole parent, recognized role, verified owner and pinned root. No extra scope or file creation.
- Only after valid limited Google credentials and identity, an unsuccessful root lookup can store a 24-hour encrypted pending grant (v3 authenticated metadata). Active grants are never replaced by pending; no memory tool accepts pending. The owner-authenticated status route can retry using the stored refresh token and atomically activate only the exact pending grant once the unique folder is verified. No additional Google consent is required for transient root checks while the grant remains valid. Expired pending credentials are cleared on owner status check; no business data affected. Existing v1/v2 grants remain readable. Safe logs include only reason/status code.
