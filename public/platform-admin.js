/* Platform administration console. */
(function () {
  'use strict';

  if (!window.OmniSession.requirePlatform()) return;

  var view = 'dashboard';
  var cache = { dashboard: null };

  function $(id) { return document.getElementById(id); }
  function h(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(value) { return Number(value) || 0; }
  function money(value, currency) {
    var cur = currency || 'BDT';
    try {
      return new Intl.NumberFormat('en-BD', { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(num(value));
    } catch (e) { return cur + ' ' + num(value).toFixed(2); }
  }
  function date(value) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d)) return '—';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
  }
  function when(value) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d)) return '—';
    return d.toLocaleString(undefined, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function pill(status) {
    var s = String(status || '').toUpperCase();
    var cls = ['ACTIVE', 'VERIFIED', 'PAID'].indexOf(s) >= 0 ? 'ok'
      : ['PENDING', 'TRIALING', 'PAST_DUE', 'DRAFT'].indexOf(s) >= 0 ? 'warn'
      : ['SUSPENDED', 'REJECTED', 'EXPIRED', 'CANCELLED'].indexOf(s) >= 0 ? 'bad'
      : 'mut';
    return '<span class="pill ' + cls + '">' + h(s || 'UNKNOWN') + '</span>';
  }
  function toast(message, kind) {
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = message;
    $('toasts').appendChild(el);
    setTimeout(function () { el.remove(); }, 4200);
  }
  function loading() { $('paView').innerHTML = '<div class="loading">Loading…</div>'; }
  function failed(message) {
    $('paView').innerHTML = '<div class="empty"><b>Unable to load this view.</b><br>' + h(message) + '<br><br><button class="btn" onclick="PA.go(\'' + view + '\')">Try again</button></div>';
  }
  async function api(path, options) {
    var res = await window.OmniSession.api(path, options);
    var data = await res.json().catch(function () { return {}; });
    if (res.status === 401) { window.OmniSession.clear(); location.href = '/login'; throw new Error('Session expired.'); }
    if (!res.ok) {
      var err = new Error(data.error || 'Request failed.');
      err.status = res.status;
      throw err;
    }
    return data;
  }
  function closeModal() { $('modal').classList.remove('on'); }
  function openModal(html) {
    $('mbox').innerHTML = '<button class="x" onclick="PA.closeModal()">✕</button>' + html;
    $('modal').classList.add('on');
  }
  function table(columns, rows, renderRow) {
    return '<div class="table-wrap"><table><thead><tr>' + columns.map(function (c) { return '<th>' + h(c) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + (rows.length ? rows.map(renderRow).join('') : '<tr><td colspan="' + columns.length + '" class="muted" style="text-align:center;padding:26px">No records found.</td></tr>') +
      '</tbody></table></div>';
  }

  function chart(rows, labelKey, valueKey, currency) {
    var max = Math.max.apply(null, rows.map(function (r) { return num(r[valueKey]); }).concat([1]));
    return '<div class="bars">' + rows.map(function (r) {
      return '<div title="' + h(r[labelKey]) + ': ' + money(r[valueKey], currency) + '"><b style="font-size:.66rem;color:var(--ink)">' +
        (num(r[valueKey]) ? Math.round(num(r[valueKey])) : '') + '</b><i style="height:' + Math.max(2, (num(r[valueKey]) / max) * 100) + '%"></i>' +
        h(r[labelKey]) + '</div>';
    }).join('') + '</div>';
  }

  var titles = {
    dashboard: 'Dashboard', tenants: 'Shops', subscriptions: 'Subscriptions', payments: 'Payments',
    analytics: 'Analytics', settings: 'Platform settings', 'audit-logs': 'Audit logs',
  };

  function go(target) {
    view = titles[target] ? target : 'dashboard';
    $('paTitle').textContent = titles[view];
    $('paCrumb').textContent = 'Platform / ' + titles[view];
    document.querySelectorAll('#paNav button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === view);
    });
    $('paSide').classList.remove('open');
    loading();
    var fn = window.PA['render_' + view.replace('-', '_')];
    if (fn) fn().catch(function (err) { failed(err.message); });
  }

  async function render_dashboard() {
    var d = await api('/platform/dashboard');
    cache.dashboard = d;
    var pending = d.pendingPayments || {};
    $('pendingDot').hidden = !num(pending.count);

    $('paView').innerHTML =
      '<div class="grid k4">' +
        '<div class="card kpi"><h3>Shops</h3><b>' + num(d.tenants.total) + '</b><small class="good">' + num(d.tenants.active) + ' active · ' + num(d.tenants.new_this_month) + ' new this month</small></div>' +
        '<div class="card kpi"><h3>Monthly recurring</h3><b>' + money(d.subscriptions.mrr, d.settings.currency) + '</b><small>' + num(d.subscriptions.active) + ' active · ' + num(d.subscriptions.trialing) + ' trialing</small></div>' +
        '<div class="card kpi"><h3>Verified revenue</h3><b>' + money(d.revenue.last_30d, d.settings.currency) + '</b><small>Last 30 days · ' + money(d.revenue.all_time, d.settings.currency) + ' all time</small></div>' +
        '<div class="card kpi"><h3>Pending payments</h3><b>' + num(pending.count) + '</b><small class="' + (num(pending.count) ? 'bad' : '') + '">' + money(pending.amount, d.settings.currency) + ' awaiting verification</small></div>' +
      '</div>' +
      '<div class="grid two" style="margin-top:14px">' +
        '<div class="card"><h3>New shops · last 6 months</h3>' + (d.signupsByMonth.length ? chart(d.signupsByMonth, 'month', 'count', d.settings.currency) : '<div class="muted">No signups yet.</div>') + '</div>' +
        '<div class="card"><h3>Verified revenue by month</h3>' + (d.revenueByMonth.length ? chart(d.revenueByMonth, 'month', 'revenue', d.settings.currency) : '<div class="muted">No verified payments yet.</div>') + '</div>' +
      '</div>' +
      '<div class="grid two" style="margin-top:14px">' +
        '<div class="card"><h3>Newest shops</h3>' + table(['Shop', 'Plan state', 'Branches', 'Created'], d.recentTenants, function (t) {
          return '<tr><td><b>' + h(t.name) + '</b><div class="muted" style="font-size:.75rem">' + h(t.owner_email || '') + '</div></td>' +
            '<td>' + pill(t.subscription_status) + '</td><td>' + num(t.branches) + '</td><td>' + date(t.created_at) + '</td></tr>';
        }) + '</div>' +
        '<div class="card"><h3>Latest payments</h3>' + table(['Shop', 'Amount', 'Status'], d.recentPayments, function (p) {
          return '<tr><td><b>' + h(p.tenant_name) + '</b><div class="muted mono">' + h(p.reference) + '</div></td>' +
            '<td>' + money(p.amount, p.currency) + '</td><td>' + pill(p.status) + '</td></tr>';
        }) + '</div>' +
      '</div>';
  }

  var tenantFilters = { search: '', status: 'ALL' };

  async function render_tenants() {
    var qs = '?status=' + encodeURIComponent(tenantFilters.status) + '&search=' + encodeURIComponent(tenantFilters.search) + '&limit=100';
    var d = await api('/platform/tenants' + qs);
    $('paView').innerHTML =
      '<div class="toolbar"><input id="tq" placeholder="Search shop, owner email or slug…" value="' + h(tenantFilters.search) + '">' +
        '<select id="ts" onchange="PA.filterTenants()"><option ' + (tenantFilters.status === 'ALL' ? 'selected' : '') + '>ALL</option>' +
          ['ACTIVE', 'SUSPENDED'].map(function (s) { return '<option ' + (tenantFilters.status === s ? 'selected' : '') + '>' + s + '</option>'; }).join('') + '</select>' +
        '<button class="btn pri" onclick="PA.filterTenants()">Search</button>' +
        '<span class="muted">' + num(d.total) + ' shop(s)</span></div>' +
      table(['Shop', 'Owner', 'Status', 'Branches', 'Staff', 'Products', 'Subscription', ''], d.tenants, function (t) {
        return '<tr><td><b>' + h(t.name) + '</b><div class="muted" style="font-size:.75rem">' + h(t.vertical || '') + ' · ' + date(t.created_at) + '</div></td>' +
          '<td>' + h(t.owner_name || '—') + '<div class="muted" style="font-size:.74rem">' + h(t.owner_email || '') + '</div></td>' +
          '<td>' + pill(t.status) + '</td><td>' + num(t.branches) + '</td><td>' + num(t.employees) + '</td><td>' + num(t.products) + '</td>' +
          '<td>' + (t.subscription ? pill(t.subscription.status) + '<div class="muted" style="font-size:.73rem">' + h(t.subscription.billing_interval || '') + '</div>' : '<span class="muted">None</span>') + '</td>' +
          '<td><button class="btn sm" onclick="PA.openTenant(\'' + h(t.id) + '\')">Manage</button></td></tr>';
      });
  }

  function filterTenants() {
    tenantFilters.search = $('tq') ? $('tq').value.trim() : '';
    tenantFilters.status = $('ts') ? $('ts').value : 'ALL';
    go('tenants');
  }

  async function openTenant(id) {
    openModal('<div class="loading">Loading shop…</div>');
    try {
      var d = await api('/platform/tenants/' + encodeURIComponent(id));
      var t = d.tenant;
      var sub = d.subscription;
      $('mbox').innerHTML = '<button class="x" onclick="PA.closeModal()">✕</button>' +
        '<h2>' + h(t.name) + '</h2><p class="sub">' + h(t.owner_name || 'No owner name') + ' · ' + h(t.owner_email || '') + ' · ' + pill(t.status) + '</p>' +
        '<div class="grid k3">' +
          '<div class="card kpi"><h3>Gross sales</h3><b>' + money(d.counts.gross_sales, sub ? sub.currency : 'BDT') + '</b><small>' + num(d.counts.orders) + ' orders</small></div>' +
          '<div class="card kpi"><h3>Catalogue</h3><b>' + num(d.counts.products) + '</b><small>' + num(d.counts.customers) + ' customers · ' + num(d.counts.suppliers) + ' suppliers</small></div>' +
          '<div class="card kpi"><h3>Subscription</h3><b>' + (sub ? money(sub.amount, sub.currency) : '—') + '</b><small>' + (sub ? pill(sub.status) + ' ' + h(sub.billing_interval || '') : 'No subscription') + '</small></div>' +
        '</div>' +
        '<div class="row2" style="margin-top:14px"><div><h3 style="margin-top:10px">Branches</h3>' +
          (d.branches.length ? d.branches.map(function (b) { return '<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eef1ec"><span>' + h(b.name) + '</span>' + pill(b.is_active ? 'ACTIVE' : 'SUSPENDED') + '</div>'; }).join('') : '<div class="muted">No branches.</div>') + '</div>' +
          '<div><h3 style="margin-top:10px">Team</h3>' +
          (d.employees.length ? d.employees.map(function (e) { return '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid #eef1ec"><span>' + h(e.full_name || e.email) + '<div class="muted" style="font-size:.72rem">' + h(e.role) + '</div></span>' + pill(e.membership_status) + '</div>'; }).join('') : '<div class="muted">No members.</div>') + '</div></div>' +
        '<h3 style="margin-top:16px">Recent payments</h3>' +
        table(['Date', 'Amount', 'Method', 'Reference', 'Status'], d.payments, function (p) {
          return '<tr><td>' + date(p.created_at) + '</td><td>' + money(p.amount, p.currency) + '</td><td>' + h(p.method) + '</td><td class="mono">' + h(p.reference) + '</td><td>' + pill(p.status) + '</td></tr>';
        }) +
        '<div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">' +
          (t.status === 'SUSPENDED'
            ? '<button class="btn pri" onclick="PA.setTenantStatus(\'' + h(t.id) + '\',\'ACTIVE\')">Reactivate shop</button>'
            : '<button class="btn bad" onclick="PA.suspendTenant(\'' + h(t.id) + '\')">Suspend shop</button>') +
          '<button class="btn" onclick="PA.closeModal()">Close</button></div>';
      $('modal').classList.add('on');
    } catch (err) {
      openModal('<h2>Could not load shop</h2><p class="muted">' + h(err.message) + '</p><button class="btn" onclick="PA.closeModal()">Close</button>');
    }
  }

  function suspendTenant(id) {
    var reason = prompt('Reason for suspending this shop (visible to the owner):');
    if (!reason || reason.trim().length < 4) return toast('A suspension reason of at least 4 characters is required.', 'bad');
    setTenantStatus(id, 'SUSPENDED', reason.trim());
  }
  async function setTenantStatus(id, status, reason) {
    try {
      await api('/platform/tenants/' + encodeURIComponent(id) + '/status', {
        method: 'PATCH', body: { status: status, reason: reason },
      });
      toast('Shop ' + status.toLowerCase() + '.', 'ok');
      closeModal();
      go(view === 'tenants' ? 'tenants' : 'dashboard');
    } catch (err) { toast(err.message, 'bad'); }
  }

  async function render_subscriptions() {
    var d = await api('/platform/subscriptions?limit=100');
    $('paView').innerHTML = table(['Shop', 'Status', 'Interval', 'Amount', 'Period end', 'Trial end', 'Source'], d.subscriptions, function (s) {
      return '<tr><td><b>' + h(s.tenant_name) + '</b></td><td>' + pill(s.status) + '</td><td>' + h(s.billing_interval || '—') + '</td>' +
        '<td>' + money(s.amount, s.currency) + '</td><td>' + date(s.current_period_end) + '</td><td>' + date(s.trial_ends_at) + '</td><td class="muted">' + h(s.source || '—') + '</td></tr>';
    });
  }

  var paymentStatus = 'PENDING';
  async function render_payments() {
    var d = await api('/platform/payments?status=' + encodeURIComponent(paymentStatus) + '&limit=100');
    $('paView').innerHTML =
      '<div class="toolbar"><select onchange="PA.filterPayments(this.value)">' +
        ['PENDING', 'VERIFIED', 'REJECTED', 'ALL'].map(function (s) { return '<option ' + (paymentStatus === s ? 'selected' : '') + '>' + s + '</option>'; }).join('') +
      '</select><span class="muted">Verify a reference only after confirming the money arrived in the platform account.</span></div>' +
      table(['Submitted', 'Shop', 'Amount', 'Interval', 'Method', 'Reference', 'Status', ''], d.payments, function (p) {
        return '<tr><td>' + when(p.created_at) + '</td><td><b>' + h(p.tenant_name) + '</b><div class="muted" style="font-size:.73rem">' + h(p.submitted_by_email || '') + '</div></td>' +
          '<td>' + money(p.amount, p.currency) + '</td><td>' + h(p.billing_interval || '—') + '</td><td>' + h(p.method) + '</td><td class="mono">' + h(p.reference) + '</td><td>' + pill(p.status) + '</td>' +
          '<td style="white-space:nowrap">' + (p.status === 'PENDING'
            ? '<button class="btn sm pri" onclick="PA.verifyPayment(\'' + h(p.id) + '\')">Verify</button> <button class="btn sm bad" onclick="PA.rejectPayment(\'' + h(p.id) + '\')">Reject</button>'
            : '<span class="muted">—</span>') + '</td></tr>';
      });
  }
  function filterPayments(status) { paymentStatus = status; go('payments'); }
  async function verifyPayment(id) {
    if (!confirm('Confirm that this payment reference has been received in the platform bank/wallet account? This activates the shop subscription.')) return;
    try {
      await api('/platform/payments/' + encodeURIComponent(id) + '/verify', { method: 'POST' });
      toast('Payment verified and subscription extended.', 'ok');
      go('payments');
    } catch (err) { toast(err.message, 'bad'); }
  }
  async function rejectPayment(id) {
    var reason = prompt('Rejection reason (shown to the shop owner):');
    if (!reason || reason.trim().length < 3) return toast('A rejection reason is required.', 'bad');
    try {
      await api('/platform/payments/' + encodeURIComponent(id) + '/reject', { method: 'POST', body: { reason: reason.trim() } });
      toast('Payment rejected.', 'ok');
      go('payments');
    } catch (err) { toast(err.message, 'bad'); }
  }

  async function render_analytics() {
    var d = await api('/platform/analytics');
    var settings = (cache.dashboard && cache.dashboard.settings) || { currency: 'BDT' };
    $('paView').innerHTML =
      '<div class="grid two">' +
        '<div class="card"><h3>Verified revenue by method</h3>' +
          (d.paymentMethods.length ? d.paymentMethods.map(function (m) {
            return '<div class="legend"><div><span>' + h(m.method) + ' · ' + num(m.count) + ' payment(s)</span><b>' + money(m.amount, settings.currency) + '</b></div></div>';
          }).join('') : '<div class="muted">No verified payments yet.</div>') + '</div>' +
        '<div class="card"><h3>Active billing intervals</h3>' +
          (d.billingIntervals.length ? d.billingIntervals.map(function (b) {
            return '<div class="legend"><div><span>' + h(b.billing_interval) + '</span><b>' + num(b.count) + ' shop(s)</b></div></div>';
          }).join('') : '<div class="muted">No active subscriptions.</div>') + '</div>' +
      '</div>' +
      '<div class="card" style="margin-top:14px"><h3>Shop growth & verified revenue · 6 months</h3>' + chart(d.growth, 'month', 'revenue', settings.currency) + '</div>' +
      '<div class="card" style="margin-top:14px"><h3>Top shops by completed sales</h3>' +
        table(['Shop', 'Orders', 'Completed sales'], d.topTenants, function (t) {
          return '<tr><td><b>' + h(t.name) + '</b></td><td>' + num(t.orders) + '</td><td>' + money(t.sales, settings.currency) + '</td></tr>';
        }) + '</div>';
  }

  async function render_settings() {
    var s = await api('/platform/settings');
    $('paView').innerHTML =
      '<form class="card" id="settingsForm" onsubmit="PA.saveSettings(event)" style="max-width:820px">' +
        '<h3 style="font-size:1rem;text-transform:none;letter-spacing:0;color:var(--ink)">Platform identity & pricing</h3>' +
        '<p class="muted" style="font-size:.84rem">These values are read from the database by the public site, registration and billing. Changing them does not alter existing verified payments.</p>' +
        '<div class="row2"><div class="field"><label>Platform name</label><input name="platformName" value="' + h(s.platform_name) + '" required></div>' +
        '<div class="field"><label>Support email</label><input name="supportEmail" type="email" value="' + h(s.support_email || '') + '"></div></div>' +
        '<div class="row2"><div class="field"><label>Support phone</label><input name="supportPhone" value="' + h(s.support_phone || '') + '"></div>' +
        '<div class="field"><label>Company address</label><input name="companyAddress" value="' + h(s.company_address || '') + '"></div></div>' +
        '<div class="row2"><div class="field"><label>Monthly price</label><input name="monthlyPrice" type="number" step="0.01" min="0" value="' + h(s.monthly_price) + '" required></div>' +
        '<div class="field"><label>Annual price</label><input name="annualPrice" type="number" step="0.01" min="0" value="' + h(s.annual_price) + '" required></div></div>' +
        '<div class="row2"><div class="field"><label>Currency (ISO)</label><input name="currency" maxlength="3" value="' + h(s.currency) + '" required></div>' +
        '<div class="field"><label>Trial days</label><input name="trialDays" type="number" min="0" value="' + h(s.trial_days) + '"></div></div>' +
        '<div class="field"><label>Grace period (days after period end)</label><input name="gracePeriodDays" type="number" min="0" value="' + h(s.grace_period_days) + '"></div>' +
        '<label class="switch"><input type="checkbox" name="registrationEnabled" ' + (s.registration_enabled ? 'checked' : '') + '> Public registration open</label>' +
        '<label class="switch"><input type="checkbox" name="trialsEnabled" ' + (s.trials_enabled ? 'checked' : '') + '> Free trials enabled</label>' +
        '<label class="switch"><input type="checkbox" name="maintenanceMode" ' + (s.maintenance_mode ? 'checked' : '') + '> Maintenance mode</label>' +
        '<div style="margin-top:16px"><button class="btn pri" type="submit">Save settings</button></div>' +
        '<div id="settingsMsg" class="muted" style="margin-top:10px"></div>' +
      '</form>';
  }
  async function saveSettings(event) {
    event.preventDefault();
    var f = event.target;
    var body = {
      platformName: f.platformName.value.trim(),
      supportEmail: f.supportEmail.value.trim(),
      supportPhone: f.supportPhone.value.trim(),
      companyAddress: f.companyAddress.value.trim(),
      monthlyPrice: Number(f.monthlyPrice.value),
      annualPrice: Number(f.annualPrice.value),
      currency: f.currency.value.trim().toUpperCase(),
      trialDays: Number(f.trialDays.value),
      gracePeriodDays: Number(f.gracePeriodDays.value),
      registrationEnabled: f.registrationEnabled.checked,
      trialsEnabled: f.trialsEnabled.checked,
      maintenanceMode: f.maintenanceMode.checked,
    };
    try {
      await api('/platform/settings', { method: 'PUT', body: body });
      cache.dashboard = null;
      $('settingsMsg').textContent = 'Saved. Public pricing and registration now use these values.';
      $('settingsMsg').style.color = 'var(--green)';
      toast('Platform settings saved.', 'ok');
    } catch (err) {
      $('settingsMsg').textContent = err.message;
      $('settingsMsg').style.color = 'var(--bad)';
    }
  }

  async function render_audit_logs() {
    var d = await api('/platform/audit-logs?limit=200');
    $('paView').innerHTML =
      '<div class="toolbar"><input id="aq" placeholder="Filter by action (e.g. PAYMENT, TENANT, SALE)…" onkeydown="if(event.key===\'Enter\')PA.filterAudit()">' +
        '<button class="btn" onclick="PA.filterAudit()">Filter</button><span class="muted">Newest 200 entries</span></div>' +
      table(['Time', 'Action', 'Shop', 'Actor', 'Context', 'Details'], d.logs, function (l) {
        var details = l.payload_snapshot_json ? JSON.stringify(l.payload_snapshot_json) : '';
        return '<tr><td style="white-space:nowrap">' + when(l.timestamp) + '</td><td><b>' + h(l.action_type) + '</b></td>' +
          '<td>' + h(l.tenant_name || '—') + '</td><td>' + h(l.actor_email || '—') + '</td><td>' + pill(l.context || '') + '</td>' +
          '<td class="mono" title="' + h(details) + '">' + h(details.length > 70 ? details.slice(0, 70) + '…' : details) + '</td></tr>';
      });
  }
  function filterAudit() {
    var q = $('aq') ? $('aq').value.trim() : '';
    var path = '/platform/audit-logs?limit=200' + (q ? '&action=' + encodeURIComponent(q) : '');
    $('paView').innerHTML = '<div class="loading">Filtering…</div>';
    api(path).then(function (d) {
      $('paView').innerHTML =
        '<div class="toolbar"><input id="aq" value="' + h(q) + '" placeholder="Filter by action…" onkeydown="if(event.key===\'Enter\')PA.filterAudit()"><button class="btn" onclick="PA.filterAudit()">Filter</button></div>' +
        table(['Time', 'Action', 'Shop', 'Actor', 'Context', 'Details'], d.logs, function (l) {
          var details = l.payload_snapshot_json ? JSON.stringify(l.payload_snapshot_json) : '';
          return '<tr><td style="white-space:nowrap">' + when(l.timestamp) + '</td><td><b>' + h(l.action_type) + '</b></td><td>' + h(l.tenant_name || '—') + '</td><td>' + h(l.actor_email || '—') + '</td><td>' + pill(l.context || '') + '</td><td class="mono">' + h(details.slice(0, 70)) + '</td></tr>';
        });
    }).catch(function (err) { failed(err.message); });
  }

  async function switchContext(tenantId) {
    try {
      await window.OmniSession.switchContext(tenantId);
      location.href = '/app';
    } catch (err) { toast(err.message, 'bad'); }
  }

  function boot() {
    var user = window.OmniSession.user() || {};
    $('userName').textContent = user.name || 'Administrator';
    $('userEmail').textContent = user.email || '';
    $('userAv').textContent = (user.name || user.email || 'A').charAt(0).toUpperCase();
    var tenants = window.OmniSession.contexts().filter(function (c) { return c.type === 'TENANT'; });
    if (tenants.length) {
      $('ctxWrap').hidden = false;
      $('ctxSelect').innerHTML = '<option value="">Platform console</option>' + tenants.map(function (c) {
        return '<option value="' + h(c.tenantId) + '">' + h(c.tenantName || 'Shop') + '</option>';
      }).join('');
    }
    go('dashboard');
  }

  window.PA = {
    go: go, closeModal: closeModal, openTenant: openTenant, suspendTenant: suspendTenant,
    setTenantStatus: setTenantStatus, filterTenants: filterTenants, filterPayments: filterPayments,
    verifyPayment: verifyPayment, rejectPayment: rejectPayment, saveSettings: saveSettings,
    filterAudit: filterAudit, switchContext: switchContext,
    render_dashboard: render_dashboard, render_tenants: render_tenants,
    render_subscriptions: render_subscriptions, render_payments: render_payments,
    render_analytics: render_analytics, render_settings: render_settings,
    render_audit_logs: render_audit_logs,
  };

  boot();
})();
