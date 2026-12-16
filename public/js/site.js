/* Public marketing site + account entry points. */
(function () {
  'use strict';

  var API = '/api/v1';
  var state = { plan: null, interval: 'MONTHLY' };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(amount, currency) {
    var cur = currency || (state.plan && state.plan.currency) || 'BDT';
    try {
      return new Intl.NumberFormat('en-BD', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(Number(amount) || 0);
    } catch (e) {
      return cur + ' ' + Number(amount || 0).toLocaleString();
    }
  }
  function toast(message, bad) {
    var el = document.getElementById('toast');
    el.textContent = message;
    el.className = 'toast on' + (bad ? ' bad' : '');
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { el.className = 'toast'; }, 3800);
  }
  function note(message, kind) {
    return '<div class="note ' + (kind || 'info') + '">' + esc(message) + '</div>';
  }
  async function api(path, options) {
    var opts = Object.assign({}, options || {});
    opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (opts.body && typeof opts.body !== 'string') opts.body = JSON.stringify(opts.body);
    var res = await fetch(API + path, opts);
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var err = new Error(data.error || 'Something went wrong.');
      err.status = res.status;
      err.code = data.code;
      throw err;
    }
    return data;
  }

  function trialCopy() {
    var plan = state.plan;
    if (!plan) return 'Start your shop in minutes.';
    if (plan.trialsEnabled && plan.trialDays > 0) return plan.trialDays + '-day free trial. No card required.';
    return 'Create your shop and submit a payment reference for activation.';
  }

  var I = {
    pos: '⌨', stock: '▦', branch: '⌂', chart: '◔', users: '☺', bill: '৳', shield: '◆', sync: '⟳', barcode: '║', report: '▤'
  };

  function featureCard(icon, title, body) {
    return '<article class="card"><div class="ico">' + icon + '</div><h3>' + esc(title) + '</h3><p>' + esc(body) + '</p></article>';
  }

  function pricingCard() {
    var plan = state.plan;
    if (!plan) return '<div class="card"><p>Loading current pricing…</p></div>';
    var monthly = plan.monthlyPrice;
    var annual = plan.annualPrice;
    var isAnnual = state.interval === 'ANNUAL';
    return '<div class="price-card">' +
      '<span class="trial">' + (plan.trialsEnabled && plan.trialDays ? plan.trialDays + '-day trial' : 'Single plan') + '</span>' +
      '<span class="badge">' + esc(plan.platformName) + ' Retail</span>' +
      '<div class="price">' + money(isAnnual ? annual : monthly, plan.currency) +
      '<small> / ' + (isAnnual ? 'year' : 'month') + '</small></div>' +
      '<div class="bill-toggle">' +
        '<button class="' + (!isAnnual ? 'on' : '') + '" onclick="Site.setInterval(\'MONTHLY\')">Monthly</button>' +
        '<button class="' + (isAnnual ? 'on' : '') + '" onclick="Site.setInterval(\'ANNUAL\')">Annual</button>' +
      '</div>' +
      '<p class="price-note">' + (isAnnual
        ? 'Billed once a year. Equivalent to ' + money(Math.round(annual / 12), plan.currency) + ' per month.'
        : 'Billed monthly. Switch to annual and pay ' + money(annual, plan.currency) + ' once.') + '</p>' +
      '<ul class="checklist">' +
        '<li>Unlimited products, barcodes and branches</li>' +
        '<li>POS, inventory, purchasing, CRM and reports</li>' +
        '<li>All employee accounts included in the shop subscription</li>' +
        '<li>Role-based access and tenant-isolated data</li>' +
        '<li>Offline sales queue with safe retry</li>' +
      '</ul>' +
      '<a class="primary" href="/register?interval=' + (isAnnual ? 'ANNUAL' : 'MONTHLY') + '" style="width:100%">' +
        (plan.trialsEnabled && plan.trialDays ? 'Start ' + plan.trialDays + '-day free trial' : 'Create your shop') + '</a>' +
      '<p class="price-note">' + (plan.trialsEnabled ? 'No card required to start.' : 'Payment reference is verified by an administrator.') +
      ' Prices in ' + esc(plan.currency) + '.</p>' +
    '</div>';
  }

  var PAGES = {
    '/': function () {
      return '<section class="wrap hero">' +
        '<div><span class="eyebrow">Multi-tenant retail platform</span>' +
        '<h1>Run every shop, every branch, from one secure POS.</h1>' +
        '<p class="lead">OmniRetail brings barcode checkout, multi-branch stock, purchasing, customer loyalty and live reporting together — with strict separation between every business on the platform.</p>' +
        '<div class="hero-actions"><a class="primary" href="/register">Create your shop</a><a class="ghost" href="/how-it-works">See how it works</a></div>' +
        '<p class="muted" style="font-size:.88rem">' + esc(trialCopy()) + '</p>' +
        '<div class="trust"><span><b>One</b> subscription per shop</span><span><b>Any</b> number of employees</span><span><b>Secure</b> tenant isolation</span></div></div>' +
        '<div class="mock" aria-hidden="true"><div class="mock-bar"><i></i><i></i><i></i></div>' +
          '<h4>Live revenue · today</h4><div class="big" id="mockRevenue">' + money(0) + '</div>' +
          '<div class="mock-grid">' +
            '<div class="mock-card"><span>Orders</span><b>—</b></div>' +
            '<div class="mock-card"><span>Avg. basket</span><b>—</b></div>' +
            '<div class="mock-card"><span>Branches</span><b>Multi</b></div>' +
            '<div class="mock-card"><span>Stock alerts</span><b>Live</b></div>' +
          '</div><div class="spark">' + [32, 55, 41, 68, 52, 80, 62].map(function (h) { return '<i style="height:' + h + '%"></i>'; }).join('') + '</div>' +
        '</div></section>' +
        '<section class="band alt"><div class="wrap"><div class="sec-head center"><h2>Everything the shop floor needs</h2><p>Built for single-store retailers and multi-branch operators alike, without bolting together five different systems.</p></div>' +
        '<div class="cards">' +
          featureCard(I.pos, 'Fast, safe checkout', 'Barcode scanning, serial/IMEI capture, split tender support and server-verified pricing on every sale.') +
          featureCard(I.stock, 'Multi-branch inventory', 'Per-branch stock levels, restocking, transfers and a complete movement history for every item.') +
          featureCard(I.barcode, 'Barcodes built in', 'Generate, assign, validate and print internal or manufacturer barcodes without another subscription.') +
          featureCard(I.bill, 'Purchasing & suppliers', 'Raise purchase orders, receive stock and keep supplier records in one ledger.') +
          featureCard(I.users, 'People & permissions', 'Invite owners, managers, cashiers and inventory clerks with granular server-enforced permissions.') +
          featureCard(I.report, 'Reports that match the books', 'Daily sales, payment mixes, top products, staff performance and end-of-day Z-reports from the database.') +
        '</div></div></section>' +
        '<section class="band"><div class="wrap split"><div><span class="eyebrow">Built to be trusted</span><h2>Security is part of the sale.</h2>' +
          '<p class="muted">Prices, discounts, tax and stock are recalculated on the server. The browser can suggest a sale — it can never decide what it costs.</p>' +
          '<ul class="checklist"><li>Shop data is filtered by tenant on every query</li><li>Role permissions enforced by the API, not just the menu</li><li>Manager approval tokens for high discounts</li><li>Full audit trail of sales, stock and billing changes</li><li>Offline queue only clears after the server confirms</li></ul></div>' +
          '<div class="cards" style="grid-template-columns:1fr 1fr">' +
            featureCard(I.shield, 'Tenant isolation', 'One login, many contexts. Sessions are scoped to a single shop or the platform.') +
            featureCard(I.sync, 'Offline tolerant', 'Sales queue locally when the connection drops and sync with idempotency keys when it returns.') +
            featureCard(I.chart, 'Live dashboards', 'Dashboards update over WebSocket and fall back to polling — figures always come from REST.') +
            featureCard(I.branch, 'Growth ready', 'Add branches, staff and product lines without changing plans or databases.') +
          '</div></div></section>' +
        '<section class="band alt"><div class="wrap"><div class="sec-head center"><h2>Simple, transparent pricing</h2><p>One plan for the whole shop. Every employee account is included.</p></div><div class="price-wrap" style="justify-content:center">' +
          '<div class="sec-head" style="max-width:520px"><h3>What is included</h3><ul class="checklist"><li>Unlimited POS terminals and staff accounts</li><li>Unlimited products, barcodes and branches</li><li>Inventory, purchasing, suppliers and promotions</li><li>Customers, loyalty points and wallet credits</li><li>Reports, audit logs and billing history</li><li>Offline sales with retry protection</li></ul></div>' +
          pricingCard() + '</div></div></section>' +
        '<div class="wrap"><div class="cta"><div><h2>Open your shop today.</h2><p>' + esc(trialCopy()) + '</p></div><a class="primary" href="/register">Get started</a></div></div>';
    },

    '/features': function () {
      var groups = [
        ['Checkout & sales', [[I.pos, 'Server-authoritative POS', 'The browser sends product IDs and quantities only. Prices, discounts, tax and totals are computed in a database transaction.'], [I.barcode, 'Barcode & serial capture', 'Scan internal or manufacturer barcodes; serialised products require an IMEI/serial number before checkout.'], [I.bill, 'Payments & receipts', 'Cash, card, wallet and gift-card tenders with printed or on-screen receipts and a tested end-of-day report.']]],
        ['Stock & purchasing', [[I.stock, 'Per-branch stock', 'Inventory levels and reorder thresholds per branch, with movement history for sales, restocks and returns.'], [I.bill, 'Purchase orders', 'Create POs against suppliers, receive them into a branch and post the stock movement automatically.'], [I.report, 'Stock visibility', 'Low-stock alerts, branch stock lookup and cross-branch availability from the POS.']]],
        ['People & control', [[I.users, 'Granular roles', 'Owner, manager, cashier and inventory clerk roles with additional per-membership permissions.'], [I.shield, 'Manager approvals', 'Discounts above the configured limit require a short-lived, signed approval token from a manager PIN.'], [I.report, 'Audit logs', 'Every sensitive action records who did it, in which shop, and what changed.']]]
      ];
      return '<section class="wrap page-hero"><h1>Features</h1><p>A complete retail operating system: checkout, stock, purchasing, customers, staff and financial reporting.</p></section>' +
        groups.map(function (g) {
          return '<section class="band"><div class="wrap"><div class="sec-head"><h2>' + esc(g[0]) + '</h2></div><div class="cards">' +
            g[1].map(function (c) { return featureCard(c[0], c[1], c[2]); }).join('') + '</div></div></section>';
        }).join('');
    },

    '/how-it-works': function () {
      var steps = [
        ['Create your shop', 'Register with your business name, owner email and password. You become the owner of a dedicated, isolated tenant.'],
        ['Add branches and staff', 'Name your first branch, invite managers, cashiers and inventory clerks, and set their branch assignments.'],
        ['Load your catalogue', 'Add products with cost, price, category and stock. OmniRetail can generate internal barcodes for you.'],
        ['Start selling', 'Open the POS, scan or search, take payment and print a receipt. Stock, loyalty and dashboards update immediately.'],
        ['Watch the numbers', 'Review daily sales, payment methods, top products and low-stock alerts — or export an end-of-day report.']
      ];
      return '<section class="wrap page-hero"><h1>How it works</h1><p>From first login to the first receipt in under an hour.</p></section>' +
        '<div class="wrap split" style="padding-bottom:50px"><div class="steps">' +
        steps.map(function (s, i) { return '<div class="step"><div><h3>' + esc(s[0]) + '</h3><p>' + esc(s[1]) + '</p></div></div>'; }).join('') +
        '</div><div class="card"><h3>Designed for real shop floors</h3><ul class="checklist">' +
          '<li>Keyboard-first POS with barcode scanner support</li><li>Terminal-friendly receipts and label printing</li><li>Park and recall sales during busy periods</li><li>Works on a laptop, desktop or touch screen</li><li>Offline queue keeps selling during outages</li></ul>' +
          '<a class="primary" href="/register" style="margin-top:8px">Create your shop</a></div></div>';
    },

    '/pricing': function () {
      return '<section class="wrap page-hero"><h1>Pricing</h1><p>One plan. Every branch, every employee, every module. Choose monthly or annual billing.</p></section>' +
        '<div class="wrap price-wrap" style="padding-bottom:20px">' +
        '<div><div class="card" style="padding:28px"><h2>All modules included</h2><p class="muted">There are no per-terminal or per-employee charges.</p><ul class="checklist">' +
          '<li>Point of sale and receipts</li><li>Products, barcodes and labels</li><li>Inventory and stock movements</li><li>Purchasing and suppliers</li><li>Customers, loyalty and wallets</li><li>Employees and permissions</li><li>Reports, audit logs and billing history</li><li>Offline queue with safe retry</li></ul></div>' +
          '<div class="card mt24"><h3>How activation works</h3><p>Submit a payment reference from your bank transfer or mobile wallet. A platform administrator verifies it and activates the subscription. OmniRetail never marks a payment successful without confirmation.</p></div></div>' +
        pricingCard() + '</div>' +
        '<section class="band alt"><div class="wrap"><div class="sec-head center"><h2>Questions</h2></div><div class="faq">' +
          '<details><summary>Does one subscription cover my employees?</summary><p>Yes. Every employee account inside a shop is covered by that shop\'s subscription.</p></details>' +
          '<details><summary>Can I change plan interval later?</summary><p>Yes. Choose monthly or annual when submitting your next payment; the verified payment sets the billing period.</p></details>' +
          '<details><summary>What happens if my subscription lapses?</summary><p>Your data stays safe. Business screens pause after the configured grace period until billing is settled; billing and account screens remain available.</p></details>' +
          '<details><summary>Which payment methods are supported?</summary><p>Manual bank/mobile-wallet references are supported now. Card and wallet gateways are enabled only when merchant credentials are configured — no simulated success is ever shown.</p></details>' +
          '</div></div></section>';
    },

    '/about': function () {
      return '<section class="wrap page-hero"><h1>About OmniRetail</h1><p>We build software for the realities of retail: busy counters, multiple branches, tight margins and staff who need tools that get out of the way.</p></section>' +
        '<div class="wrap prose"><h2>Why we exist</h2><p>Many shops run on a patchwork of spreadsheets, chat messages and disconnected tills. OmniRetail replaces that with one system where a sale immediately updates stock, loyalty and the day\'s numbers — and where every business\'s data stays private.</p>' +
        '<h2>What we believe</h2><ul><li><b>Accuracy over optimism.</b> Financial values are calculated on the server and recorded in the database.</li><li><b>No fake success.</b> Payments are verified by a human before access is extended.</li><li><b>Security by default.</b> Tenant isolation, hashed passwords, rotated sessions and audited actions.</li><li><b>Respect for existing work.</b> Real catalogues, real stock and real sales are never discarded during upgrades.</li></ul>' +
        '<h2>Where we are going</h2><p>The platform is designed to add payment gateways, deeper analytics and more retail verticals without changing the core promise: one secure place to run the shop.</p></div>';
    },

    '/contact': function () {
      return '<section class="wrap page-hero"><h1>Contact us</h1><p>Questions about pricing, migration or a multi-branch rollout? Send us a message.</p></section>' +
        '<div class="wrap contact-grid"><div><h2>Talk to the team</h2><p class="muted">We reply during business hours. For account-specific issues, include your shop name and owner email so we can find you faster.</p>' +
        '<div class="contact-info"><div><b>Sales & onboarding</b>sales@omniretail.example</div><div><b>Support</b>support@omniretail.example</div><div><b>Billing</b>billing@omniretail.example</div><div><b>Security</b>security@omniretail.example</div></div>' +
        '<p class="muted mt24" style="font-size:.82rem">Contact addresses are configured per deployment. In production, replace them with your verified domain mailboxes.</p></div>' +
        '<form class="form-card" id="contactForm" novalidate><h2>Send a message</h2><p class="sub">Tell us about your shop.</p><div id="contactMsg"></div>' +
          '<div class="row2"><div class="field"><label for="cName">Your name</label><input id="cName" name="name" required autocomplete="name"></div><div class="field"><label for="cCompany">Company</label><input id="cCompany" name="company" autocomplete="organization"></div></div>' +
          '<div class="field"><label for="cEmail">Email</label><input id="cEmail" name="email" type="email" required autocomplete="email"></div>' +
          '<div class="field"><label for="cMessage">Message</label><textarea id="cMessage" name="message" required placeholder="How many branches do you run? What are you using today?"></textarea></div>' +
          '<button class="primary" type="submit">Send message</button></form></div>';
    },

    '/privacy': function () {
      return '<section class="wrap page-hero"><h1>Privacy policy</h1><p>Last updated: 14 December 2026</p></section><div class="wrap prose">' +
        '<h2>1. Data we collect</h2><p>Account details (name, email, phone), shop configuration, product and inventory records, sales and payment references, employee role information, and technical logs needed to operate and secure the service.</p>' +
        '<h2>2. How data is used</h2><p>To provide the point-of-sale service, authenticate users, calculate taxes and totals, generate reports, verify subscription payments and protect against fraud or abuse.</p>' +
        '<h2>3. Tenant separation</h2><p>Each shop\'s operational data is associated with a tenant identifier. Application queries are scoped to the authenticated tenant, and platform staff access is limited to administrative functions and audited actions.</p>' +
        '<h2>4. Payments</h2><p>Subscription payments are recorded as references and verified by an administrator. We do not store full card numbers. If a payment gateway is enabled, card data is handled by that provider.</p>' +
        '<h2>5. Retention</h2><p>Sales, inventory and audit records are retained for as long as the shop account is active and for the period required for accounting and dispute resolution. Backups are retained according to the deployment\'s backup policy.</p>' +
        '<h2>6. Your choices</h2><p>You may request access, correction or deletion of personal data by contacting the shop owner or our support team. Deleting a user account does not delete historical financial records required for accounting.</p>' +
        '<h2>7. Contact</h2><p>Privacy questions: privacy@omniretail.example. Replace this address with the operator\'s verified contact in production.</p></div>';
    },

    '/terms': function () {
      return '<section class="wrap page-hero"><h1>Terms of service</h1><p>Last updated: 14 December 2026</p></section><div class="wrap prose">' +
        '<h2>1. Service</h2><p>OmniRetail provides a hosted retail point-of-sale and back-office platform. Access is granted per shop subscription and is subject to these terms.</p>' +
        '<h2>2. Accounts</h2><p>The person who registers a shop becomes its tenant owner and is responsible for the accuracy of business information, for staff accounts they create, and for keeping credentials secure.</p>' +
        '<h2>3. Subscriptions</h2><p>One subscription covers one shop and its employee accounts. Fees, billing intervals, trial periods and grace periods are shown in the application and may be configured by the platform operator. Access may pause when a subscription is not active.</p>' +
        '<h2>4. Payments</h2><p>Manual payment references are verified before a subscription is extended. Submitting a false reference is a breach of these terms. Gateway payments are processed by the relevant provider.</p>' +
        '<h2>5. Acceptable use</h2><p>You may not attempt to access another shop\'s data, bypass permissions, interfere with the service, or use it for unlawful trade. We may suspend accounts involved in abuse, fraud or non-payment.</p>' +
        '<h2>6. Data and backups</h2><p>You retain ownership of your business data. We maintain backups for disaster recovery but do not guarantee recovery of data deleted by users. Export important records regularly.</p>' +
        '<h2>7. Availability</h2><p>We work to keep the service available, but uninterrupted access is not guaranteed. Offline sale queuing is provided to reduce the impact of short outages.</p>' +
        '<h2>8. Liability</h2><p>To the extent permitted by law, the operator is not liable for indirect losses arising from misuse, inaccurate data entered by users, or payment references that cannot be verified.</p>' +
        '<h2>9. Contact</h2><p>Legal questions: legal@omniretail.example. Replace this address with the operator\'s verified contact in production.</p></div>';
    },

    '/login': function () {
      var role = new URLSearchParams(location.search).get('role') || 'owner';
      var isStaff = role === 'staff';
      return '<div class="wrap auth-wrap"><div class="auth-side"><span class="eyebrow">Welcome back</span><h1>Sign in to your shop or the platform console.</h1><p class="muted">Choose how you want to sign in. Staff accounts (cashier/manager/inventory) must be approved by the shop owner before access is granted.</p><ul><li>Owner/admin sign-in uses your account email and password</li><li>Cashier/manager sign-in uses the same account after owner approval</li><li>Sessions are scoped to one context and rate limited</li></ul></div>' +
        '<form class="form-card" id="loginForm" novalidate><h2>Sign in</h2><p class="sub">Use the email and password for your account.</p><div id="loginMsg"></div>' +
        '<div class="field"><label for="lRole">Sign in as</label><select id="lRole">' +
          '<option value="owner"' + (!isStaff?' selected':'') + '>Shop owner / admin</option>' +
          '<option value="staff"' + (isStaff?' selected':'') + '>Cashier / Manager / Staff</option>' +
        '</select><div class="hint" id="lRoleHint">' + (isStaff ? 'Staff accounts need shop owner approval after joining with a Shop ID.' : 'Owners and platform admins sign in here.') + '</div></div>' +
        '<div class="field"><label for="lEmail">Email</label><input id="lEmail" type="email" autocomplete="username" required></div>' +
        '<div class="field"><label for="lPassword">Password</label><input id="lPassword" type="password" autocomplete="current-password" required></div>' +
        '<button class="primary" type="submit">Sign in</button>' +
        '<p class="form-foot"><a href="/forgot-password">Forgot your password?</a></p>' +
        '<p class="form-foot">New shop owner? <a href="/register">Create a shop</a></p>' +
        '<p class="form-foot">Cashier/manager joining a shop? <a href="/join">Create staff account with Shop ID</a></p></form></div>';
    },

    '/join': function () {
      var params = new URLSearchParams(location.search);
      var code = params.get('code') || '';
      var role = params.get('role') || 'CASHIER';
      return '<div class="wrap auth-wrap"><div class="auth-side"><span class="eyebrow">Join a shop</span><h1>Create a staff account with your shop\'s unique ID.</h1><p class="muted">Cashiers, managers, and inventory clerks can create an account, but they cannot access the shop until the owner approves the request inside the app.</p><ul><li>Ask the shop owner for the Shop ID (shown in Shop Settings)</li><li>Create your account with your name, email, password, and role</li><li>Owner approves you in Employees &gt; Pending requests</li><li>After approval, sign in as Cashier / Manager / Staff</li></ul></div>' +
        '<form class="form-card" id="joinForm" novalidate><h2>Staff account request</h2><p class="sub">Your access will stay pending until the shop owner approves it.</p><div id="joinMsg"></div>' +
        '<div class="field"><label for="jShopCode">Shop ID *</label><input id="jShopCode" required placeholder="e.g. SHOP-1A2B3C4D" value="' + esc(code) + '" autocomplete="off"><div class="hint">This is the unique ID of the shop you want to join.</div></div>' +
        '<div class="field"><label for="jName">Full name</label><input id="jName" required autocomplete="name"></div>' +
        '<div class="row2"><div class="field"><label for="jEmail">Email</label><input id="jEmail" type="email" required autocomplete="email"></div><div class="field"><label for="jRole">Role</label><select id="jRole"><option value="CASHIER"' + (role==='CASHIER'?' selected':'') + '>Cashier</option><option value="STORE_MANAGER"' + (role==='STORE_MANAGER'?' selected':'') + '>Store manager</option><option value="INVENTORY_CLERK"' + (role==='INVENTORY_CLERK'?' selected':'') + '>Inventory clerk</option></select></div></div>' +
        '<div class="field"><label for="jPassword">Password</label><input id="jPassword" type="password" required autocomplete="new-password"><div class="hint">At least 10 characters with upper and lower case, a number and a symbol.</div></div>' +
        '<div class="field"><label for="jPassword2">Confirm password</label><input id="jPassword2" type="password" required autocomplete="new-password"></div>' +
        '<button class="primary" type="submit">Request access</button>' +
        '<p class="form-foot">Already approved? <a href="/login?role=staff">Sign in as staff</a></p>' +
        '<p class="form-foot">Shop owner? <a href="/register">Create a shop</a> or <a href="/login">sign in</a></p></form></div>';
    },

    '/register': function () {
      var params = new URLSearchParams(location.search);
      var interval = params.get('interval') === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
      return '<div class="wrap auth-wrap"><div class="auth-side"><span class="eyebrow">Get started</span><h1>Create your shop on OmniRetail.</h1><p class="muted">' + esc(trialCopy()) + '</p><ul><li>A dedicated, isolated shop tenant</li><li>Your first branch created automatically</li><li>Owner account with full shop permissions</li><li>Billing starts on your chosen interval</li></ul></div>' +
        '<form class="form-card" id="registerForm" novalidate><h2>Create your shop</h2><p class="sub">You will be the owner of this business.</p><div id="registerMsg"></div>' +
        '<div class="field"><label for="rShop">Shop name</label><input id="rShop" required autocomplete="organization" placeholder="e.g. Meghna Mart"></div>' +
        '<div class="field"><label for="rName">Owner full name</label><input id="rName" required autocomplete="name"></div>' +
        '<div class="row2"><div class="field"><label for="rEmail">Email</label><input id="rEmail" type="email" required autocomplete="email"></div><div class="field"><label for="rPhone">Phone</label><input id="rPhone" autocomplete="tel"></div></div>' +
        '<div class="field"><label for="rVertical">Business type</label><select id="rVertical"><option value="GENERAL">General retail</option><option value="GROCERY">Grocery / supermarket</option><option value="ELECTRONICS">Electronics</option><option value="FASHION">Fashion / apparel</option><option value="PHARMACY">Pharmacy</option><option value="RESTAURANT">Restaurant / café</option></select></div>' +
        '<div class="field"><label for="rInterval">Billing interval</label><select id="rInterval"><option value="MONTHLY" ' + (interval === 'MONTHLY' ? 'selected' : '') + '>Monthly</option><option value="ANNUAL" ' + (interval === 'ANNUAL' ? 'selected' : '') + '>Annual</option></select><div class="hint">' + (state.plan && state.plan.trialsEnabled ? 'A trial starts immediately if trials are enabled.' : 'You will submit a payment reference after registration.') + '</div></div>' +
        '<div class="field"><label for="rPassword">Password</label><input id="rPassword" type="password" required autocomplete="new-password"><div class="hint">At least 10 characters with upper and lower case, a number and a symbol.</div></div>' +
        '<div class="field"><label for="rPassword2">Confirm password</label><input id="rPassword2" type="password" required autocomplete="new-password"></div>' +
        '<button class="primary" type="submit">Create shop</button><p class="form-foot">Already registered? <a href="/login">Sign in</a></p></form></div>';
    },

    '/forgot-password': function () {
      return '<div class="wrap auth-wrap"><div class="auth-side"><span class="eyebrow">Account recovery</span><h1>Reset your password.</h1><p class="muted">Enter the email on your account. If it exists, a reset link is generated.</p><ul><li>Reset links expire quickly</li><li>All sessions are revoked after a reset</li><li>Shop data is never changed by a reset</li></ul></div>' +
        '<form class="form-card" id="forgotForm" novalidate><h2>Forgot password</h2><p class="sub">We will send instructions if the account exists.</p><div id="forgotMsg"></div>' +
        '<div class="field"><label for="fEmail">Email</label><input id="fEmail" type="email" required autocomplete="email"></div>' +
        '<button class="primary" type="submit">Request reset</button><p class="form-foot"><a href="/login">Back to sign in</a></p></form></div>';
    },

    '/reset-password': function () {
      var token = new URLSearchParams(location.search).get('token') || '';
      return '<div class="wrap auth-wrap"><div class="auth-side"><span class="eyebrow">Choose a new password</span><h1>Secure your account.</h1><p class="muted">After resetting, every existing session is signed out.</p></div>' +
        '<form class="form-card" id="resetForm" novalidate><h2>New password</h2><p class="sub">Enter a strong password you have not used before.</p><div id="resetMsg"></div>' +
        '<div class="field"><label for="nPassword">New password</label><input id="nPassword" type="password" required autocomplete="new-password"><div class="hint">At least 10 characters with upper and lower case, a number and a symbol.</div></div>' +
        '<div class="field"><label for="nPassword2">Confirm password</label><input id="nPassword2" type="password" required autocomplete="new-password"></div>' +
        '<input type="hidden" id="nToken" value="' + esc(token) + '">' +
        '<button class="primary" type="submit">Reset password</button><p class="form-foot"><a href="/login">Return to sign in</a></p></form></div>';
    },
  };

  function path() {
    var p = location.pathname.replace(/\/+$/, '');
    return p === '' ? '/' : p;
  }

  function render() {
    var page = path();
    var builder = PAGES[page] || null;
    var main = document.getElementById('main');
    if (!builder) {
      main.innerHTML = '<section class="wrap page-hero"><h1>Page not found</h1><p>The page you requested does not exist.</p><p><a class="primary" href="/">Return home</a></p></section>';
    } else {
      main.innerHTML = builder();
    }
    var titles = {
      '/': 'OmniRetail — Multi-Branch Retail POS Platform', '/features': 'Features — OmniRetail',
      '/how-it-works': 'How it works — OmniRetail', '/pricing': 'Pricing — OmniRetail',
      '/about': 'About — OmniRetail', '/contact': 'Contact — OmniRetail',
      '/privacy': 'Privacy — OmniRetail', '/terms': 'Terms — OmniRetail',
      '/login': 'Sign in — OmniRetail', '/register': 'Create your shop — OmniRetail',
      '/join': 'Join a shop — OmniRetail',
      '/forgot-password': 'Reset your password — OmniRetail', '/reset-password': 'Choose a new password — OmniRetail',
    };
    document.title = titles[page] || 'OmniRetail';
    document.querySelectorAll('#siteNav a').forEach(function (a) {
      var href = a.getAttribute('href');
      if (href === page || (page !== '/' && href === page)) a.classList.add('is-active');
      a.style.background = href === page || (page === '/' && href === '/') ? 'var(--green-3)' : '';
      a.style.color = href === page || (page === '/' && href === '/') ? 'var(--green)' : '';
    });
    document.body.classList.remove('nav-open');
    bindForm();
  }

  function bindForm() {
    var login = document.getElementById('loginForm');
    if (login) login.addEventListener('submit', onLogin);
    var roleSel = document.getElementById('lRole');
    if (roleSel) roleSel.addEventListener('change', function () {
      var hint = document.getElementById('lRoleHint');
      if (hint) hint.textContent = roleSel.value === 'staff'
        ? 'Staff accounts need shop owner approval after joining with a Shop ID.'
        : 'Owners and platform admins sign in here.';
    });
    var reg = document.getElementById('registerForm');
    if (reg) reg.addEventListener('submit', onRegister);
    var join = document.getElementById('joinForm');
    if (join) join.addEventListener('submit', onJoin);
    var forgot = document.getElementById('forgotForm');
    if (forgot) forgot.addEventListener('submit', onForgot);
    var reset = document.getElementById('resetForm');
    if (reset) reset.addEventListener('submit', onReset);
    var contact = document.getElementById('contactForm');
    if (contact) contact.addEventListener('submit', onContact);
  }

  function show(id, message, kind) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = note(message, kind);
  }

  function safeNext(next) {
    if (!next) return null;
    if (next.charAt(0) !== '/' || next.charAt(1) === '/') return null;
    return next;
  }

  async function onLogin(event) {
    event.preventDefault();
    var email = document.getElementById('lEmail').value.trim();
    var password = document.getElementById('lPassword').value;
    var btn = event.target.querySelector('button[type=submit]');
    btn.disabled = true;
    show('loginMsg', 'Signing in…', 'info');
    try {
      var data = await window.OmniSession.login(email, password);
      var next = safeNext(new URLSearchParams(location.search).get('next'));
      if (next && next.indexOf('/app') === 0 && data.tokens.context === 'TENANT') location.href = next;
      else if (next && next.indexOf('/platform-admin') === 0 && data.tokens.context === 'PLATFORM') location.href = next;
      else location.href = data.tokens.context === 'PLATFORM' ? '/platform-admin' : '/app';
    } catch (err) {
      show('loginMsg', err.message, 'err');
      btn.disabled = false;
    }
  }

  async function onRegister(event) {
    event.preventDefault();
    var password = document.getElementById('rPassword').value;
    if (password !== document.getElementById('rPassword2').value) return show('registerMsg', 'Passwords do not match.', 'err');
    var body = {
      shopName: document.getElementById('rShop').value.trim(),
      ownerName: document.getElementById('rName').value.trim(),
      email: document.getElementById('rEmail').value.trim(),
      phone: document.getElementById('rPhone').value.trim(),
      vertical: document.getElementById('rVertical').value,
      interval: document.getElementById('rInterval').value,
      password: password,
    };
    var btn = event.target.querySelector('button[type=submit]');
    btn.disabled = true;
    show('registerMsg', 'Creating your shop…', 'info');
    try {
      var data = await api('/auth/register', { method: 'POST', body: body });
      localStorage.setItem('omniretail.session', JSON.stringify({
        user: data.user,
        contexts: data.contexts || [],
        tokens: data.tokens,
        defaultContext: data.defaultContext,
        savedAt: new Date().toISOString(),
      }));
      location.href = '/app';
    } catch (err) {
      show('registerMsg', err.message, 'err');
      btn.disabled = false;
    }
  }

  async function onJoin(event) {
    event.preventDefault();
    var password = document.getElementById('jPassword').value;
    if (password !== document.getElementById('jPassword2').value) return show('joinMsg', 'Passwords do not match.', 'err');
    var body = {
      shopCode: document.getElementById('jShopCode').value.trim(),
      fullName: document.getElementById('jName').value.trim(),
      email: document.getElementById('jEmail').value.trim(),
      role: document.getElementById('jRole').value,
      password: password,
    };
    var btn = event.target.querySelector('button[type=submit]');
    btn.disabled = true;
    show('joinMsg', 'Creating your staff account...', 'info');
    try {
      var data = await api('/auth/register-staff', { method: 'POST', body: body });
      show('joinMsg', (data.message || 'Request submitted.') + ' Shop: ' + esc((data.shop && data.shop.name) || '') + (data.shop && data.shop.shopCode ? ' (' + esc(data.shop.shopCode) + ')' : '') + '. You can sign in after the owner approves you.', 'ok');
      event.target.reset();
      document.getElementById('jShopCode').value = body.shopCode;
      btn.disabled = false;
    } catch (err) {
      show('joinMsg', err.message, 'err');
      btn.disabled = false;
    }
  }

  async function onForgot(event) {
    event.preventDefault();
    var email = document.getElementById('fEmail').value.trim();
    show('forgotMsg', 'Requesting a reset link…', 'info');
    try {
      var data = await api('/auth/forgot-password', { method: 'POST', body: { email: email } });
      if (data.devResetToken) {
        show('forgotMsg', 'Development mode: email delivery is not configured. Use this one-time link to reset your password.', 'info');
        var link = document.createElement('a');
        link.href = '/reset-password?token=' + encodeURIComponent(data.devResetToken);
        link.className = 'primary sm';
        link.textContent = 'Open reset link';
        link.style.marginTop = '8px';
        document.getElementById('forgotMsg').appendChild(link);
      } else {
        show('forgotMsg', data.message || 'If the account exists, reset instructions have been generated.', 'ok');
      }
    } catch (err) {
      show('forgotMsg', err.message, 'err');
    }
  }

  async function onReset(event) {
    event.preventDefault();
    var password = document.getElementById('nPassword').value;
    if (password !== document.getElementById('nPassword2').value) return show('resetMsg', 'Passwords do not match.', 'err');
    var token = document.getElementById('nToken').value;
    if (!token) return show('resetMsg', 'This reset link is missing its token. Request a new one.', 'err');
    try {
      var data = await api('/auth/reset-password', { method: 'POST', body: { token: token, password: password } });
      show('resetMsg', data.message || 'Password reset. Redirecting to sign in…', 'ok');
      setTimeout(function () { location.href = '/login'; }, 1600);
    } catch (err) {
      show('resetMsg', err.message, 'err');
    }
  }

  async function onContact(event) {
    event.preventDefault();
    var body = {
      name: document.getElementById('cName').value.trim(),
      company: document.getElementById('cCompany').value.trim(),
      email: document.getElementById('cEmail').value.trim(),
      message: document.getElementById('cMessage').value.trim(),
    };
    var btn = event.target.querySelector('button[type=submit]');
    btn.disabled = true;
    show('contactMsg', 'Sending…', 'info');
    try {
      var data = await api('/public/contact', { method: 'POST', body: body });
      show('contactMsg', data.message, 'ok');
      event.target.reset();
    } catch (err) {
      show('contactMsg', err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  }

  async function loadPlan() {
    try {
      var data = await api('/public/plans');
      state.plan = data.plan;
      var p = path();
      if (p === '/' || p === '/pricing' || p === '/register') render();
    } catch (e) { /* leave static copy */ }
  }

  async function loadStatus() {
    try {
      var data = await api('/public/status');
      var el = document.getElementById('statusLine');
      if (el) el.textContent = data.platform + ' · registration ' + (data.registrationEnabled ? 'open' : 'closed');
    } catch (e) { /* non-critical */ }
  }

  window.Site = {
    setInterval: function (interval) {
      state.interval = interval === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
      render();
    },
  };

  document.getElementById('year').textContent = new Date().getFullYear();
  render();
  loadPlan();
  loadStatus();
})();
