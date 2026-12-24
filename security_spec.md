# Security Specification — AlbaStay Hotel Surveys

## 1. Data Invariants
1. **Survey Ownership & Integrity**: A survey in `/surveys/{surveyId}` can only be created, listed, updated, or deleted by its verified `ownerId == request.auth.uid`. `ownerId` and `createdAt` are immutable after creation.
2. **Public Guest Access Without Registration (Strict Scope)**: Unauthenticated guests may ONLY `get` a single survey by exact `surveyId` when `resource.data.status == 'active'`. Unauthenticated guests can NEVER `list` all surveys.
3. **Anonymous/Optional-Info Guest Submission**: Unauthenticated or authenticated guests may `create` a response in `/surveys/{surveyId}/responses/{responseId}` ONLY if the parent survey exists and has `status == 'active'`, AND `surveyOwnerId` strictly matches the parent survey's `ownerId`.
4. **PII Isolation on Responses**: Because responses may contain optional `guestEmail` and `guestName`, `get`, `list`, and `delete` on `/surveys/{surveyId}/responses/{responseId}` are strictly restricted to the survey owner (`resource.data.surveyOwnerId == request.auth.uid`). Responses are immutable (`update: false`).
5. **AI Analysis Ownership**: Automated opinion analyses in `/surveys/{surveyId}/analyses/{analysisId}` can only be created, read, listed, or deleted by the verified parent survey owner (`surveyOwnerId == request.auth.uid`).
6. **Guest Request Shared Queue & Tiered Ownership**: Operational guest requests in `/guestRequests/{requestId}` contain zero PII and can be read (`get`/`list`) by any verified panel user (`email_verified == true`, with `estado in ['pendiente', 'atendida']`), created with `ownerId == request.auth.uid`, and status-updated (`estado`, `updatedAt`) by any verified panel user. Full edits (`roomId`, `tipo`, `descripcion`, `estado`, `updatedAt`) and `delete` remain strictly restricted to the creator (`existing().ownerId == request.auth.uid`). `ownerId` and `createdAt` are always immutable, and `tipo` is strictly allowlisted to the 12 blueprint request types.
7. **Daily Call Item Ownership & Day-Scoped Validation**: Daily call items in `/dailyCallItems/{callId}` can only be read, listed, created, updated, or deleted by their verified `ownerId == request.auth.uid`. `ownerId` and `createdAt` are immutable after creation; `roomId`, `roomNumber`, `fecha` (`YYYY-MM-DD`), `estado` (`pendiente`/`respondio`/`no_respondio`/legacy `realizada`), and `nota` (≤ 300 chars) are strictly validated on create and update.
8. **Tutorial Procedure Shared Consultation & Creator Mutation**: Operational procedures in `/tutorialProcedures/{procedureId}` contain zero PII and can be read (`get`/`list`) by any verified panel user (`email_verified == true`, with `categoria` in the 8 allowed categories). Creation enforces `ownerId == request.auth.uid`, and `update`/`delete` are strictly restricted to the creator (`existing().ownerId == request.auth.uid`). `ownerId` and `createdAt` are immutable; `titulo`, `categoria`, `resumen`, `pasos` (1..30 non-empty strings ≤ 400 chars), and `notas` are strictly validated.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing (Survey Create)**: Authenticated user A tries to create a survey with `ownerId: "user-B"`. -> MUST FAIL.
2. **Shadow Ghost Field (Survey Create)**: User A creates a survey including an undeclared field `isAdmin: true`. -> MUST FAIL via `keys().hasOnly(...)`.
3. **Oversized ID Poisoning**: Attacker targets `/surveys/<150-char-invalid-id!@#>` -> MUST FAIL via `isValidId()`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create or update a survey. -> MUST FAIL.
5. **Immutable Owner Tampering (Survey Update)**: User A tries to change `ownerId` or `createdAt` on update. -> MUST FAIL.
6. **Client Timestamp Forgery**: Payload submits a forged past `createdAt` or `submittedAt` instead of `request.time`. -> MUST FAIL.
7. **Paused Survey Response Injection**: Guest tries to submit a response to a survey with `status: 'paused'`. -> MUST FAIL via parent `get()` check.
8. **Orphaned Response Creation**: Guest tries to submit a response under a non-existent `surveyId`. -> MUST FAIL via parent `exists()`/`get()` check.
9. **Response Owner Hijacking**: Guest submits a response with `surveyOwnerId: "attacker-uid"` different from parent survey's `ownerId`. -> MUST FAIL.
10. **PII Leak via Response Read**: Unauthenticated guest or User B attempts `get` or `list` on User A's `/surveys/{surveyId}/responses`. -> MUST FAIL.
11. **Oversized Denial-of-Wallet Payload**: Guest submits a 10,000-character `openComment` or 50-question array. -> MUST FAIL via `.size()` caps.
12. **Blanket Survey Enumeration**: Unauthenticated guest or User B attempts `list` on `/surveys` without matching `ownerId == request.auth.uid`. -> MUST FAIL.
13. **Guest Request Identity Spoofing / Unauthorized Delete or Unverified Access**: User A attempts to create a `guestRequests` doc with `ownerId: "user-B"`, an unverified/unauthenticated user attempts to read/list/write, or User B attempts to edit description/delete User A's request. -> MUST FAIL.
14. **Guest Request Invalid Enum / Shadow Field / Oversized Description**: Payload injects `tipo: "invalid"`, `extraField: true`, or `descripcion` > 1000 chars. -> MUST FAIL.
15. **Daily Call Identity Spoofing / Cross-User Access**: User A attempts to create a `dailyCallItems` doc with `ownerId: "user-B"`, or read/update/delete User B's daily call list. -> MUST FAIL.
16. **Daily Call Invalid Status / Date / Shadow Field / Oversized Note**: Payload attempts invalid `estado`, malformed `fecha`, shadow field, or `nota` > 300 chars, or alters `ownerId`/`createdAt`. -> MUST FAIL.
17. **Tutorial Procedure Identity Spoofing / Invalid Array / Unauthorized Mutation**: Unverified user attempts to read/list, User B attempts to edit/delete User A's procedure, or payload sends empty `pasos`, >30 `pasos`, non-string step, invalid `categoria`, or shadow field. -> MUST FAIL.
