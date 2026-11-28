# HYBRIS

Private management panel for a Minecraft roleplay organisation. Backend + Paper plugin shipped here; Next.js frontend is the next module.

## Layout

```
hybris/
  backend/            Node + TS + Express + Prisma REST API
  minecraft-plugin/   Paper plugin (Java 21) linking accounts + presence
  docker-compose.yml  Postgres 17
  .env.example
```

## Requirements

- Node 20+ (tested on 26)
- Java 21+ for the plugin
- Docker (or a local Postgres 17)
- Paper 1.21+ server

## Install

```bash
cp .env.example .env
# fill SESSION_SECRET, PLUGIN_API_SECRET, BOOTSTRAP_ACCOUNTS
docker compose up -d postgres

cd backend
npm install
npx prisma migrate dev --name init
npm run bootstrap     # creates seeded roles + bootstrap accounts
npm run dev           # API on :4000
```

Plugin:

```bash
cd minecraft-plugin
mvn package
# target/hybris-plugin-*.jar -> server plugins/
# edit plugins/HybrisPlugin/config.yml with backend URL + key id + secret
```

## Auth

- Argon2id hashed passwords (nothing in plaintext, anywhere).
- Server-side sessions, cookie `hybris_sid`, HttpOnly + Secure in prod + SameSite=Lax.
- Session id rotated on login. Logout revokes server-side.
- CSRF double-submit token on state-changing endpoints.
- Rate limit on `/auth/login` + `/plugin/*`.
- Optional TOTP (RFC 6238, 30s step, 6 digits).
- First login forces password change (`must_change_password`).

## RBAC

Roles + permissions in DB. `roles` seeded on bootstrap with: Fondatore, Direzione, Amministratore, Responsabile, Membro. Permissions are strings (`members.read`, `members.update`, `role.assign`, `announcements.write`, `audit.read`, `admin.config`, `plugin.sync`). A user gets permissions via their roles (`user_roles`) or direct grants (`user_permissions`). Backend checks `requirePermission()` on every mutation — do not trust the frontend.

## Minecraft linking

1. User POSTs `/me/minecraft/link/start` with their nick. Backend resolves UUID via Mojang, generates a 6-char code, stores it with `expiresAt = now + 5m`.
2. In-game: `/hybris link <CODE>`. Plugin POSTs `/plugin/link/consume` signed with HMAC + timestamp + nonce.
3. Backend validates: code exists, not consumed, not expired, UUID matches. Associates UUID with user. One UUID → one user.

## Plugin auth

Every plugin request carries:

```
X-Hybris-Key: paper-main
X-Hybris-Timestamp: 1764300000
X-Hybris-Nonce: 7d2c...
X-Hybris-Sig: base64( HMAC-SHA256( secret, timestamp + "\n" + nonce + "\n" + method + "\n" + path + "\n" + sha256(body) ) )
```

Nonces cached for `2 * skew` seconds; replay rejected. Skew default 30s.

## What's not here yet

- Next.js frontend (login + dashboard + members + hierarchy + announcements). Next module.
- Automated test suite (planned under `backend/tests/`).
- Production Dockerfile for backend (dev runs via `tsx watch`).
"# HybrisTesting" 
