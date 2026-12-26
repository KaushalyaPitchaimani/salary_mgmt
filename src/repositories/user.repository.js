
import { pool } from "../config/database.js";

export const findUserByEmail = async (email) => {
  const result = await pool.query(
    `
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
    `,
    [email]
  );

  return result.rows[0] || null;
};

export const createRefreshSession = async ({
  id,
  userId,
  tokenHash,
  familyId,
  expiresAt,
  userAgent,
  ip,
}) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `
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
      `,
      [
        id,
        userId,
        tokenHash,
        familyId,
        expiresAt,
        userAgent,
        ip,
      ]
    );

    await client.query(
      `
        UPDATE users
        SET
          last_login_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
      `,
      [userId]
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};
