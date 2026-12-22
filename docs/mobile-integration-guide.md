# Mobile integration guide

This guide walks through integrating a mobile app with Feedback Hub's `/api/v1` API. For full request/response schemas, see [openapi.yaml](openapi.yaml).

## Overview

```
┌─────────────┐     register (client key)      ┌──────────────┐
│  Mobile app │ ──────────────────────────────►│ Feedback Hub │
│             │     Bearer token (stored)      │              │
│             │ ◄──────────────────────────────│              │
│             │     sync / answer / feedback   │              │
└─────────────┘ ──────────────────────────────►└──────────────┘
```

Mobile clients never use admin session cookies. Each app has an `appId` and `clientKey` (embedded in the app binary). Each installation has a stable `userGuid` generated locally. Registration exchanges these for a long-lived **installation token**.

## 1. Register installation

Call once on first launch and again when the token is invalid.

**Endpoint:** `POST /api/v1/installations/register`

**Request:**

```json
{
  "appId": "550e8400-e29b-41d4-a716-446655440000",
  "clientKey": "fh_xxxxxxxxxxxxxxxx",
  "userGuid": "local-stable-guid-per-install",
  "platform": "ios",
  "appVersion": "1.2.0",
  "locale": "en-US",
  "timezone": "Asia/Bangkok"
}
```

`platform` is optional: `ios`, `android`, or `other`.

**Response:**

```json
{
  "installationId": "660e8400-e29b-41d4-a716-446655440001",
  "token": "base64url-installation-token"
}
```

The raw `token` is returned **only in this response**. Store it immediately.

### Re-registration

Calling register with the same `appId` + `userGuid` updates metadata and **rotates the token**. The previous token stops working. Use this for token recovery when the client key is still valid.

## 2. Store the token securely

| Platform | Recommended storage |
|----------|---------------------|
| iOS | Keychain |
| Android | EncryptedSharedPreferences or Keystore-backed storage |

**Do not:**

- Log the token or client key
- Store in plain UserDefaults / SharedPreferences
- Send the token to third-party analytics

Include the token on all authenticated requests:

```http
Authorization: Bearer <installation-token>
```

## 3. Sync

Poll sync periodically (e.g. on app foreground, after network reconnect, or on a timer).

**Endpoint:** `GET /api/v1/sync?after={cursor}`

- `after` — last `nextCursor` from a previous sync (integer message sequence; use `0` for first sync)
- Authentication: Bearer token

**Response:**

```json
{
  "questions": [
    {
      "id": "uuid",
      "title": "How satisfied are you?",
      "description": null,
      "answerType": "rating",
      "options": null,
      "required": false
    }
  ],
  "replies": [
    {
      "id": "uuid",
      "sequence": 12346,
      "conversationId": "uuid",
      "senderType": "admin",
      "body": "Thanks for your feedback!",
      "createdAt": "2026-08-07T12:00:00Z"
    }
  ],
  "nextCursor": "12346",
  "serverTime": "2026-08-07T12:05:00Z",
  "hasMore": false
}
```

### Sync rules

- **Questions** — active, in schedule window, not answered (unless `allowMultipleAnswers`)
- **Replies** — up to 100 admin messages with `sequence > after` from general feedback conversations. Each reply keeps its original `conversationId`.
- When `hasMore` is `true`, call sync again with `after=nextCursor` until all replies are fetched
- Persist `nextCursor` locally; on next sync, start from the saved cursor
- Sync updates `lastSeenAt` on the server (failures in metadata update do not fail sync)

### Offline periods

After extended offline time, sync with the saved cursor. The server returns all pending replies in batches of 100. Loop until `hasMore` is absent or `false`.

### Load promotions

When a user opens **More Apps & Games** or an equivalent website screen, use the existing installation token:

```http
GET /api/v1/promotions
Authorization: Bearer <installation-token>
```

Register website installations with `platform: "web"`. Android and iOS installations use `"android"` and `"ios"`. The server determines the app, organization, and platform from stored records. No query parameters are needed. If an existing installation lacks a supported platform, re-register it with the correct platform and securely replace the token with the one returned by registration.

```json
{
  "items": [
    {
      "appId": "00000000-0000-4000-8000-000000000002",
      "name": "Puzzle",
      "storeUrl": "https://publisher.example.com/puzzle",
      "iconUrl": null,
      "imageUrl": null,
      "text": "Play a new puzzle every day."
    }
  ]
}
```

Render the name, optional text and artwork, and open `storeUrl` when the user selects the card. An empty `items` array means the installation has no eligible cards. On a network or server error, offer a retry. Fetch again on each screen open so changes to publication or app membership are reflected.

## 4. Submit an answer

**Endpoint:** `POST /api/v1/answers`

Answer submissions, conversation creation, and user messages require a UUID `clientRequestId` for idempotent retries. Registration and acknowledgments do not.

### Remote question (server-managed)

```json
{
  "questionId": "550e8400-e29b-41d4-a716-446655440002",
  "answer": 4,
  "clientRequestId": "770e8400-e29b-41d4-a716-446655440003"
}
```

`answer` shape depends on `answerType`:

| Type | Answer shape |
|------|--------------|
| `short_text` | string (max 500 chars) |
| `long_text` | string (max 10,000 chars) |
| `single_choice` | string matching an option |
| `multiple_choice` | array of strings matching options |
| `rating` | integer 1–5 |
| `yes_no` | boolean |

### Hardcoded question (app-defined)

When the question is defined in the app, not on the server:

```json
{
  "externalQuestionKey": "settings-nps",
  "questionText": "How likely are you to recommend us?",
  "answerType": "rating",
  "answer": 5,
  "clientRequestId": "770e8400-e29b-41d4-a716-446655440004"
}
```

**Response:**

```json
{
  "answerId": "uuid",
  "conversationId": "uuid"
}
```

An answer creates a linked internal conversation and a system receipt. The answer response still includes the linked `conversationId`. Questionnaire conversations are excluded from the chat list and sync replies.

## 5. Submit general feedback

**Endpoint:** `POST /api/v1/conversations`

```json
{
  "subject": "Bug report",
  "message": "The checkout button does not respond on iOS 18.",
  "appVersion": "1.2.0",
  "clientRequestId": "770e8400-e29b-41d4-a716-446655440006"
}
```

**Response:**

```json
{
  "conversationId": "uuid",
  "messageId": "uuid"
}
```

## 6. Continue a conversation

**List conversations:** `GET /api/v1/conversations?cursor=&limit=20`

The list contains general feedback conversations, including those started by support. A support conversation may be empty until the admin sends the first message, which arrives through sync like any other admin reply.

**List messages:** `GET /api/v1/conversations/{conversationId}/messages?before=&limit=50`

**Post message:** `POST /api/v1/conversations/{conversationId}/messages`

```json
{
  "body": "Here are more details about the issue.",
  "appVersion": "1.2.0",
  "clientRequestId": "770e8400-e29b-41d4-a716-446655440007"
}
```

Send the current `appVersion` on conversation creation and on each reply to record it with that message in the admin inbox. The field is optional and accepts 1–40 characters after trimming. The installation keeps the version supplied during registration.

Message lists and sync replies return `createdAt` as an ISO 8601 UTC timestamp. Format it in the viewer’s device time zone when displaying it. The admin inbox uses the browser’s time zone and shows it beside the time.

Closed conversations can be reopened by posting a new mobile message.

## 7. Acknowledge replies

After displaying admin replies to the user, report delivery and read state:

**Endpoint:** `POST /api/v1/messages/acknowledge`

```json
{
  "delivered": ["message-uuid-1", "message-uuid-2"],
  "read": ["message-uuid-1"]
}
```

Both arrays are optional (default empty). Only message IDs belonging to the authenticated installation's conversations are accepted.

## 8. Retry and idempotency

Answer submissions, conversation creation, and user messages include `clientRequestId` (UUID). The server enforces unique constraints:

| Endpoint | Duplicate behavior |
|----------|-------------------|
| `POST /api/v1/answers` | Returns existing `answerId` and `conversationId` |
| `POST /api/v1/conversations` | Returns existing `conversationId` and `messageId` |
| `POST /api/v1/conversations/.../messages` | Returns existing `messageId` |

**Retry strategy:**

1. Generate `clientRequestId` before the first attempt; reuse the same ID on retries
2. On network failure or `5xx`, retry with exponential backoff
3. On `429 RATE_LIMITED`, wait until the rate limit window resets (see error response)
4. On `401 UNAUTHORIZED`, re-register (see token expiration below)
5. On `4xx` validation errors, fix the request; do not retry blindly

Safe to retry: same `clientRequestId` prevents duplicate records.

## 9. Token expiration and invalidation

Installation tokens **do not expire by time**. They become invalid when:

| Event | Client action |
|-------|---------------|
| Admin revokes installation | Re-register with a valid `clientKey`; re-registration clears revocation and rotates the token |
| Re-registration (same `userGuid`) | Store new token from response |
| App client key rotated | Existing tokens remain valid; future registration requires the new `clientKey` |
| App deactivated (`inactive`) | `403 FORBIDDEN` — no client recovery |

### Handling `401 UNAUTHORIZED`

```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid or revoked installation token",
    "requestId": "uuid"
  }
}
```

1. Call `POST /api/v1/installations/register` with the same `appId`, `clientKey`, and `userGuid`
2. Store the new token
3. Retry the failed request with the new Bearer token
4. Use a **new** `clientRequestId` only if the original mutation never reached the server; otherwise reuse the same ID

### Handling `403 FORBIDDEN` on register

- `App is not active` — app disabled by admin; surface a message to the user
- `Question is not currently available` — question outside schedule or not active

## Rate limits

| Scope | Limit |
|-------|-------|
| Per IP | 120 requests / minute per endpoint |
| Per installation | 60 requests / minute per endpoint |

Exceeded limits return `429 RATE_LIMITED`. Back off and retry.

## Error format

All errors follow this structure:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description",
    "requestId": "correlation-id",
    "details": {}
  }
}
```

| Code | HTTP | Meaning |
|------|------|---------|
| `VALIDATION_ERROR` | 400 | Invalid request body or parameters |
| `UNAUTHORIZED` | 401 | Missing or invalid Bearer token / client key |
| `FORBIDDEN` | 403 | Action not allowed (inactive app, unavailable question) |
| `NOT_FOUND` | 404 | Resource not found or not owned by installation |
| `CONFLICT` | 409 | State conflict (e.g. closed conversation) |
| `RATE_LIMITED` | 429 | Too many requests |
| `PAYLOAD_TOO_LARGE` | 413 | Body exceeds size limits |
| `INTERNAL_ERROR` | 500 | Server error — retry with backoff |

Include `x-request-id` from response headers when contacting support.

## Recommended client flow

```
App launch
  ├─ No token? → Register → Store token
  ├─ Sync (after=stored cursor)
  │    ├─ Show new questions
  │    ├─ Show admin replies
  │    └─ Acknowledge delivered/read
  └─ User action
       ├─ Answer question → POST /answers
       ├─ Send feedback → POST /conversations
       └─ Reply in thread → POST /conversations/.../messages

Background / foreground
  └─ Sync again

401 on any request
  └─ Register → Store new token → Retry
```

## Security notes

- Treat `clientKey` as an abuse deterrent, not a secret — mobile binaries can be inspected
- Never log tokens, client keys, or full Authorization headers
- Use TLS for all API traffic
- Do not collect PII beyond what the user voluntarily submits in feedback text
