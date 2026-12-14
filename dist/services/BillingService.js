"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BillingService = void 0;
const pool_1 = require("../infrastructure/db/pool");
const AuditService_1 = require("./AuditService");
class BillingService {
    static async planConfig() {
        const r = await (0, pool_1.platformQuery)('SELECT * FROM platform_settings WHERE id=1');
        const s = r.rows[0];
        if (!s)
            throw new pool_1.HttpError(500, 'Platform settings missing.');
        return {
            platformName: s.platform_name,
            monthlyPrice: Number(s.monthly_price),
            annualPrice: Number(s.annual_price),
            currency: s.currency,
            trialDays: Number(s.trial_days),
            gracePeriodDays: Number(s.grace_period_days),
            registrationEnabled: !!s.registration_enabled,
            trialsEnabled: !!s.trials_enabled,
        };
    }
    static async summary(tenantId) {
        const [tenant, subscription, payments, plan] = await Promise.all([
            (0, pool_1.platformQuery)('SELECT id, name, status, created_at FROM tenants WHERE id=$1', [tenantId]),
            (0, pool_1.platformQuery)(`SELECT * FROM subscriptions WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1`, [tenantId]),
            (0, pool_1.platformQuery)(`SELECT id, amount, currency, method, reference, status, billing_interval, created_at, verified_at, rejection_reason
         FROM payments WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 20`, [tenantId]),
            BillingService.planConfig(),
        ]);
        return {
            tenant: tenant.rows[0] || null,
            subscription: subscription.rows[0] || null,
            payments: payments.rows,
            plan,
        };
    }
    static async submitPayment(tenantId, userId, input) {
        const reference = String(input.reference || '').trim();
        if (reference.length < 4 || reference.length > 120) {
            throw new pool_1.HttpError(400, 'A payment reference (transaction id) of at least 4 characters is required.');
        }
        const method = String(input.method || 'MANUAL').toUpperCase();
        if (!['MANUAL', 'BANK', 'SSLCOMMERZ', 'BKASH', 'NAGAD'].includes(method)) {
            throw new pool_1.HttpError(400, 'Unsupported payment method.');
        }
        const interval = input.interval === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
        const plan = await BillingService.planConfig();
        const expected = interval === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice;
        const amount = Number(input.amount ?? expected);
        if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
            throw new pool_1.HttpError(400, 'Payment amount is invalid.');
        }
        const subscription = await (0, pool_1.platformQuery)(`SELECT id, billing_interval FROM subscriptions WHERE tenant_id=$1
       ORDER BY created_at DESC LIMIT 1`, [tenantId]);
        const result = await (0, pool_1.withPlatformTransaction)(async (client) => {
            const subId = subscription.rows[0]?.id || null;
            const payment = await client.query(`INSERT INTO payments
           (tenant_id, subscription_id, amount, currency, method, reference, payer_note,
            status, submitted_by, billing_interval)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'PENDING',$8,$9)
         RETURNING id, status`, [tenantId, subId, amount, plan.currency, method, reference,
                String(input.note || '').slice(0, 500) || null, userId, interval]);
            await client.query(`INSERT INTO billing_events (tenant_id, subscription_id, payment_id, event_type, metadata, actor_user_id)
         VALUES ($1,$2,$3,'PAYMENT_SUBMITTED',$4,$5)`, [tenantId, subId, payment.rows[0].id,
                JSON.stringify({ method, amount, currency: plan.currency, reference, interval }), userId]);
            return payment.rows[0];
        });
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId,
            actionType: 'PAYMENT_SUBMITTED',
            entityId: result.id,
            payload: { method, amount, reference, interval },
            context: 'TENANT',
        });
        return {
            payment: { id: result.id, status: result.status },
            message: 'Payment submitted for verification. Access is restored after an administrator verifies it.',
        };
    }
    static async verifyPayment(platformUserId, paymentId, decision, reason) {
        if (!(0, pool_1.isUuid)(paymentId))
            throw new pool_1.HttpError(400, 'Invalid payment id.');
        return (0, pool_1.withPlatformTransaction)(async (client) => {
            const paymentRes = await client.query(`SELECT * FROM payments WHERE id=$1 FOR UPDATE`, [paymentId]);
            const payment = paymentRes.rows[0];
            if (!payment)
                throw new pool_1.HttpError(404, 'Payment not found.');
            if (payment.status !== 'PENDING')
                throw new pool_1.HttpError(409, `Payment is already ${payment.status}.`);
            if (decision === 'REJECT' && !String(reason || '').trim()) {
                throw new pool_1.HttpError(400, 'A rejection reason is required.');
            }
            if (decision === 'REJECT') {
                await client.query(`UPDATE payments SET status='REJECTED', verified_by=$1, verified_at=NOW(),
             rejection_reason=$2, updated_at=NOW() WHERE id=$3`, [platformUserId, String(reason).slice(0, 500), paymentId]);
                await client.query(`INSERT INTO billing_events (tenant_id, subscription_id, payment_id, event_type, metadata, actor_user_id)
           VALUES ($1,$2,$3,'PAYMENT_REJECTED',$4,$5)`, [payment.tenant_id, payment.subscription_id, paymentId,
                    JSON.stringify({ reason: String(reason).slice(0, 500) }), platformUserId]);
                await client.query(`INSERT INTO notifications (tenant_id, type, title, body)
           VALUES ($1,'BILLING','Payment could not be verified',$2)`, [payment.tenant_id, `Reason: ${String(reason).slice(0, 300)}`]);
                await AuditService_1.AuditService.record({
                    userId: platformUserId,
                    actionType: 'PAYMENT_REJECTED',
                    entityId: paymentId,
                    payload: { tenantId: payment.tenant_id, reason },
                    context: 'PLATFORM',
                }, client);
                return { status: 'REJECTED' };
            }
            // Verify + extend the subscription. Nothing is marked paid until a
            // human administrator confirms the reference.
            let sub = payment.subscription_id
                ? (await client.query('SELECT * FROM subscriptions WHERE id=$1 FOR UPDATE', [payment.subscription_id])).rows[0]
                : null;
            if (!sub) {
                const found = await client.query(`SELECT * FROM subscriptions WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [payment.tenant_id]);
                sub = found.rows[0] || null;
            }
            const interval = payment.billing_interval
                || sub?.billing_interval
                || 'MONTHLY';
            const periodStart = sub?.current_period_end && new Date(sub.current_period_end).getTime() > Date.now()
                ? new Date(sub.current_period_end)
                : new Date();
            const periodEnd = new Date(periodStart);
            if (interval === 'ANNUAL')
                periodEnd.setFullYear(periodEnd.getFullYear() + 1);
            else
                periodEnd.setMonth(periodEnd.getMonth() + 1);
            if (sub) {
                await client.query(`UPDATE subscriptions
           SET status='ACTIVE', billing_interval=$1, amount=$2, currency=$3,
               started_at=COALESCE(started_at, NOW()), current_period_start=$4,
               current_period_end=$5, trial_ends_at=NULL, updated_at=NOW()
           WHERE id=$6`, [interval, payment.amount, payment.currency, periodStart, periodEnd, sub.id]);
            }
            else {
                const inserted = await client.query(`INSERT INTO subscriptions
             (tenant_id, billing_interval, status, amount, currency, started_at,
              current_period_start, current_period_end, source)
           VALUES ($1,$2,'ACTIVE',$3,$4,NOW(),$5,$6,'MANUAL_PAYMENT')
           RETURNING id`, [payment.tenant_id, interval, payment.amount, payment.currency, periodStart, periodEnd]);
                sub = { id: inserted.rows[0].id };
            }
            await client.query(`UPDATE payments SET status='VERIFIED', verified_by=$1, verified_at=NOW(), updated_at=NOW()
         WHERE id=$2`, [platformUserId, paymentId]);
            await client.query(`INSERT INTO billing_events (tenant_id, subscription_id, payment_id, event_type, metadata, actor_user_id)
         VALUES ($1,$2,$3,'PAYMENT_VERIFIED',$4,$5)`, [payment.tenant_id, sub.id, paymentId,
                JSON.stringify({ interval, amount: Number(payment.amount), periodStart, periodEnd }), platformUserId]);
            await client.query(`INSERT INTO notifications (tenant_id, type, title, body)
         VALUES ($1,'BILLING','Subscription activated','Your payment was verified and your subscription is active.')`, [payment.tenant_id]);
            await AuditService_1.AuditService.record({
                userId: platformUserId,
                actionType: 'PAYMENT_VERIFIED',
                entityId: paymentId,
                payload: { tenantId: payment.tenant_id, interval, amount: Number(payment.amount) },
                context: 'PLATFORM',
            }, client);
            return { status: 'VERIFIED', interval, periodStart, periodEnd };
        });
    }
    static async markPastDue() {
        const r = await (0, pool_1.query)(`UPDATE subscriptions
       SET status='PAST_DUE', updated_at=NOW()
       WHERE status='ACTIVE' AND current_period_end IS NOT NULL AND current_period_end < NOW()
         AND (trial_ends_at IS NULL OR trial_ends_at < NOW())
       RETURNING id`);
        return r.rowCount || 0;
    }
}
exports.BillingService = BillingService;
