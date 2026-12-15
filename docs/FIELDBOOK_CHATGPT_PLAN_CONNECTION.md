# FieldBookSync: ChatGPT plan connection

Status: UI preview only. The disabled button is not an OAuth integration. Do not release it as a working sign-in or enable any cloud transport in this change.

## Existing privacy contract

The current app explicitly rejects OpenAI, Gemini and Anthropic cloud providers via surveysync/local_inference.py and FieldBookSync settings/analysis routes. Automatic and local fallback behavior must remain unchanged. Connecting an account must never imply approval to upload project data. No credentials or notes are transmitted by the preview.

## Official implementation path

- Verify the distribution is eligible for OpenAI's locally hosted/open-source plan-sharing flow; public repository visibility is not a license. For paid or remotely hosted distribution use OpenAI's interest form.
- Implement the documented dynamic registration with a stable installation identifier, system browser, ephemeral loopback listener, fresh state/nonce and PKCE S256. Exchange the code using the issued client ID; validate ID token signature against published JWKS, issuer, audience, expiry and nonce. Verify granted plan-use scope independently from identity.
- Use a maintained OAuth/JWT implementation, protected OS credential storage, refresh-token rotation, explicit disconnect and cancellation. Never expose credentials to JS, project files, logs or diagnostics. Pin dependencies and update installer/release locks.
- Add a dedicated backend provider and a separately approved, fail-closed cloud policy. Retain the existing cloud block until this has been implemented and reviewed. Require explicit approval of selected crops/pages and disclose provider, data handling and usage. Never silently switch providers or purchase credits.
- Discover available image-capable models; send selected evidence through the documented Responses API streaming flow with store=false and stream=true. Validate complete response and JSON against the existing evidence contract. Treat note contents as data, not instructions. Preserve exact OCR-verified PointID authority, source coordinates, uncertainties, deterministic calculations and human review.
- Respect limits; pause or offer local fallback. Cache only within the authorized local project context. Do not send identical evidence twice unless explicitly requested. Avoid logging credentials, prompts or images.
- Keep Gemini disabled: ordinary Google login does not establish Gemini consumer-subscription inference entitlement. A separately authorized Gemini API provider could be considered later; free-tier content handling is inappropriate for confidential field notes without approval.

## Acceptance before activation

1. Eligibility and licensing reviewed.
2. Auth tests: success, denied consent, invalid state/nonce/signature/audience, missing scope, expired and revoked credentials, cancel and callback timeout.
3. Verify no upload on sign-in, no cloud traffic by default, no proxy/redirect forwarding of sensitive requests, no silent paid fallback; verify logs and project exports contain no credentials.
4. On synthetic notes, test image recognition, JSON validation, incomplete streams, quota exhaustion, caching and exact PointID preservation.
5. Test desktop/browser UI and Windows packaging with a real eligible test account, then document rollout and operator consent.

References:
- https://developers.openai.com/siwc/token-sharing-open-source
- https://developers.openai.com/siwc/token-sharing-open-source/sign-in
- https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
- https://developers.openai.com/siwc/ui-ux-guidelines
- https://ai.google.dev/gemini-api/docs/pricing
