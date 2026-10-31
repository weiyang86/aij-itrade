# Integration webhook contract

The generic inbound endpoint is owned by `IntegrationCenter` and uses the existing project connector installation and `SecretRef` owners. It does not call a third-party service and has no outbound URL configuration.

## Request

`POST /api/integrations/webhooks/{projectCode}/{connectorCode}` accepts `application/json` and requires these headers:

- `X-AIJ-Webhook-Timestamp`: Unix seconds, within five minutes of server time.
- `X-AIJ-Webhook-Idempotency-Key`: 8–128 characters from `A-Z`, `a-z`, `0-9`, `.`, `_`, `:`, and `-`.
- `X-AIJ-Webhook-Signature`: `v1=` followed by 64 lowercase hexadecimal characters.

The HMAC-SHA256 input is the UTF-8 bytes `v1\n{projectCode}\n{connectorCode}\n{timestamp}\n{idempotency-key}\n` followed by the exact raw HTTP body bytes. The server compares the digest in constant time, then parses a JSON object. The project and connector route identity are signed, so a request cannot be replayed at another project/connector path even if deployments accidentally configure the same key value. The raw body is limited to 65,536 bytes. The signature key is resolved from the configured `SecretRef` only on the server; neither the request log nor API response returns it.

The connector must be registered, belong to an active project in the current environment, have `webhook:receive`, and not be disabled or failed. The endpoint is public at the HTTP authentication layer; possession of the configured HMAC key is the request authenticator. Admin JWT/RBAC is not used as webhook authentication.

## Replay and persistence

An accepted event stores the project/connector identity, idempotency key, SHA-256 digest of the body, event timestamp, and connector configuration version. It never stores the raw body, signature, or signing key. The database unique key is `(project_id, connector_code, idempotency_key)`.

The same key and same body digest inside the time window returns `202` with `duplicate: true` and creates no additional row. Reusing a key with different content returns `409`. Invalid signatures or timestamps are rejected before inserting an event. This contract does not promise delivery/retry scheduling; that is a later card.
