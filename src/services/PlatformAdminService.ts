import { HttpError, isUuid, platformQuery, withPlatformTransaction } from '../infrastructure/db/pool';
import { AuditService } from './AuditService';

export class PlatformAdminService {
  static async dashboard() {
    const [tenants, subs, revenue, pending, recentTenants, recentPayments, signups, revenueByMonth] =
      await Promise.all([
        platformQuery<any>(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE status='ACTIVE')::int AS active,
                  COUNT(*) FILTER (WHERE status='SUSPENDED')::int AS suspended,
                  COUNT(*) FILTER (WHERE created_at >= date_trunc('month', NOW()))::int AS new_this_month
           FROM tenants`
        ),
        platformQuery<any>(
          `SELECT
             COUNT(*) FILTER (WHERE status='ACTIVE' AND (trial_ends_at IS NULL OR trial_ends_at < NOW()))::int AS active,
             COUNT(*) FILTER (WHERE status='ACTIVE' AND trial_ends_at > NOW())::int AS trialing,
             COUNT(*) FILTER (WHERE status='PAST_DUE')::int AS past_due,
             COUNT(*) FILTER (WHERE status='EXPIRED')::int AS expired,
             COUNT(*) FILTER (WHERE status='CANCELLED')::int AS cancelled,
             COALESCE(SUM(CASE WHEN status='ACTIVE'
               THEN amount / CASE WHEN billing_interval='ANNUAL' THEN 12 ELSE 1 END
               ELSE 0 END),0)::numeric AS mrr
           FROM subscriptions`
        ),
        platformQuery<any>(
          `SELECT COALESCE(SUM(amount) FILTER (WHERE status='VERIFIED' AND verified_at >= NOW() - INTERVAL '30 days'),0)::numeric AS last_30d,
                  COALESCE(SUM(amount) FILTER (WHERE status='VERIFIED'),0)::numeric AS all_time,
                  COUNT(*) FILTER (WHERE status='VERIFIED')::int AS verified_count
           FROM payments`
        ),
        platformQuery<any>(
          `SELECT COUNT(*)::int AS count, COALESCE(SUM(amount),0)::numeric AS amount
           FROM payments WHERE status='PENDING'`
        ),
        platformQuery<any>(
          `SELECT t.id, t.name, t.status, t.created_at, t.owner_email,
                  (SELECT COUNT(*)::int FROM branches b WHERE b.tenant_id=t.id) AS branches,
                  (SELECT COUNT(*)::int FROM tenant_memberships m WHERE m.tenant_id=t.id) AS employees,
                  (SELECT status FROM subscriptions s WHERE s.tenant_id=t.id ORDER BY created_at DESC LIMIT 1) AS subscription_status
           FROM tenants t ORDER BY t.created_at DESC LIMIT 8`
        ),
        platformQuery<any>(
          `SELECT p.id, p.amount, p.currency, p.status, p.method, p.reference, p.created_at,
                  t.name AS tenant_name
           FROM payments p JOIN tenants t ON t.id=p.tenant_id
           ORDER BY p.created_at DESC LIMIT 8`
        ),
        platformQuery<any>(
          `SELECT to_char(date_trunc('month', created_at),'Mon YY') AS month, COUNT(*)::int AS count
           FROM tenants WHERE created_at >= NOW() - INTERVAL '6 months'
           GROUP BY date_trunc('month', created_at) ORDER BY date_trunc('month', created_at)`
        ),
        platformQuery<any>(
          `SELECT to_char(date_trunc('month', verified_at),'Mon YY') AS month, COALESCE(SUM(amount),0)::numeric AS revenue
           FROM payments WHERE status='VERIFIED' AND verified_at >= NOW() - INTERVAL '6 months'
           GROUP BY date_trunc('month', verified_at) ORDER BY date_trunc('month', verified_at)`
        ),
      ]);
    const settings = await platformQuery<any>('SELECT * FROM platform_settings WHERE id=1');
    return {
      tenants: tenants.rows[0],
      subscriptions: subs.rows[0],
      revenue: revenue.rows[0],
      pendingPayments: pending.rows[0],
      recentTenants: recentTenants.rows,
      recentPayments: recentPayments.rows,
      signupsByMonth: signups.rows,
      revenueByMonth: revenueByMonth.rows,
      settings: settings.rows[0],
    };
  }

  static async listTenants(filters: { search?: string; status?: string; page?: number; limit?: number }) {
    const conditions: string[] = [];
    const params: any[] = [];
    let i = 1;
    if (filters.search) {
      conditions.push(`(t.name ILIKE $${i} OR COALESCE(t.owner_email,'') ILIKE $${i} OR COALESCE(t.slug,'') ILIKE $${i})`);
      params.push(`%${filters.search}%`);
      i++;
    }
    if (filters.status && filters.status !== 'ALL') {
      conditions.push(`t.status = $${i++}`);
      params.push(String(filters.status).toUpperCase());
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Number(filters.limit) || 25, 100);
    const offset = ((Number(filters.page) || 1) - 1) * limit;
    const count = await platformQuery<any>(`SELECT COUNT(*)::int AS total FROM tenants t ${where}`, params);
    const rows = await platformQuery<any>(
      `SELECT t.id, t.name, t.vertical, t.tier, t.status, t.slug, t.owner_name, t.owner_email,
              t.phone, t.created_at, t.suspended_at, t.suspension_reason,
              (SELECT COUNT(*)::int FROM branches b WHERE b.tenant_id=t.id) AS branches,
              (SELECT COUNT(*)::int FROM tenant_memberships m WHERE m.tenant_id=t.id) AS employees,
              (SELECT COUNT(*)::int FROM products p WHERE p.tenant_id=t.id AND p.is_active=TRUE) AS products,
              (SELECT COUNT(*)::int FROM orders o WHERE o.tenant_id=t.id) AS orders,
              (SELECT row_to_json(s) FROM (
                 SELECT status, billing_interval, amount, currency, current_period_end, trial_ends_at
                 FROM subscriptions WHERE tenant_id=t.id ORDER BY created_at DESC LIMIT 1
              ) s) AS subscription
       FROM tenants t ${where}
       ORDER BY t.created_at DESC
       LIMIT $${i} OFFSET $${i + 1}`,
      [...params, limit, offset]
    );
    return { total: count.rows[0].total, page: Number(filters.page) || 1, limit, tenants: rows.rows };
  }

  static async getTenant(tenantId: string) {
    if (!isUuid(tenantId)) throw new HttpError(400, 'Invalid tenant id.');
    const [tenant, branches, employees, subscription, payments, counts] = await Promise.all([
      platformQuery<any>('SELECT * FROM tenants WHERE id=$1', [tenantId]),
      platformQuery<any>('SELECT id, name, is_active, created_at FROM branches WHERE tenant_id=$1 ORDER BY name', [tenantId]),
      platformQuery<any>(
        `SELECT u.id, u.email, u.full_name, u.status, m.id AS membership_id, m.role,
                m.branch_id, m.status AS membership_status, m.created_at
         FROM tenant_memberships m JOIN users u ON u.id=m.user_id
         WHERE m.tenant_id=$1 ORDER BY m.created_at`,
        [tenantId]
      ),
      platformQuery<any>('SELECT * FROM subscriptions WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1', [tenantId]),
      platformQuery<any>(
        `SELECT id, amount, currency, method, reference, status, billing_interval, created_at, verified_at, rejection_reason
         FROM payments WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 20`,
        [tenantId]
      ),
      platformQuery<any>(
        `SELECT
           (SELECT COUNT(*)::int FROM products WHERE tenant_id=$1 AND is_active=TRUE) AS products,
           (SELECT COUNT(*)::int FROM orders WHERE tenant_id=$1) AS orders,
           (SELECT COALESCE(SUM(grand_total),0)::numeric FROM orders WHERE tenant_id=$1 AND order_state='COMPLETED') AS gross_sales,
           (SELECT COUNT(*)::int FROM customers WHERE tenant_id=$1) AS customers,
           (SELECT COUNT(*)::int FROM suppliers WHERE tenant_id=$1) AS suppliers`,
        [tenantId]
      ),
    ]);
    if (!tenant.rows[0]) throw new HttpError(404, 'Shop not found.');
    return {
      tenant: tenant.rows[0],
      branches: branches.rows,
      employees: employees.rows,
      subscription: subscription.rows[0] || null,
      payments: payments.rows,
      counts: counts.rows[0],
    };
  }

  static async updateTenantStatus(
    platformUserId: string,
    tenantId: string,
    status: 'ACTIVE' | 'SUSPENDED',
    reason?: string
  ) {
    if (!isUuid(tenantId)) throw new HttpError(400, 'Invalid tenant id.');
    if (!['ACTIVE', 'SUSPENDED'].includes(status)) throw new HttpError(400, 'Invalid status.');
    if (status === 'SUSPENDED' && !String(reason || '').trim()) {
      throw new HttpError(400, 'A suspension reason is required.');
    }
    const updated = await platformQuery<any>(
      `UPDATE tenants SET status=$1, suspended_at=$2, suspension_reason=$3, updated_at=NOW()
       WHERE id=$4 RETURNING id, name, status`,
      [status, status === 'SUSPENDED' ? new Date() : null,
       status === 'SUSPENDED' ? String(reason).slice(0, 500) : null, tenantId]
    );
    if (!updated.rows[0]) throw new HttpError(404, 'Shop not found.');
    await platformQuery(
      `UPDATE tenant_memberships SET status=$1, updated_at=NOW() WHERE tenant_id=$2`,
      [status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE', tenantId]
    );
    await platformQuery(
      `INSERT INTO notifications (tenant_id, type, title, body)
       VALUES ($1,'ACCOUNT',$2,$3)`,
      [tenantId,
       status === 'SUSPENDED' ? 'Shop suspended' : 'Shop reactivated',
       status === 'SUSPENDED' ? String(reason).slice(0, 400) : 'Your shop has been reactivated.']
    );
    await AuditService.record({
      userId: platformUserId,
      actionType: status === 'SUSPENDED' ? 'TENANT_SUSPENDED' : 'TENANT_ACTIVATED',
      entityId: tenantId,
      payload: { reason: reason || null, name: updated.rows[0].name },
      context: 'PLATFORM',
    });
    return updated.rows[0];
  }

  static async listSubscriptions(filters: { status?: string; page?: number; limit?: number }) {
    const conditions: string[] = [];
    const params: any[] = [];
    let i = 1;
    if (filters.status && filters.status !== 'ALL') {
      conditions.push(`s.status=$${i++}`);
      params.push(String(filters.status).toUpperCase());
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Number(filters.limit) || 50, 200);
    const offset = ((Number(filters.page) || 1) - 1) * limit;
    const r = await platformQuery<any>(
      `SELECT s.*, t.name AS tenant_name
       FROM subscriptions s JOIN tenants t ON t.id=s.tenant_id
       ${where} ORDER BY s.created_at DESC LIMIT $${i} OFFSET $${i + 1}`,
      [...params, limit, offset]
    );
    return { subscriptions: r.rows };
  }

  static async listPayments(filters: { status?: string; page?: number; limit?: number }) {
    const conditions: string[] = [];
    const params: any[] = [];
    let i = 1;
    if (filters.status && filters.status !== 'ALL') {
      conditions.push(`p.status=$${i++}`);
      params.push(String(filters.status).toUpperCase());
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Number(filters.limit) || 50, 200);
    const offset = ((Number(filters.page) || 1) - 1) * limit;
    const r = await platformQuery<any>(
      `SELECT p.*, t.name AS tenant_name, u.email AS submitted_by_email
       FROM payments p
       JOIN tenants t ON t.id=p.tenant_id
       LEFT JOIN users u ON u.id=p.submitted_by
       ${where} ORDER BY p.created_at DESC LIMIT $${i} OFFSET $${i + 1}`,
      [...params, limit, offset]
    );
    return { payments: r.rows };
  }

  static async analytics() {
    const [byMethod, byInterval, topTenants, growth] = await Promise.all([
      platformQuery<any>(
        `SELECT method, COUNT(*)::int AS count, COALESCE(SUM(amount),0)::numeric AS amount
         FROM payments WHERE status='VERIFIED' GROUP BY method ORDER BY amount DESC`
      ),
      platformQuery<any>(
        `SELECT billing_interval, COUNT(*)::int AS count
         FROM subscriptions WHERE status='ACTIVE' GROUP BY billing_interval`
      ),
      platformQuery<any>(
        `SELECT t.id, t.name, COALESCE(SUM(o.grand_total),0)::numeric AS sales, COUNT(o.id)::int AS orders
         FROM tenants t LEFT JOIN orders o ON o.tenant_id=t.id AND o.order_state='COMPLETED'
         GROUP BY t.id, t.name ORDER BY sales DESC LIMIT 10`
      ),
      platformQuery<any>(
        `SELECT to_char(d,'Mon') AS month,
                (SELECT COUNT(*)::int FROM tenants WHERE date_trunc('month', created_at)=d) AS tenants,
                (SELECT COALESCE(SUM(amount),0)::numeric FROM payments WHERE status='VERIFIED' AND date_trunc('month', verified_at)=d) AS revenue
         FROM generate_series(date_trunc('month', NOW()) - INTERVAL '5 months', date_trunc('month', NOW()), INTERVAL '1 month') d`
      ),
    ]);
    return {
      paymentMethods: byMethod.rows,
      billingIntervals: byInterval.rows,
      topTenants: topTenants.rows,
      growth: growth.rows,
    };
  }

  static async getSettings() {
    const r = await platformQuery<any>('SELECT * FROM platform_settings WHERE id=1');
    return r.rows[0];
  }

  static async updateSettings(platformUserId: string, input: Record<string, any>) {
    const current = await this.getSettings();
    const monthly = Number(input.monthlyPrice ?? current.monthly_price);
    const annual = Number(input.annualPrice ?? current.annual_price);
    const grace = Number(input.gracePeriodDays ?? current.grace_period_days);
    const trial = Number(input.trialDays ?? current.trial_days);
    if (![monthly, annual, grace, trial].every((n) => Number.isFinite(n) && n >= 0)) {
      throw new HttpError(400, 'Prices and periods must be non-negative numbers.');
    }
    if (annual < monthly) throw new HttpError(400, 'The annual price should not be lower than the monthly price.');
    const currency = String(input.currency || current.currency).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new HttpError(400, 'Currency must be a 3-letter ISO code.');

    const r = await platformQuery<any>(
      `UPDATE platform_settings SET
         platform_name=$1, support_email=$2, support_phone=$3, company_address=$4,
         monthly_price=$5, annual_price=$6, currency=$7, grace_period_days=$8,
         trial_days=$9, registration_enabled=$10, trials_enabled=$11,
         maintenance_mode=$12, updated_at=NOW()
       WHERE id=1 RETURNING *`,
      [
        String(input.platformName ?? current.platform_name).slice(0, 120),
        input.supportEmail ?? current.support_email,
        input.supportPhone ?? current.support_phone,
        input.companyAddress ?? current.company_address,
        monthly, annual, currency, Math.floor(grace), Math.floor(trial),
        input.registrationEnabled ?? current.registration_enabled,
        input.trialsEnabled ?? current.trials_enabled,
        input.maintenanceMode ?? current.maintenance_mode,
      ]
    );
    await AuditService.record({
      userId: platformUserId,
      actionType: 'PLATFORM_SETTINGS_UPDATED',
      payload: { monthly, annual, currency, grace, trial },
      context: 'PLATFORM',
    });
    return r.rows[0];
  }

  static async auditLogs(filters: { action?: string; tenantId?: string; limit?: number; offset?: number }) {
    return AuditService.listPlatform(filters);
  }
}
