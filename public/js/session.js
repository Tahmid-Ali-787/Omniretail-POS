/**
 * Browser session layer for OmniRetail.
 *
 * Tokens are kept in localStorage so the POS keeps working across reloads.
 * Every API call sends the access token; a 401 transparently rotates the
 * refresh token once, then retries. Financial values are never derived here —
 * this file only transports what the server decides.
 */
(function () {
  'use strict';

  var KEY = 'omniretail.session';
  var API = '/api/v1';
  var state = readState();

  function readState() {
    try {
      var raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeState(next) {
    state = next;
    try {
      if (next) localStorage.setItem(KEY, JSON.stringify(next));
      else localStorage.removeItem(KEY);
    } catch (e) {
      /* storage may be unavailable in private mode; memory still works */
    }
  }

  function tokens() {
    return state && state.tokens ? state.tokens : null;
  }

  function accessToken() {
    return tokens() ? tokens().accessToken : null;
  }

  function context() {
    return tokens() ? tokens().context : null;
  }

  function permissions() {
    return (tokens() && tokens().permissions) || [];
  }

  function has(permission) {
    return permissions().indexOf(permission) !== -1;
  }

  function normalizeBody(options) {
    options.headers = Object.assign({}, options.headers || {});
    if (options.body && typeof options.body !== 'string' && !(options.body instanceof FormData)) {
      options.body = JSON.stringify(options.body);
      options.headers['Content-Type'] = options.headers['Content-Type'] || 'application/json';
    } else if (typeof options.body === 'string') {
      // Tolerate callers that pre-stringify JSON.
      var t = options.body.trim();
      if ((t.startsWith('{') || t.startsWith('[')) && !options.headers['Content-Type']) {
        options.headers['Content-Type'] = 'application/json';
      }
    }
    return options;
  }

  async function rawFetch(path, opts) {
    var options = normalizeBody(Object.assign({}, opts || {}));
    return fetch(path.indexOf('/api/') === 0 ? path : API + path, options);
  }

  async function fetchWithAuth(path, opts, retried) {
    var options = Object.assign({}, opts || {});
    var token = accessToken();
    if (token) options.headers = Object.assign({}, options.headers || {}, { Authorization: 'Bearer ' + token });
    options = normalizeBody(options);
    var response = await fetch(API + path, options);
    if (response.status === 401 && !retried && tokens() && tokens().refreshToken) {
      var refreshed = await refresh();
      if (refreshed) return fetchWithAuth(path, opts, true);
    }
    return response;
  }

  var refreshing = null;
  async function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async function () {
      try {
        var t = tokens();
        if (!t || !t.refreshToken) return false;
        var res = await rawFetch('/auth/refresh', {
          method: 'POST',
          body: { refreshToken: t.refreshToken },
        });
        if (!res.ok) {
          writeState(null);
          return false;
        }
        var next = await res.json();
        var current = state || {};
        current.tokens = next;
        writeState(current);
        return true;
      } catch (e) {
        return false;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  function api(path, opts) {
    return fetchWithAuth(path, opts, false);
  }

  async function login(email, password) {
    var res = await rawFetch('/auth/login', {
      method: 'POST',
      body: { email: email, password: password },
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var err = new Error(data.error || 'Unable to sign in.');
      err.status = res.status;
      err.code = data.code;
      throw err;
    }
    writeState({
      user: data.user,
      contexts: data.contexts || [],
      tokens: data.tokens,
      defaultContext: data.defaultContext,
      savedAt: new Date().toISOString(),
    });
    return data;
  }

  async function switchContext(target) {
    if (!state || !state.tokens) throw new Error('You are not signed in.');
    var body = target === 'PLATFORM' ? { context: 'PLATFORM' } : { context: 'TENANT', tenantId: target };
    var res = await api('/auth/switch-context', { method: 'POST', body: body });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || 'Unable to switch context.');
    state.tokens = data.tokens;
    if (data.context) {
      var found = false;
      state.contexts = (state.contexts || []).map(function (c) {
        var match = target === 'PLATFORM'
          ? c.type === 'PLATFORM'
          : c.type === 'TENANT' && c.tenantId === target;
        if (match) { found = true; return data.context; }
        return c;
      });
      if (!found) state.contexts.push(data.context);
    }
    writeState(state);
    return data;
  }

  async function logout() {
    try {
      if (accessToken()) await api('/auth/logout', { method: 'POST' });
    } catch (e) { /* best effort */ }
    writeState(null);
    location.href = '/login';
  }

  function gotoLogin(next) {
    var target = next || (location.pathname + location.search);
    location.href = '/login?next=' + encodeURIComponent(target);
  }

  function requireTenant() {
    if (!state || !tokens() || !tokens().accessToken) {
      gotoLogin();
      return false;
    }
    if (context() !== 'TENANT' || !tokens().tenantId) {
      if (isPlatformAdmin()) location.href = '/platform-admin';
      else gotoLogin();
      return false;
    }
    return true;
  }

  function requirePlatform() {
    if (!state || !tokens() || !tokens().accessToken) {
      gotoLogin('/platform-admin');
      return false;
    }
    if (context() !== 'PLATFORM' || !isPlatformAdmin()) {
      if (tokens().context === 'TENANT') location.href = '/app';
      else gotoLogin('/platform-admin');
      return false;
    }
    return true;
  }

  function isPlatformAdmin() {
    if (!state || !Array.isArray(state.contexts)) return false;
    return state.contexts.some(function (c) { return c.type === 'PLATFORM'; });
  }

  function activeTenantContext() {
    var t = tokens();
    if (!t || t.context !== 'TENANT') return null;
    return (state.contexts || []).filter(function (c) {
      return c.type === 'TENANT' && c.tenantId === t.tenantId;
    })[0] || null;
  }

  window.OmniSession = {
    current: function () { return state; },
    user: function () { return state ? state.user : null; },
    contexts: function () { return (state && state.contexts) || []; },
    tenantContext: activeTenantContext,
    tokens: tokens,
    accessToken: accessToken,
    context: context,
    tenantId: function () { return tokens() ? tokens().tenantId : null; },
    branchId: function () { return tokens() ? tokens().branchId : null; },
    role: function () { return tokens() ? tokens().role : null; },
    permissions: permissions,
    has: has,
    api: api,
    login: login,
    logout: logout,
    refresh: refresh,
    switchContext: switchContext,
    requireTenant: requireTenant,
    requirePlatform: requirePlatform,
    isPlatformAdmin: isPlatformAdmin,
    gotoLogin: gotoLogin,
    clear: function () { writeState(null); },
  };
})();
