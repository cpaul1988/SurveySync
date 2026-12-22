# FieldBookSync: optional ChatGPT page review

Draft implementation on PR #29. Local Automatic/Hybrid/OCR behavior and legacy cloud-provider blocks remain intact. This is a separate, explicit second-opinion workflow in Analysis Engine settings; it never writes AI suggestions to canonical survey records.

## Operator workflow

1. Open a project and Analysis Engine settings. Choose Check connection, then Continue with ChatGPT. An unlocked native OS vault is required; plaintext credential backends are rejected.
2. The system browser runs the official OpenAI public-client registration/sign-in flow. Sign-in sends no field-book pages. Choose a saved registration or add an account. Identity and ChatGPT plan permission are checked separately.
3. Load account models and local pages. Choose a model that accepts images and the exact page to review. Unsupported model requests fall back locally rather than changing model/provider.
4. Prepare the preview: the installed PaddleOCR worker runs first. The preview displays the exact PNG after removing embedded metadata. It identifies the page, provider, model, encoded image size, cache state and whether local OCR is available. The cloud receives only the selected re-encoded image and a fixed transcription instruction, not the project, OCR transcript or original filename.
5. Review ChatGPT app usage/credit limits. Check the explicit upload-and-usage approval box and submit. Approval is single-use, lasts five minutes, and binds project root, page ID/content, account and model. Page/account/model changes require a new preview.
6. Inspect the JSON second opinion and exact-token OCR comparison. Every entry requires human review, including apparent agreement. Agreement only indicates matching tokens on the page. Check ownership, units and relationships against the original. Uncertain or empty measurement lists do not qualify as agreement. Missing OCR is explicitly flagged. No coordinate, PointID, rod correction or computed value is applied automatically.

## Cost and privacy boundaries

No inference happens by default, at sign-in, on status checks, or on preview. There is no OpenAI API-key fallback, credit purchase, automatic retry, provider switching or Gemini request. An approved request can consume ChatGPT allowance **or existing credits** under the user's ChatGPT settings. The public request contract does not supply an independently verified “included allowance only” guarantee. SurveySync therefore does not claim cloud processing is always free: defaults remain local, and each upload explicitly approves usage. For a strict zero-credit-spend policy, keep cloud review off or set the account's app credit limit to zero before approving.

Results are cached only in process memory (32 entries), keyed by project/page, image digest, account, model, OCR text and schema version. No cloud disk cache or extra prompt retention is enabled. Disconnect clears the process cache. Closing SurveySync loses this cache and a future upload needs new approval. Responses must reach `response.completed` and parse against the strict JSON shape; incomplete/invalid/error responses retain local OCR with no retry. Account-expiry errors request reauthentication while the normal local workflow remains available.

## Authentication and credential handling

Uses documented `dynamic_agent_client` registration, stable per-installation host UUID, issued per-registration client IDs, a 127.0.0.1 ephemeral callback listener at `/auth/callback`, PKCE S256, one-time random state and nonce, ten-minute callback expiry/cancellation, and PyJWT RS256 verification of issuer/audience/expiry/subject/nonce against OpenAI JWKS. Returning identity must match the registration. Refresh-token rotation is saved atomically; an interprocess file lock serializes auth/vault changes. Account details returned to the UI never contain tokens.

Native keyring backend allowlist: Windows Credential Manager, macOS Keychain, Linux Secret Service. Windows vault blob size is avoided by storing only a Fernet key in the native vault; authenticated-encrypted account records are atomically saved in the user's SurveySync/auth directory outside project bundles. Missing/locked vaults and corrupt ciphertext fail closed. No plaintext persistence. Callback logging is disabled and provider exceptions are mapped to safe messages. Requests use fixed official endpoints, disabled environment proxy/netrc handling, no redirects, bounded timeouts and no automatic retries. Remote revocation uses the discovered OpenAI endpoint, constrained to HTTPS auth.openai.com; local token deletion happens even if revocation fails, with a clear instruction to revoke in ChatGPT Settings.

The new API checks loopback Host, same-origin Origin, and a backend-generated CSRF value for every mutation; existing project context middleware still applies. Local machine administrators/processes able to read the user's vault are outside this boundary. Use one active SurveySync installation per profile storage root.

## Gemini investigation

Google AI Studio API keys identify a Google Cloud project, which determines free/paid tier and quotas. Google identity sign-in alone is not proof of a Gemini free-tier or consumer-subscription inference entitlement. The reviewed API contract does not offer a verified no-charge guarantee from a supplied key alone. Free-tier data handling can include product improvement. Gemini remains disabled rather than treating a checkbox or guessed model price as proof of free processing. No key collection, Google login automation, paid billing activation or inference was performed.

## Acceptance and distribution

Run `python scripts/release_gate.py` after installing the hashed development lock. Tests use synthetic data and mocked provider transport, including real RSA token verification, invalid callback/state/nonce/audience/signature, consent replay/context changes, secure-vault enforcement, encrypted storage, refresh/scope loss, revocation, redaction, incomplete streams, strict JSON, caching, fallback and UI API request validation. A Windows-only synthetic Credential Manager round trip runs in Windows CI. These tests do not establish handwritten recognition accuracy or live account eligibility.

Before release: test interactive browser sign-in/deny/cancel, native installed Windows credential persistence and reboot, a user-approved synthetic handwritten image with a real eligible account, account switching, quota/credit settings and manual OCR review. Test image-model capability with the live catalog. Keep the PR draft until this acceptance is complete. No real survey notes were uploaded during development, and no account credentials were requested.

Official OpenAI documentation permits this flow for locally run personal projects and open-source clients. Public repository visibility alone is not an open-source license. This work adds no license and makes no commercial-distribution eligibility claim; paid/hosted distribution needs separate OpenAI approval.

Sources reviewed December 15, 2026:
- https://developers.openai.com/siwc/quickstart
- https://developers.openai.com/siwc/token-sharing-open-source/sign-in
- https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions
- https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
- https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
- https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt
- https://aistudio.google.com/docs/billing

## Grid azimuths

Load the source and destination through FieldBookSync survey import using eastings and northings in the same planar grid. Explicit references such as AZ=to 456 generate a separate calculated direction clockwise from positive northing. The result is in decimal degrees from 0 up to 360 exclusive. The number in AZ=to 456 is a PointID. A written angle such as AZ=130° stays a separate observation. A reverse reference is a topology check only.

When no CRS is assigned, the calculator assumes local planar coordinates. Do not use latitude and longitude. A known geographic CRS, missing point, conflicting import, self-reference or zero length leaves the calculation blank. The automatic preview appears on fresh and cached page reviews. Local recalculation uses the current survey and never writes the approved records. To reuse a prior response, confirm the active project, expand **Recalculate a saved review locally**, paste the full JSON and click **Calculate locally**.

For an edited pipe enter the target in **Written destination PointID**. The read-only calculated value updates independently of the written angle. The project ZIP includes both values in pipes.csv for recorded pipes.
