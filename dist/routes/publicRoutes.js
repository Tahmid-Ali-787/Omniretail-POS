"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publicRouter = void 0;
const express_1 = require("express");
const BillingService_1 = require("../services/BillingService");
const errorHandler_1 = require("../middleware/errorHandler");
const pool_1 = require("../infrastructure/db/pool");
exports.publicRouter = (0, express_1.Router)();
exports.publicRouter.get('/plans', (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const plan = await BillingService_1.BillingService.planConfig();
    res.json({ plan });
}));
exports.publicRouter.post('/contact', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const message = String(req.body?.message || '').trim();
    if (name.length < 2)
        throw new pool_1.HttpError(400, 'Your name is required.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw new pool_1.HttpError(400, 'A valid email is required.');
    if (message.length < 10)
        throw new pool_1.HttpError(400, 'Please include a message of at least 10 characters.');
    if (message.length > 5000)
        throw new pool_1.HttpError(400, 'Message is too long.');
    await (0, pool_1.platformQuery)(`INSERT INTO contact_messages (name, email, company, message)
     VALUES ($1,$2,$3,$4)`, [name.slice(0, 120), email.slice(0, 160),
        req.body?.company ? String(req.body.company).slice(0, 160) : null, message]);
    res.status(201).json({ message: 'Thank you. Our team will reply to you shortly.' });
}));
exports.publicRouter.get('/status', (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    const settings = await BillingService_1.BillingService.planConfig();
    res.json({
        platform: settings.platformName,
        registrationEnabled: settings.registrationEnabled,
    });
}));
