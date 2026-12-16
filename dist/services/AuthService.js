"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const pool_1 = require("../infrastructure/db/pool");
const PasswordService_1 = require("../infrastructure/security/PasswordService");
const RateLimiter_1 = require("../infrastructure/security/RateLimiter");
const TokenService_1 = require("../infrastructure/security/TokenService");
const permissions_1 = require("../config/permissions");
const ApprovalToken_1 = require("../infrastructure/security/ApprovalToken");
const AuditService_1 = require("./AuditService");
const GENERIC_LOGIN_ERROR = 'Invalid email or password.';
class AuthService {
    static async getPlatformSettings() {
        const r = await (0, pool_1.platformQuery)('SELECT * FROM platform_settings WHERE id=1');
        if (!r.rows[0])
            throw new pool_1.HttpError(500, 'Platform settings are not initialised.');
        return r.rows[0];
    }
    static async findUser(email) {
        const r = await (0, pool_1.platformQuery)(`SELECT id, email, full_name, password_hash, status, platform_role, tenant_id, branch_id, role, manager_pin_hash
       FROM users WHERE LOWER(email)=LOWER($1) LIMIT 1`, [email.trim()]);
        return r.rows[0] || null;
    }
    static async getContexts(userId) {
        const user = await (0, pool_1.platformQuery)('SELECT * FROM users WHERE id=$1', [userId]);
        if (!user.rows[0] || user.rows[0].status !== 'ACTIVE')
            return [];
        const contexts = [];
        if (user.rows[0].platform_role === 'SUPER_ADMIN') {
            contexts.push({
                type: 'PLATFORM', role: 'SUPER_ADMIN', status: 'ACTIVE',
                permissions: (0, permissions_1.resolvePermissions)('SUPER_ADMIN'),
            });
        }
        const memberships = await (0, pool_1.platformQuery)(`SELECT m.id, m.tenant_id, m.branch_id, m.role, m.permissions, m.status,
              t.name AS tenant_name, t.status AS tenant_status
       FROM tenant_memberships m
       JOIN tenants t ON t.id=m.tenant_id
       WHERE m.user_id=$1
       ORDER BY CASE WHEN m.role='TENANT_OWNER' THEN 0 ELSE 1 END, t.name`, [userId]);
        for (const m of memberships.rows) {
            contexts.push({
                type: 'TENANT', tenantId: m.tenant_id, tenantName: m.tenant_name,
                membershipId: m.id, branchId: m.branch_id || undefined,
                role: m.role, status: m.status === 'ACTIVE' ? m.tenant_status : 'SUSPENDED',
                permissions: m.status === 'ACTIVE'
                    ? (0, permissions_1.resolvePermissions)(m.role, m.permissions || [])
                    : [],
            });
        }
        return contexts;
    }
    static async login(email, password, meta = {}) {
        const normalized = String(email || '').trim().toLowerCase();
        if (!normalized || !password)
            throw new pool_1.HttpError(401, GENERIC_LOGIN_ERROR);
        const key = `login:${meta.ip || 'unknown'}:${normalized}`;
        const ipKey = `login-ip:${meta.ip || 'unknown'}`;
        for (const k of [key, ipKey]) {
            const limited = RateLimiter_1.loginLimiter.check(k);
            if (!limited.allowed) {
                throw new pool_1.HttpError(429, `Too many failed attempts. Try again in ${limited.retryAfterSeconds} seconds.`);
            }
        }
        const user = await AuthService.findUser(normalized);
        const valid = user ? await PasswordService_1.PasswordService.verify(password, user.password_hash) : false;
        if (!user || !valid) {
            for (const k of [key, ipKey])
                RateLimiter_1.loginLimiter.recordFailure(k);
            await AuditService_1.AuditService.record({
                userId: user?.id || null, actionType: 'LOGIN_FAILED',
                payload: { email: normalized }, actorEmail: normalized,
                ipAddress: meta.ip, userAgent: meta.userAgent, context: 'AUTH',
            });
            throw new pool_1.HttpError(401, GENERIC_LOGIN_ERROR);
        }
        if (user.status !== 'ACTIVE')
            throw new pool_1.HttpError(403, 'Account is disabled. Contact your administrator.');
        RateLimiter_1.loginLimiter.reset(key);
        await (0, pool_1.query)('UPDATE users SET last_login_at=NOW(), updated_at=NOW() WHERE id=$1', [user.id]);
        if (PasswordService_1.PasswordService.needsRehash(user.password_hash)) {
            await TokenService_1.TokenService.rehashIfNeeded(user.id, password, user.password_hash);
        }
        const contexts = await AuthService.getContexts(user.id);
        const tenantContexts = contexts.filter((c) => c.type === 'TENANT' && c.status === 'ACTIVE');
        const pendingTenant = contexts.find((c) => c.type === 'TENANT' && c.status === 'PENDING_APPROVAL');
        const rejectedTenant = contexts.find((c) => c.type === 'TENANT' && c.status === 'REJECTED');
        const platformContext = contexts.find((c) => c.type === 'PLATFORM');
        const chosen = platformContext || tenantContexts[0];
        if (!chosen) {
            if (pendingTenant)
                throw new pool_1.HttpError(403, 'Your staff account is waiting for shop owner approval. You can sign in after the owner accepts your request.');
            if (rejectedTenant)
                throw new pool_1.HttpError(403, 'Your shop access request was rejected. Contact the shop owner.');
            throw new pool_1.HttpError(403, 'No active platform or shop access is assigned to this account.');
        }
        const tokens = await AuthService.issueForContext(user.id, chosen, meta);
        await AuditService_1.AuditService.record({
            tenantId: chosen.type === 'TENANT' ? chosen.tenantId : null,
            userId: user.id, actionType: 'LOGIN_SUCCESS',
            actorEmail: user.email, ipAddress: meta.ip, userAgent: meta.userAgent,
            context: chosen.type,
            payload: { tenantId: chosen.tenantId || null },
        });
        return {
            user: { id: user.id, email: user.email, name: user.full_name || user.email, platformAdmin: !!platformContext },
            contexts,
            tokens,
            defaultContext: chosen.type,
        };
    }
    static async issueForContext(userId, ctx, meta) {
        if (ctx.type === 'PLATFORM') {
            return TokenService_1.TokenService.createSession({ userId, context: 'PLATFORM', role: 'SUPER_ADMIN', permissions: (0, permissions_1.resolvePermissions)('SUPER_ADMIN') }, meta);
        }
        if (!ctx.tenantId || !ctx.membershipId)
            throw new pool_1.HttpError(400, 'Invalid shop context.');
        const m = await (0, pool_1.platformQuery)(`SELECT m.*, t.status AS tenant_status FROM tenant_memberships m
       JOIN tenants t ON t.id=m.tenant_id
       WHERE m.id=$1 AND m.user_id=$2`, [ctx.membershipId, userId]);
        if (!m.rows[0] || m.rows[0].status !== 'ACTIVE' || m.rows[0].tenant_status !== 'ACTIVE') {
            throw new pool_1.HttpError(403, 'Shop membership is not active.');
        }
        const role = m.rows[0].role;
        return TokenService_1.TokenService.createSession({
            userId, context: 'TENANT', tenantId: m.rows[0].tenant_id,
            membershipId: m.rows[0].id, role,
            permissions: (0, permissions_1.resolvePermissions)(role, m.rows[0].permissions || []),
        }, meta);
    }
    static async switchContext(userId, sessionId, tenantId, meta = {}) {
        const contexts = await AuthService.getContexts(userId);
        const chosen = tenantId
            ? contexts.find((c) => c.type === 'TENANT' && c.tenantId === tenantId)
            : contexts.find((c) => c.type === 'PLATFORM');
        if (!chosen)
            throw new pool_1.HttpError(403, 'You are not authorized for that context.');
        if (chosen.status && chosen.status !== 'ACTIVE')
            throw new pool_1.HttpError(403, 'That shop is suspended.');
        await TokenService_1.TokenService.revokeSession(sessionId, userId);
        const tokens = await AuthService.issueForContext(userId, chosen, meta);
        await AuditService_1.AuditService.record({
            tenantId: chosen.tenantId || null, userId, actionType: 'CONTEXT_SWITCHED',
            context: chosen.type,
            ipAddress: meta.ip, userAgent: meta.userAgent,
            payload: { tenantId: chosen.tenantId || null },
        });
        return { tokens, context: chosen };
    }
    static async lookupShopByCode(code) {
        const normalized = String(code || '').trim().toUpperCase();
        if (!normalized)
            throw new pool_1.HttpError(400, 'Shop ID is required.');
        const r = await (0, pool_1.platformQuery)(`SELECT id, name, shop_code, status FROM tenants WHERE UPPER(shop_code)= $1 LIMIT 1`, [normalized]);
        if (!r.rows[0] || r.rows[0].status !== 'ACTIVE')
            throw new pool_1.HttpError(404, 'Shop not found. Check the Shop ID and try again.');
        return { tenantId: r.rows[0].id, shopName: r.rows[0].name, shopCode: r.rows[0].shop_code };
    }
    static async registerStaffJoin(input, meta = {}) {
        const fullName = String(input.fullName || '').trim();
        const email = String(input.email || '').trim().toLowerCase();
        const shopCode = String(input.shopCode || '').trim().toUpperCase();
        const role = String(input.role || 'CASHIER').toUpperCase();
        if (fullName.length < 2)
            throw new pool_1.HttpError(400, 'Your name is required.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            throw new pool_1.HttpError(400, 'A valid email is required.');
        const passwordError = PasswordService_1.PasswordService.validate(input.password);
        if (passwordError)
            throw new pool_1.HttpError(400, passwordError);
        if (!['CASHIER', 'STORE_MANAGER', 'INVENTORY_CLERK'].includes(role)) {
            throw new pool_1.HttpError(400, 'Staff role must be Cashier, Manager, or Inventory Clerk.');
        }
        const shop = await AuthService.lookupShopByCode(shopCode);
        const passwordHash = await PasswordService_1.PasswordService.hash(input.password);
        const result = await (0, pool_1.withPlatformTransaction)(async (client) => {
            const existing = await client.query('SELECT id, status FROM users WHERE LOWER(email)=LOWER($1)', [email]);
            if (existing.rows[0]) {
                throw new pool_1.HttpError(409, 'An account with this email already exists. Sign in, then request access to the shop.');
            }
            const user = await client.query(`INSERT INTO users (tenant_id, branch_id, role, email, password_hash, full_name, status)
         VALUES ($1,NULL,$2,$3,$4,$5,'ACTIVE') RETURNING id`, [shop.tenantId, role, email, passwordHash, fullName]);
            const userId = user.rows[0].id;
            const membership = await client.query(`INSERT INTO tenant_memberships (user_id, tenant_id, branch_id, role, permissions, status)
         VALUES ($1,$2,NULL,$3,'{}','PENDING')
         ON CONFLICT (user_id, tenant_id) DO UPDATE
           SET status=CASE WHEN tenant_memberships.status='ACTIVE' THEN tenant_memberships.status ELSE 'PENDING' END,
               role=EXCLUDED.role,
               updated_at=NOW()
         RETURNING id, status`, [userId, shop.tenantId, role]);
            const m = membership.rows[0];
            if (m.status === 'ACTIVE') {
                throw new pool_1.HttpError(409, 'This account already has access to this shop. Please sign in.');
            }
            await client.query(`INSERT INTO notifications (tenant_id, user_id, type, title, body)
         SELECT $1, u.id, 'STAFF_JOIN_REQUEST', $2, $3
         FROM tenant_memberships tm JOIN users u ON u.id=tm.user_id
         WHERE tm.tenant_id=$1 AND tm.role='TENANT_OWNER' AND tm.status='ACTIVE' AND u.status='ACTIVE'`, [shop.tenantId, 'New staff access request', `${fullName} (${email}) requested ${role.replace('_', ' ').toLowerCase()} access. Review it in Employees.`]);
            await AuditService_1.AuditService.record({
                tenantId: shop.tenantId, userId, actionType: 'STAFF_JOIN_REQUESTED', entityId: m.id,
                payload: { email, role, shopCode }, actorEmail: email,
                ipAddress: meta.ip, userAgent: meta.userAgent, context: 'TENANT',
            }, client);
            return { userId, membershipId: m.id };
        });
        return {
            message: 'Your account was created. The shop owner must approve your access before you can sign in to this shop.',
            status: 'PENDING',
            shop: { name: shop.shopName, shopCode: shop.shopCode },
            user: { id: result.userId, email, name: fullName },
        };
    }
    static async requestJoinForExistingUser(input, meta = {}) {
        const shopCode = String(input.shopCode || '').trim().toUpperCase();
        const role = String(input.role || 'CASHIER').toUpperCase();
        if (!['CASHIER', 'STORE_MANAGER', 'INVENTORY_CLERK'].includes(role)) {
            throw new pool_1.HttpError(400, 'Staff role must be Cashier, Manager, or Inventory Clerk.');
        }
        const shop = await AuthService.lookupShopByCode(shopCode);
        const user = await (0, pool_1.platformQuery)('SELECT id, email, full_name, status FROM users WHERE id=$1', [input.userId]);
        if (!user.rows[0] || user.rows[0].status !== 'ACTIVE')
            throw new pool_1.HttpError(404, 'User not found.');
        const u = user.rows[0];
        const r = await (0, pool_1.withPlatformTransaction)(async (client) => {
            const existing = await client.query('SELECT id, status FROM tenant_memberships WHERE user_id=$1 AND tenant_id=$2', [u.id, shop.tenantId]);
            if (existing.rows[0]?.status === 'ACTIVE')
                throw new pool_1.HttpError(409, 'You already have access to this shop.');
            if (existing.rows[0]) {
                const upd = await client.query(`UPDATE tenant_memberships SET status='PENDING', role=$3, updated_at=NOW() WHERE id=$1 RETURNING id, status`, [existing.rows[0].id, shop.tenantId, role]);
                return upd.rows[0];
            }
            const ins = await client.query(`INSERT INTO tenant_memberships (user_id, tenant_id, branch_id, role, permissions, status)
         VALUES ($1,$2,NULL,$3,'{}','PENDING') RETURNING id, status`, [u.id, shop.tenantId, role]);
            await client.query(`INSERT INTO notifications (tenant_id, user_id, type, title, body)
         SELECT $1, u.id, 'STAFF_JOIN_REQUEST', $2, $3
         FROM tenant_memberships tm JOIN users u ON u.id=tm.user_id
         WHERE tm.tenant_id=$1 AND tm.role='TENANT_OWNER' AND tm.status='ACTIVE' AND u.status='ACTIVE'`, [shop.tenantId, 'New staff access request', `${u.full_name || u.email} (${u.email}) requested ${role.replace('_', ' ').toLowerCase()} access. Review it in Employees.`]);
            return ins.rows[0];
        });
        await AuditService_1.AuditService.record({
            tenantId: shop.tenantId, userId: u.id, actionType: 'STAFF_JOIN_REQUESTED', entityId: r.id,
            payload: { email: u.email, role, shopCode }, actorEmail: u.email,
            ipAddress: meta.ip, userAgent: meta.userAgent, context: 'TENANT',
        });
        return { message: 'Access request sent. The shop owner must approve it.', status: r.status, shop: { name: shop.shopName, shopCode: shop.shopCode } };
    }
    static async register(input, meta = {}) {
        const settings = await AuthService.getPlatformSettings();
        if (!settings.registration_enabled)
            throw new pool_1.HttpError(403, 'Registration is currently disabled.');
        const shopName = String(input.shopName || '').trim();
        const ownerName = String(input.ownerName || '').trim();
        const email = String(input.email || '').trim().toLowerCase();
        if (shopName.length < 2)
            throw new pool_1.HttpError(400, 'Shop name is required.');
        if (ownerName.length < 2)
            throw new pool_1.HttpError(400, 'Your name is required.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            throw new pool_1.HttpError(400, 'A valid email is required.');
        const passwordError = PasswordService_1.PasswordService.validate(input.password);
        if (passwordError)
            throw new pool_1.HttpError(400, passwordError);
        const interval = input.interval === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
        const passwordHash = await PasswordService_1.PasswordService.hash(input.password);
        let result;
        try {
            result = await (0, pool_1.withPlatformTransaction)(async (client) => {
                const existing = await client.query('SELECT id FROM users WHERE LOWER(email)=LOWER($1)', [email]);
                if (existing.rows.length)
                    throw new pool_1.HttpError(409, 'An account with this email already exists.');
                const slugBase = shopName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'shop';
                const shopCode = ('SHOP-' + (0, PasswordService_1.randomToken)(4)).toUpperCase();
                const tenant = await client.query(`INSERT INTO tenants (name, vertical, tier, status, owner_name, owner_email, phone, slug, shop_code)
           VALUES ($1,$2,'OMNIRETAIL','ACTIVE',$3,$4,$5,$6,$7) RETURNING id, shop_code`, [shopName, (input.vertical || 'GENERAL').toUpperCase(), ownerName, email, input.phone || null,
                    `${slugBase}-${(0, PasswordService_1.randomToken)(3)}`, shopCode]);
                const tenantId = tenant.rows[0].id;
                const branch = await client.query(`INSERT INTO branches (tenant_id, name, address, tax_rate_config_json)
           VALUES ($1,'Main Branch',$2,'{"default":0.08}'::jsonb) RETURNING id`, [tenantId, input.phone || null]);
                const branchId = branch.rows[0].id;
                const user = await client.query(`INSERT INTO users (tenant_id, branch_id, role, email, password_hash, full_name, status)
           VALUES ($1,$2,'TENANT_OWNER',$3,$4,$5,'ACTIVE') RETURNING id`, [tenantId, branchId, email, passwordHash, ownerName]);
                const userId = user.rows[0].id;
                const membership = await client.query(`INSERT INTO tenant_memberships (user_id, tenant_id, branch_id, role, permissions, status)
           VALUES ($1,$2,$3,'TENANT_OWNER','{}','ACTIVE') RETURNING id`, [userId, tenantId, branchId]);
                await client.query(`INSERT INTO tenant_settings (tenant_id, receipt_footer) VALUES ($1,$2)`, [tenantId, `Thank you for shopping at ${shopName}!`]);
                const trialDays = settings.trials_enabled ? Number(settings.trial_days || 0) : 0;
                const isTrial = trialDays > 0;
                const amount = interval === 'ANNUAL' ? Number(settings.annual_price) : Number(settings.monthly_price);
                const sub = await client.query(`INSERT INTO subscriptions
             (tenant_id, billing_interval, status, amount, currency, started_at,
              current_period_start, current_period_end, trial_ends_at, source)
           VALUES ($1,$2,$3,$4,$5,NOW(),NOW(),$6,$7,$8) RETURNING id`, [tenantId, interval, isTrial ? 'ACTIVE' : 'PENDING', isTrial ? 0 : amount, settings.currency,
                    isTrial ? new Date(Date.now() + trialDays * 86400000) : null,
                    isTrial ? new Date(Date.now() + trialDays * 86400000) : null,
                    isTrial ? 'TRIAL' : 'SIGNUP']);
                await client.query(`INSERT INTO billing_events (tenant_id, subscription_id, event_type, metadata)
           VALUES ($1,$2,$3,$4)`, [tenantId, sub.rows[0].id, isTrial ? 'TRIAL_STARTED' : 'SUBSCRIPTION_PENDING',
                    JSON.stringify({ interval, trialDays, amount })]);
                await client.query(`INSERT INTO notifications (tenant_id, user_id, type, title, body)
           VALUES ($1,$2,'WELCOME',$3,$4)`, [tenantId, userId, `Welcome to OmniRetail, ${shopName}`,
                    isTrial ? `Your ${trialDays}-day trial has started.` : 'Your subscription is pending payment verification.']);
                await AuditService_1.AuditService.record({
                    tenantId, userId, actionType: 'TENANT_REGISTERED', entityId: tenantId,
                    payload: { shopName, email, interval, trial: isTrial }, actorEmail: email,
                    ipAddress: meta.ip, userAgent: meta.userAgent, context: 'TENANT',
                }, client);
                return { tenantId, branchId, userId, subscriptionId: sub.rows[0].id, status: isTrial ? 'ACTIVE' : 'PENDING',
                    membershipId: membership.rows[0].id };
            });
        }
        catch (err) {
            if (err instanceof pool_1.HttpError)
                throw err;
            if (err.code === '23505')
                throw new pool_1.HttpError(409, 'An account with this email already exists.');
            throw err;
        }
        const ctx = {
            type: 'TENANT', tenantId: result.tenantId, tenantName: shopName, membershipId: result.membershipId,
            branchId: result.branchId, role: 'TENANT_OWNER', status: 'ACTIVE', permissions: (0, permissions_1.resolvePermissions)('TENANT_OWNER'),
        };
        const tokens = await AuthService.issueForContext(result.userId, ctx, meta);
        return {
            user: { id: result.userId, email, name: ownerName, platformAdmin: false },
            contexts: [ctx], tokens, defaultContext: 'TENANT',
            subscriptionStatus: result.status,
        };
    }
    static async forgotPassword(email, meta = {}) {
        const normalized = String(email || '').trim().toLowerCase();
        const limited = RateLimiter_1.passwordResetLimiter.check(`reset:${meta.ip || 'unknown'}`);
        if (!limited.allowed)
            throw new pool_1.HttpError(429, 'Too many requests. Try again later.');
        RateLimiter_1.passwordResetLimiter.recordFailure(`reset:${meta.ip || 'unknown'}`);
        const user = await AuthService.findUser(normalized);
        let devToken;
        if (user && user.status === 'ACTIVE') {
            const token = (0, PasswordService_1.randomToken)(32);
            devToken = process.env.NODE_ENV === 'production' ? undefined : token;
            await (0, pool_1.query)(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1,$2,NOW()+INTERVAL '1 hour')`, [user.id, (0, PasswordService_1.sha256)(token)]);
            await AuditService_1.AuditService.record({
                userId: user.id, actionType: 'PASSWORD_RESET_REQUESTED', actorEmail: normalized,
                ipAddress: meta.ip, userAgent: meta.userAgent, context: 'AUTH',
            });
        }
        // Always return the same response to avoid disclosing registered emails.
        return {
            message: 'If the account exists, password reset instructions have been generated.',
            ...(devToken ? { devResetToken: devToken } : {}),
            delivery: devToken ? 'DEV_TOKEN' : 'EMAIL_PROVIDER_REQUIRED',
        };
    }
    static async resetPassword(token, password, meta = {}) {
        const passwordError = PasswordService_1.PasswordService.validate(password);
        if (passwordError)
            throw new pool_1.HttpError(400, passwordError);
        const tokenHash = (0, PasswordService_1.sha256)(String(token || ''));
        const result = await (0, pool_1.platformQuery)(`SELECT id, user_id FROM password_reset_tokens
       WHERE token_hash=$1 AND used_at IS NULL AND expires_at > NOW() LIMIT 1`, [tokenHash]);
        if (!result.rows[0])
            throw new pool_1.HttpError(400, 'Reset token is invalid or expired.');
        const hash = await PasswordService_1.PasswordService.hash(password);
        await (0, pool_1.withPlatformTransaction)(async (client) => {
            const upd = await client.query(`UPDATE password_reset_tokens SET used_at=NOW() WHERE id=$1 AND used_at IS NULL RETURNING user_id`, [result.rows[0].id]);
            if (!upd.rows[0])
                throw new pool_1.HttpError(400, 'Reset token has already been used.');
            await client.query('UPDATE users SET password_hash=$1, updated_at=NOW() WHERE id=$2', [hash, result.rows[0].user_id]);
            await client.query('UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL', [result.rows[0].user_id]);
        });
        await AuditService_1.AuditService.record({
            userId: result.rows[0].user_id, actionType: 'PASSWORD_RESET_COMPLETED',
            ipAddress: meta.ip, userAgent: meta.userAgent, context: 'AUTH',
        });
        return { message: 'Password has been reset. Please sign in.' };
    }
    static async verifyManagerPin(params) {
        const email = String(params.managerEmail || '').trim().toLowerCase();
        const pin = String(params.pin || '');
        if (!email || !/^\d{6}$/.test(pin))
            throw new pool_1.HttpError(400, 'Manager email and a 6-digit PIN are required.');
        const key = `pin:${params.tenantId}:${email}`;
        const limited = RateLimiter_1.pinLimiter.check(key);
        if (!limited.allowed)
            throw new pool_1.HttpError(429, `Manager PIN locked. Try again in ${limited.retryAfterSeconds} seconds.`);
        const r = await (0, pool_1.platformQuery)(`SELECT u.id, u.email, u.manager_pin_hash
       FROM users u JOIN tenant_memberships m ON m.user_id=u.id
       WHERE m.tenant_id=$1 AND LOWER(u.email)=$2 AND m.status='ACTIVE' AND u.status='ACTIVE'
         AND m.role IN ('TENANT_OWNER','STORE_MANAGER') LIMIT 1`, [params.tenantId, email]);
        const manager = r.rows[0];
        const valid = manager ? await PasswordService_1.PasswordService.verifyPin(pin, manager.manager_pin_hash) : false;
        if (!manager || !valid) {
            const res = RateLimiter_1.pinLimiter.recordFailure(key);
            throw new pool_1.HttpError(403, res.locked
                ? 'Manager PIN locked for 15 minutes after repeated failures.'
                : `Invalid Manager PIN. ${res.remaining} attempt(s) remaining.`);
        }
        RateLimiter_1.pinLimiter.reset(key);
        const action = params.actionType || 'MANAGER_PIN_APPROVAL';
        const percent = Number(params.payload?.percent);
        const approvalToken = (0, ApprovalToken_1.issueApprovalToken)({
            tenantId: params.tenantId,
            managerId: manager.id,
            actorUserId: params.actorUserId,
            action,
            percent: Number.isFinite(percent) ? percent : undefined,
        });
        await AuditService_1.AuditService.recordTenant(params.tenantId, {
            userId: params.actorUserId, managerId: manager.id,
            actionType: action,
            payload: { managerEmail: email, ...(params.payload || {}) },
            ipAddress: params.meta?.ip, userAgent: params.meta?.userAgent, context: 'TENANT',
        });
        return { authorized: true, authorizingManagerId: manager.id, approvalToken, expiresInSeconds: 600 };
    }
    static async refresh(refreshToken, meta = {}) {
        if (!refreshToken)
            throw new pool_1.HttpError(401, 'A refresh token is required.');
        try {
            return await TokenService_1.TokenService.rotate(refreshToken, meta);
        }
        catch (err) {
            throw new pool_1.HttpError(401, err?.message || 'Refresh token is invalid or expired.');
        }
    }
    static async logout(sessionId, userId, meta = {}) {
        await TokenService_1.TokenService.revokeSession(sessionId, userId);
        await AuditService_1.AuditService.record({
            userId, actionType: 'LOGOUT', ipAddress: meta.ip, userAgent: meta.userAgent, context: 'AUTH',
        });
        return { message: 'Signed out.' };
    }
    static async me(userId) {
        const user = await (0, pool_1.platformQuery)(`SELECT id, email, full_name, status, platform_role, last_login_at, created_at, updated_at
       FROM users WHERE id=$1`, [userId]);
        if (!user.rows[0])
            throw new pool_1.HttpError(404, 'User not found.');
        return { user: user.rows[0], contexts: await AuthService.getContexts(userId) };
    }
}
exports.AuthService = AuthService;
