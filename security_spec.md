# Security Specification & Payload-First Verification (`firestore.rules`)

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unmapped Firestore path (`/{document=**}`) is explicitly denied for reads and writes.
2. **Admin-Only Writes**: All writes to `/settings/*`, `/studentOverrides/{bsi}`, `/syncMeta/{metaId}`, and `/admins/{adminUid}` require `request.auth != null`, `request.auth.token.email_verified == true`, and verified admin identity (`kaizura01@gmail.com` or an existing `/admins/{uid}` record).
3. **Zero-PII Public Reads**: No personally identifiable fields (`nama`, `wa`, `nis`, `nisn`) are stored in Firestore. `/settings/app_config`, `/settings/her_boarding_pass`, and `/syncMeta/latest` only allow targeted single-document `get`, never collection `list`.
4. **Targeted BSI Override Reads**: `/studentOverrides/{bsi}` allows public single-document `get` only with a valid alphanumeric BSI ID (`^[a-zA-Z0-9_-]{1,128}$`); collection `list` is strictly restricted to verified admins.
5. **Temporal & Identity Integrity**: Every write must provide `updatedBy == request.auth.uid` and `updatedAt == request.time` (server timestamp).

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated write to `/settings/app_config` (`request.auth == null`).
2. Signed-in non-admin user (`other@example.com`) writing to `/settings/app_config`.
3. Spoofed unverified admin email (`kaizura01@gmail.com` with `email_verified: false`) writing to `/settings/her_boarding_pass`.
4. Shadow/ghost field injection (`{ ..., isSuperUser: true }`) on `/settings/app_config`.
5. Oversized `appName` (> 60 chars) or oversized `notedText` (> 240 chars) on `/settings/*`.
6. Invalid `buttonLayout` enum (`"floating-ads"`) on `/settings/app_config`.
7. Oversized `quickActions` list (> 6 items) or invalid first item type on `/settings/app_config`.
8. Forged client timestamp (`updatedAt: "2026-01-01T00:00:00Z"` instead of `request.time`).
9. Identity spoofing (`updatedBy: "another-uid"` != `request.auth.uid`).
10. Unauthenticated or non-admin collection `list` scrape on `/studentOverrides` or `/admins`.
11. ID poisoning (`bsi` containing invalid characters or > 128 chars) on `/studentOverrides/{bsi}`.
12. Privilege escalation attempt by a regular user creating `/admins/{theirUid}`.
