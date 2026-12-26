# Auth Login Flow & Refresh Token Cookie Guide

This document explains the end-to-end login flow, file connectivity, database queries, and how the `refresh_token` `HttpOnly` cookie works with the frontend.

---

## 1. File Connectivity (Who Calls What)

```text
POST /api/v1/auth/login
  │
  ▼
src/modules/auth/auth.routes.js
  ├─► loginLimiter (express-rate-limit: 10 requests / 15 min)
  ├─► validate(loginSchema)  ──► src/middlewares/validate.middleware.js
  │                                └─► src/modules/auth/auth.validation.js (Zod)
  └─► login(req, res, next)  ──► src/modules/auth/auth.controller.js
        │
        ├─► loginUser(...)   ──► src/modules/auth/auth.service.js
        │     ├─► findUserByEmail(email)       ──► src/repositories/user.repository.js
        │     ├─► argon2.verify(hash, password)
        │     ├─► generateAccessToken(...)     ──► src/utils/token.js
        │     ├─► generateRefreshToken()       ──► src/utils/token.js
        │     ├─► hashToken(refreshToken)      ──► src/utils/token.js
        │     ├─► generateTokenFamilyId()      ──► src/utils/token.js
        │     └─► createRefreshSession(...)    ──► src/repositories/user.repository.js
        │
        ├─► res.cookie("refresh_token", ...)   (sets HttpOnly cookie on response)
        └─► sendSuccess(res, { accessToken, user }) ──► src/utils/apiResponse.js
```

---

## 2. Step-by-Step Login Flow

1. **Route & Rate Limiting (`src/modules/auth/auth.routes.js`)**
   - `POST /login` runs `loginLimiter` (max 10 requests per 15-minute window).
2. **Request Validation (`src/middlewares/validate.middleware.js` + `src/modules/auth/auth.validation.js`)**
   - `validate(loginSchema)` parses `req.body` with Zod:
     - `email`: trimmed string, valid email format.
     - `password`: non-empty string (`min(1)`).
   - On failure, returns `400` with field-level errors. On success, replaces `req.body` with parsed `result.data`.
3. **Controller (`src/modules/auth/auth.controller.js`)**
   - Extracts `email` and `password` from `req.body`.
   - Calls `loginUser({ email, password, userAgent: req.get("user-agent"), ip: req.ip })`.
4. **Service (`src/modules/auth/auth.service.js`)**
   - **Find user**: Calls `findUserByEmail(email)`. If not found, throws `401` (`"Invalid email or password"`).
   - **Check status**: If `user.status !== "active"`, throws `403` (`"Your account is not active"`).
   - **Verify password**: Calls `argon2.verify(user.password_hash, password)`. If invalid, throws `401` (`"Invalid email or password"`).
   - **Generate tokens**:
     - `accessToken`: Short-lived JWT (`JWT_ACCESS_EXPIRES_IN` or `"15m"`) signed with `JWT_ACCESS_SECRET`, containing `{ role: user.role }` and `subject: user.id`.
     - `refreshToken`: 32 random bytes encoded as `base64url`.
     - `tokenHash`: SHA-256 hex digest of `refreshToken` (stored in DB, never the raw token).
     - `familyId`: `randomUUID()` for refresh token rotation/family tracking.
     - `expiresAt`: Current time + `REFRESH_TOKEN_EXPIRES_IN_DAYS` (default `30` days).
   - **Persist session**: Calls `createRefreshSession(...)` to store the hashed refresh token and update `last_login_at`.
   - Returns `{ accessToken, refreshToken, user: { id, email, role } }`.
5. **Cookie & Response (`src/modules/auth/auth.controller.js`)**
   - Sets `refresh_token` as an `HttpOnly` cookie.
   - Returns `200` JSON with `{ accessToken, user }` via `sendSuccess`.

---

## 3. Database Queries (`src/repositories/user.repository.js`)

### Query 1: `findUserByEmail(email)`
Fetches the user and their role name in a case-insensitive lookup:

```sql
SELECT
  u.id,
  u.email,
  u.password_hash,
  u.status,
  u.role_id,
  r.name AS role
FROM users u
INNER JOIN roles r
  ON r.id = u.role_id
WHERE LOWER(u.email) = LOWER($1)
LIMIT 1
```

### Query 2: `createRefreshSession(...)`
Runs inside a PostgreSQL transaction (`BEGIN` ... `COMMIT`, with `ROLLBACK` on error):

1. Inserts the hashed refresh token session:
```sql
INSERT INTO refresh_tokens (
  id,
  user_id,
  token_hash,
  family_id,
  expires_at,
  user_agent,
  ip
)
VALUES ($1, $2, $3, $4, $5, $6, $7)
```

2. Updates the user's last login timestamp:
```sql
UPDATE users
SET
  last_login_at = NOW(),
  updated_at = NOW()
WHERE id = $1
```

---

## 4. Why `refresh_token` is Stored in a Cookie (Frontend Perspective)

In `src/modules/auth/auth.controller.js`, the cookie is set with:

```js
res.cookie("refresh_token", result.refreshToken, {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api/v1/auth",
  maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
});
```

### Why this is done
- **XSS Protection (`httpOnly: true`)**: JavaScript running in the browser (`document.cookie`) **cannot** read or steal the `refresh_token`. Even if an XSS vulnerability exists on the page, attackers cannot exfiltrate the long-lived refresh token.
- **Scoped Exposure (`path: "/api/v1/auth"`)**: The browser only attaches this cookie to requests targeting `/api/v1/auth/*` (such as a future `/refresh` or `/logout` endpoint), not to every API request.
- **CSRF Mitigation (`sameSite: "lax"`)**: Helps prevent cross-site request forgery on cross-origin POST requests.
- **HTTPS in Production (`secure: process.env.NODE_ENV === "production"`)**: Ensures the cookie is only transmitted over encrypted HTTPS connections in production, while still working on `http://localhost` during local development.
- **Short-lived Access Token in Memory**: `accessToken` is returned in the JSON body so the frontend can keep it in memory (e.g., state/store) and send it in `Authorization: Bearer <accessToken>` headers.

### Where is it visible?
- **Not visible in `document.cookie` or `localStorage`**: Because `httpOnly: true` is set, frontend JS cannot see it.
- **Visible in Browser DevTools**:
  1. **Network tab**: Look at the `POST /api/v1/auth/login` response headers for `Set-Cookie: refresh_token=...; Path=/api/v1/auth; HttpOnly; SameSite=Lax`.
  2. **Application tab (Chrome/Edge) / Storage tab (Firefox)**: Under **Cookies** → your API/site origin, you will see `refresh_token` listed with `HttpOnly` checked and `Path` set to `/api/v1/auth`.

### Important Frontend Requirement
For the browser to **save** the `Set-Cookie` header from cross-origin/API requests and **send** it back on future `/api/v1/auth/*` calls:
- `fetch`: must include `credentials: "include"`
- `axios`: must include `withCredentials: true`
- Backend CORS (if frontend is on a different origin/port) must allow `credentials: true` and specify the exact frontend origin (not `*`).
