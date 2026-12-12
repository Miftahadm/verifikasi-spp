# CLAUDE.md — Project Guidelines for adm 2027 (ADM Hub Webify)

Follow all rules in `.cursorrules`.
- App Name: `adm 2027` (ADM Hub Webify)
- Roles:
  1. **Walsan (Read-Only)**: Google-style instant search by Nomor BSI (`0022...`) showing santri SPP status (emphasis on JAN–JUNI). Zero write access.
  2. **Admin (Protected)**: Server-verified passcode authentication, UI customization (logo, description, button layout), and Read-Write management of monthly SPP payments (JAN–JUNI).
- Verification command: `npm test && npm run lint && npm run build`.
