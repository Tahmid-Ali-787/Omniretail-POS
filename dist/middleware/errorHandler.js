"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.asyncHandler = void 0;
exports.notFound = notFound;
exports.errorHandler = errorHandler;
const pool_1 = require("../infrastructure/db/pool");
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
exports.asyncHandler = asyncHandler;
function notFound(req, res) {
    if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API endpoint not found.' });
    }
    return res.status(404).send('Not found');
}
function errorHandler(err, req, res, _next) {
    const status = err instanceof pool_1.HttpError ? err.status : Number(err.status || err.statusCode) || 500;
    const message = status >= 500
        ? 'An internal server error occurred.'
        : (err.message || 'Request failed.');
    if (status >= 500) {
        // Log the stack server-side; never return database internals to clients.
        console.error(`[${req.method} ${req.path}]`, err.message);
    }
    if (res.headersSent)
        return;
    res.status(status).json({
        error: message,
        ...(err.code ? { code: err.code } : {}),
        ...(err instanceof pool_1.HttpError && err.code ? { code: err.code } : {}),
    });
}
