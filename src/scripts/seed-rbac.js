import dotenv from "dotenv";
import { pool } from "../config/database.js";

dotenv.config();

const seedRBAC = async () => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    console.log("Starting RBAC seeding...");

    // 1. Insert roles
    await client.query(`
      INSERT INTO roles (name, description, is_system)
      VALUES
        ('admin', 'Manages users, roles and payroll runs', TRUE),
        ('employee', 'Own profile and own salary credits only', TRUE)
      ON CONFLICT (name) DO NOTHING
    `);

    console.log("Roles inserted.");

    // 2. Insert permissions
    await client.query(`
      INSERT INTO permissions (code, resource, action, description)
      VALUES
        ('employee:create', 'employee', 'create', 'Enrol a new employee'),
        ('employee:read:any', 'employee', 'read', 'Read any employee record'),
        ('employee:update:any', 'employee', 'update', 'Edit any employee record'),
        ('employee:read:self', 'employee', 'read', 'Read own record'),
        ('employee:update:self', 'employee', 'update', 'Edit own contact details'),
        ('invite:resend', 'invite', 'resend', 'Re-issue a registration invite'),
        ('payroll:run', 'payroll', 'run', 'Trigger the salary credit run'),
        ('payroll:read', 'payroll', 'read', 'Read runs and totals'),
        ('credit:read:self', 'credit', 'read', 'Read own salary credits'),
        ('role:read', 'role', 'read', 'Read roles and permissions'),
        ('role:assign', 'role', 'assign', 'Assign a role to a user'),
        ('audit:read', 'audit', 'read', 'Read the audit log')
      ON CONFLICT (code) DO NOTHING
    `);

    console.log("Permissions inserted.");

    // 3. Assign permissions to admin
    await client.query(`
      INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM roles r
      CROSS JOIN permissions p
      WHERE r.name = 'admin'
        AND p.code IN (
          'employee:create',
          'employee:read:any',
          'employee:update:any',
          'invite:resend',
          'payroll:run',
          'payroll:read',
          'role:read',
          'role:assign',
          'audit:read'
        )
      ON CONFLICT (role_id, permission_id) DO NOTHING
    `);

    console.log("Admin permissions assigned.");

    // 4. Assign permissions to employee
    await client.query(`
      INSERT INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM roles r
      CROSS JOIN permissions p
      WHERE r.name = 'employee'
        AND p.code IN (
          'employee:read:self',
          'employee:update:self',
          'credit:read:self'
        )
      ON CONFLICT (role_id, permission_id) DO NOTHING
    `);

    console.log("Employee permissions assigned.");

    await client.query("COMMIT");

    console.log("RBAC seeding completed successfully.");
  } catch (error) {
    await client.query("ROLLBACK");

    console.error("RBAC seeding failed:", error);

    throw error;
  } finally {
    client.release();
  }
};

seedRBAC()
  .catch(() => {
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
