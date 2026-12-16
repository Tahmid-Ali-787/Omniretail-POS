"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TenantService = void 0;
const pool_1 = require("../infrastructure/db/pool");
const PasswordService_1 = require("../infrastructure/security/PasswordService");
const permissions_1 = require("../config/permissions");
const AuditService_1 = require("./AuditService");
const SHOP_ROLE_VALUES = ['TENANT_OWNER', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_CLERK'];
class TenantService {
    static async profile(tenantId) {
        const [tenant, settings, subscription, counts] = await Promise.all([
            (0, pool_1.platformQuery)('SELECT id, name, vertical, tier, status, slug, shop_code, owner_name, owner_email, phone, created_at FROM tenants WHERE id=$1', [tenantId]),
            (0, pool_1.platformQuery)('SELECT * FROM tenant_settings WHERE tenant_id=$1', [tenantId]),
            (0, pool_1.platformQuery)('SELECT * FROM subscriptions WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1', [tenantId]),
            (0, pool_1.platformQuery)(`SELECT
           (SELECT COUNT(*)::int FROM products WHERE tenant_id=$1 AND is_active=TRUE) AS products,
           (SELECT COUNT(*)::int FROM branches WHERE tenant_id=$1 AND is_active=TRUE) AS branches,
           (SELECT COUNT(*)::int FROM tenant_memberships WHERE tenant_id=$1 AND status='ACTIVE') AS employees,
           (SELECT COUNT(*)::int FROM customers WHERE tenant_id=$1 AND is_active=TRUE) AS customers`, [tenantId]),
        ]);
        if (!tenant.rows[0])
            throw new pool_1.HttpError(404, 'Shop not found.');
        return {
            tenant: tenant.rows[0],
            settings: settings.rows[0] || null,
            subscription: subscription.rows[0] || null,
            counts: counts.rows[0],
        };
    }
    static async listBranches(tenantId, includeInactive = false) {
        const r = await (0, pool_1.platformQuery)(`SELECT b.id, b.name, b.address, b.is_active, b.created_at,
              (SELECT COUNT(*)::int FROM orders o WHERE o.branch_id=b.id AND o.tenant_id=b.tenant_id) AS orders,
              (SELECT COUNT(*)::int FROM inventory_levels il WHERE il.branch_id=b.id AND il.tenant_id=b.tenant_id) AS inventory_lines,
              (SELECT COUNT(*)::int FROM users u WHERE u.branch_id=b.id AND u.tenant_id=b.tenant_id) AS staff
       FROM branches b WHERE b.tenant_id=$1 ${includeInactive ? '' : 'AND b.is_active=TRUE'}
       ORDER BY b.name`, [tenantId]);
        return r.rows;
    }
    static async createBranch(tenantId, userId, input) {
        const name = String(input.name || '').trim();
        if (name.length < 2 || name.length > 120)
            throw new pool_1.HttpError(400, 'Branch name must be 2–120 characters.');
        const r = await (0, pool_1.platformQuery)(`INSERT INTO branches (tenant_id, name, address) VALUES ($1,$2,$3)
       RETURNING id, name, address, is_active, created_at`, [tenantId, name, input.address ? String(input.address).slice(0, 300) : null]);
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'BRANCH_CREATED', entityId: r.rows[0].id,
            payload: { name }, context: 'TENANT',
        });
        return r.rows[0];
    }
    static async updateBranch(tenantId, userId, branchId, input) {
        if (!(0, pool_1.isUuid)(branchId))
            throw new pool_1.HttpError(400, 'Invalid branch id.');
        const fields = [];
        const params = [];
        let i = 1;
        if (input.name !== undefined) {
            fields.push(`name=$${i++}`);
            params.push(String(input.name).trim().slice(0, 120));
        }
        if (input.address !== undefined) {
            fields.push(`address=$${i++}`);
            params.push(String(input.address).slice(0, 300));
        }
        if (input.isActive !== undefined) {
            fields.push(`is_active=$${i++}`);
            params.push(!!input.isActive);
        }
        if (!fields.length)
            throw new pool_1.HttpError(400, 'No changes supplied.');
        fields.push('updated_at=NOW()');
        params.push(branchId, tenantId);
        const r = await (0, pool_1.platformQuery)(`UPDATE branches SET ${fields.join(', ')} WHERE id=$${i++} AND tenant_id=$${i}
       RETURNING id, name, address, is_active`, params);
        if (!r.rows[0])
            throw new pool_1.HttpError(404, 'Branch not found.');
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'BRANCH_UPDATED', entityId: branchId, payload: input, context: 'TENANT',
        });
        return r.rows[0];
    }
    static async listEmployees(tenantId) {
        const r = await (0, pool_1.platformQuery)(`SELECT u.id AS user_id, u.email, u.full_name, u.status AS user_status, u.last_login_at,
              u.manager_pin_hash IS NOT NULL AS has_manager_pin,
              m.id AS membership_id, m.role, m.branch_id, m.status AS membership_status,
              m.permissions, m.created_at, m.updated_at,
              b.name AS branch_name
       FROM tenant_memberships m
       JOIN users u ON u.id=m.user_id
       LEFT JOIN branches b ON b.id=m.branch_id AND b.tenant_id=m.tenant_id
       WHERE m.tenant_id=$1
       ORDER BY CASE m.role WHEN 'TENANT_OWNER' THEN 0 ELSE 1 END, u.full_name`, [tenantId]);
        return r.rows;
    }
    static async createEmployee(tenantId, actor, input) {
        const email = String(input.email || '').trim().toLowerCase();
        const fullName = String(input.fullName || '').trim();
        const role = String(input.role || 'CASHIER').toUpperCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            throw new pool_1.HttpError(400, 'A valid email is required.');
        if (fullName.length < 2 || fullName.length > 120)
            throw new pool_1.HttpError(400, 'Full name must be 2–120 characters.');
        if (!SHOP_ROLE_VALUES.includes(role))
            throw new pool_1.HttpError(400, 'Invalid shop role.');
        if (role === 'TENANT_OWNER' && actor.role !== 'TENANT_OWNER') {
            throw new pool_1.HttpError(403, 'Only the tenant owner can assign the owner role.');
        }
        const passwordError = PasswordService_1.PasswordService.validate(input.password || '');
        if (passwordError)
            throw new pool_1.HttpError(400, passwordError);
        if (input.branchId && !(0, pool_1.isUuid)(input.branchId))
            throw new pool_1.HttpError(400, 'Invalid branch id.');
        if (input.branchId) {
            const branch = await (0, pool_1.platformQuery)('SELECT id FROM branches WHERE id=$1 AND tenant_id=$2', [input.branchId, tenantId]);
            if (!branch.rows[0])
                throw new pool_1.HttpError(400, 'Branch does not belong to this shop.');
        }
        const pin = input.managerPin ? String(input.managerPin) : '';
        if (pin && !/^\d{6}$/.test(pin))
            throw new pool_1.HttpError(400, 'Manager PIN must be exactly 6 digits.');
        if (pin && !['TENANT_OWNER', 'STORE_MANAGER'].includes(role)) {
            throw new pool_1.HttpError(400, 'Manager PIN can only be set for owners and store managers.');
        }
        const passwordHash = await PasswordService_1.PasswordService.hash(input.password);
        const pinHash = pin ? await PasswordService_1.PasswordService.hashPin(pin) : null;
        const result = await (0, pool_1.withPlatformTransaction)(async (client) => {
            let user = (await client.query('SELECT id, status FROM users WHERE LOWER(email)=LOWER($1) LIMIT 1', [email])).rows[0];
            if (!user) {
                const inserted = await client.query(`INSERT INTO users (tenant_id, branch_id, role, email, password_hash, manager_pin_hash,
                              full_name, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'ACTIVE')
           RETURNING id`, [tenantId, input.branchId || null, role, email, passwordHash, pinHash, fullName]);
                user = inserted.rows[0];
            }
            else {
                if (user.status !== 'ACTIVE')
                    throw new pool_1.HttpError(409, 'That account is disabled.');
                const existingMembership = await client.query('SELECT id FROM tenant_memberships WHERE user_id=$1 AND tenant_id=$2', [user.id, tenantId]);
                if (existingMembership.rows[0])
                    throw new pool_1.HttpError(409, 'This person is already a member of your shop.');
                // Existing account is joining this shop; do not overwrite their password.
                if (pinHash) {
                    await client.query('UPDATE users SET manager_pin_hash=$1, updated_at=NOW() WHERE id=$2', [pinHash, user.id]);
                }
            }
            const membership = await client.query(`INSERT INTO tenant_memberships (user_id, tenant_id, branch_id, role, permissions, status)
         VALUES ($1,$2,$3,$4,'{}','ACTIVE') RETURNING id`, [user.id, tenantId, input.branchId || null, role]);
            return { userId: user.id, membershipId: membership.rows[0].id };
        });
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId: actor.userId, actionType: 'EMPLOYEE_CREATED', entityId: result.userId,
            payload: { email, role, branchId: input.branchId || null }, context: 'TENANT',
        });
        return { userId: result.userId, membershipId: result.membershipId, email, role };
    }
    static async updateEmployee(tenantId, actor, membershipId, input) {
        if (!(0, pool_1.isUuid)(membershipId))
            throw new pool_1.HttpError(400, 'Invalid membership id.');
        const existing = await (0, pool_1.platformQuery)(`SELECT m.*, u.id AS user_id, u.email FROM tenant_memberships m
       JOIN users u ON u.id=m.user_id WHERE m.id=$1 AND m.tenant_id=$2`, [membershipId, tenantId]);
        const membership = existing.rows[0];
        if (!membership)
            throw new pool_1.HttpError(404, 'Employee not found in this shop.');
        if (membership.role === 'TENANT_OWNER' && membership.user_id !== actor.userId) {
            throw new pool_1.HttpError(403, 'Only the tenant owner can change the owner membership.');
        }
        if (input.role && input.role !== membership.role) {
            const newRole = input.role.toUpperCase();
            if (!SHOP_ROLE_VALUES.includes(newRole))
                throw new pool_1.HttpError(400, 'Invalid shop role.');
            if (newRole === 'TENANT_OWNER' && actor.role !== 'TENANT_OWNER') {
                throw new pool_1.HttpError(403, 'Only the tenant owner can assign the owner role.');
            }
        }
        if (input.role === 'TENANT_OWNER' && membership.role !== 'TENANT_OWNER') {
            const owners = await (0, pool_1.platformQuery)(`SELECT COUNT(*)::int AS count FROM tenant_memberships WHERE tenant_id=$1 AND role='TENANT_OWNER'`, [tenantId]);
            if (owners.rows[0].count > 0)
                throw new pool_1.HttpError(409, 'This shop already has an owner.');
        }
        if (input.branchId) {
            const branch = await (0, pool_1.platformQuery)('SELECT id FROM branches WHERE id=$1 AND tenant_id=$2', [input.branchId, tenantId]);
            if (!branch.rows[0])
                throw new pool_1.HttpError(400, 'Branch does not belong to this shop.');
        }
        let passwordHash = null;
        if (input.password) {
            const err = PasswordService_1.PasswordService.validate(input.password);
            if (err)
                throw new pool_1.HttpError(400, err);
            passwordHash = await PasswordService_1.PasswordService.hash(input.password);
        }
        let pinHash = null;
        if (input.managerPin !== undefined) {
            if (input.managerPin && !/^\d{6}$/.test(String(input.managerPin))) {
                throw new pool_1.HttpError(400, 'Manager PIN must be exactly 6 digits.');
            }
            pinHash = input.managerPin ? await PasswordService_1.PasswordService.hashPin(String(input.managerPin)) : null;
        }
        await (0, pool_1.withPlatformTransaction)(async (client) => {
            const fields = [];
            const params = [];
            let i = 1;
            if (input.role) {
                fields.push(`role=$${i++}`);
                params.push(input.role.toUpperCase());
            }
            if (input.branchId !== undefined) {
                fields.push(`branch_id=$${i++}`);
                params.push(input.branchId || null);
            }
            if (input.status) {
                fields.push(`status=$${i++}`);
                params.push(input.status);
            }
            if (fields.length) {
                fields.push('updated_at=NOW()');
                params.push(membershipId, tenantId);
                await client.query(`UPDATE tenant_memberships SET ${fields.join(', ')} WHERE id=$${i++} AND tenant_id=$${i}`, params);
            }
            if (input.fullName) {
                await client.query('UPDATE users SET full_name=$1, updated_at=NOW() WHERE id=$2', [String(input.fullName).slice(0, 120), membership.user_id]);
            }
            if (passwordHash) {
                await client.query('UPDATE users SET password_hash=$1, updated_at=NOW() WHERE id=$2', [passwordHash, membership.user_id]);
                await client.query('UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL', [membership.user_id]);
            }
            if (pinHash !== null) {
                await client.query('UPDATE users SET manager_pin_hash=$1, updated_at=NOW() WHERE id=$2', [pinHash, membership.user_id]);
            }
            // Keep the legacy denormalised columns consistent for this shop only.
            await client.query(`UPDATE users SET role=COALESCE($1, role), branch_id=$2, updated_at=NOW()
         WHERE id=$3 AND tenant_id=$4`, [input.role ? input.role.toUpperCase() : null, input.branchId || null, membership.user_id, tenantId]);
        });
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId: actor.userId, actionType: 'EMPLOYEE_UPDATED', entityId: membership.user_id,
            payload: { membershipId, changes: { ...input, password: input.password ? '***' : undefined, managerPin: input.managerPin ? '***' : undefined } },
            context: 'TENANT',
        });
        return { membershipId, updated: true };
    }
    static async updateSettings(tenantId, userId, input) {
        const taxRate = Number(input.taxRate);
        const threshold = Number(input.lowStockThreshold);
        const cashierMax = Number(input.cashierMaxDiscount);
        const managerMax = Number(input.managerDiscountLimit);
        const warranty = Number(input.warrantyPrice);
        const gift = Number(input.giftWrapPrice);
        const currency = String(input.currency || 'BDT').toUpperCase();
        const numbers = [taxRate, threshold, cashierMax, managerMax, warranty, gift];
        if (!numbers.every((n) => Number.isFinite(n) && n >= 0)) {
            throw new pool_1.HttpError(400, 'Settings must be non-negative numbers.');
        }
        if (taxRate > 1)
            throw new pool_1.HttpError(400, 'Tax rate must be a decimal between 0 and 1 (for example 0.08).');
        if (cashierMax > managerMax)
            throw new pool_1.HttpError(400, 'Cashier discount limit cannot exceed the manager limit.');
        if (!/^[A-Z]{3}$/.test(currency))
            throw new pool_1.HttpError(400, 'Currency must be a 3-letter ISO code.');
        const r = await (0, pool_1.platformQuery)(`UPDATE tenant_settings SET
         receipt_footer=$1, tax_rate=$2, low_stock_threshold=$3, invoice_prefix=$4,
         timezone=$5, currency=$6, cashier_max_discount=$7, manager_discount_limit=$8,
         warranty_price=$9, gift_wrap_price=$10, updated_at=NOW()
       WHERE tenant_id=$11 RETURNING *`, [
            String(input.receiptFooter ?? 'Thank you for your business!').slice(0, 300),
            taxRate,
            Math.floor(threshold),
            String(input.invoicePrefix ?? 'INV').slice(0, 12),
            String(input.timezone ?? 'Asia/Dhaka').slice(0, 60),
            currency,
            cashierMax,
            managerMax,
            warranty,
            gift,
            tenantId,
        ]);
        if (!r.rows[0])
            throw new pool_1.HttpError(404, 'Shop settings not found.');
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'SHOP_SETTINGS_UPDATED', payload: { taxRate, currency, cashierMax, managerMax },
            context: 'TENANT',
        });
        return r.rows[0];
    }
    static async listPermissions() {
        return { shopRoles: permissions_1.SHOP_ROLES };
    }
    static async setMembershipStatus(tenantId, actor, membershipId, status, branchId) {
        if (!(0, pool_1.isUuid)(membershipId))
            throw new pool_1.HttpError(400, 'Invalid membership id.');
        const existing = await (0, pool_1.platformQuery)(`SELECT m.*, u.email, u.full_name FROM tenant_memberships m
       JOIN users u ON u.id=m.user_id WHERE m.id=$1 AND m.tenant_id=$2`, [membershipId, tenantId]);
        const membership = existing.rows[0];
        if (!membership)
            throw new pool_1.HttpError(404, 'Membership not found in this shop.');
        if (membership.role === 'TENANT_OWNER')
            throw new pool_1.HttpError(400, 'Owner membership cannot be changed here.');
        if (branchId) {
            const branch = await (0, pool_1.platformQuery)('SELECT id FROM branches WHERE id=$1 AND tenant_id=$2', [branchId, tenantId]);
            if (!branch.rows[0])
                throw new pool_1.HttpError(400, 'Branch does not belong to this shop.');
        }
        const allowed = ['ACTIVE', 'SUSPENDED', 'PENDING', 'REJECTED'];
        if (!allowed.includes(membership.status))
            throw new pool_1.HttpError(400, 'Unsupported membership status.');
        if (membership.status === status)
            return { membershipId, status, updated: false };
        await (0, pool_1.withPlatformTransaction)(async (client) => {
            await client.query(`UPDATE tenant_memberships SET status=$1, branch_id=COALESCE($2, branch_id), updated_at=NOW()
         WHERE id=$3 AND tenant_id=$4`, [status, branchId || null, membershipId, tenantId]);
            await client.query(`INSERT INTO notifications (tenant_id, user_id, type, title, body)
         VALUES ($1,$2,$3,$4,$5)`, [tenantId, membership.user_id,
                status === 'ACTIVE' ? 'STAFF_ACCESS_APPROVED' : status === 'REJECTED' ? 'STAFF_ACCESS_REJECTED' : 'STAFF_ACCESS_UPDATED',
                status === 'ACTIVE' ? 'Shop access approved' : status === 'REJECTED' ? 'Shop access request rejected' : 'Shop access updated',
                status === 'ACTIVE'
                    ? 'Your access request was approved. You can now sign in to the shop.'
                    : status === 'REJECTED'
                        ? 'Your access request was rejected by the shop owner/manager.'
                        : 'Your shop access status was updated.']);
            await AuditService_1.AuditService.record({
                tenantId, userId: actor.userId, actionType: status === 'ACTIVE' ? 'STAFF_JOIN_APPROVED' : status === 'REJECTED' ? 'STAFF_JOIN_REJECTED' : 'EMPLOYEE_STATUS_UPDATED',
                entityId: membership.user_id,
                payload: { membershipId, email: membership.email, status, branchId: branchId || null },
                context: 'TENANT',
            }, client);
        });
        return { membershipId, status, updated: true };
    }
}
exports.TenantService = TenantService;
