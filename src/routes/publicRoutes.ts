import { Router } from 'express';
import { BillingService } from '../services/BillingService';
import { asyncHandler } from '../middleware/errorHandler';
import { HttpError, platformQuery } from '../infrastructure/db/pool';

export const publicRouter = Router();

publicRouter.get('/plans', asyncHandler(async (_req, res) => {
  const plan = await BillingService.planConfig();
  res.json({ plan });
}));

publicRouter.post('/contact', asyncHandler(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const message = String(req.body?.message || '').trim();
  if (name.length < 2) throw new HttpError(400, 'Your name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'A valid email is required.');
  if (message.length < 10) throw new HttpError(400, 'Please include a message of at least 10 characters.');
  if (message.length > 5000) throw new HttpError(400, 'Message is too long.');
  await platformQuery(
    `INSERT INTO contact_messages (name, email, company, message)
     VALUES ($1,$2,$3,$4)`,
    [name.slice(0, 120), email.slice(0, 160),
     req.body?.company ? String(req.body.company).slice(0, 160) : null, message]
  );
  res.status(201).json({ message: 'Thank you. Our team will reply to you shortly.' });
}));

publicRouter.get('/status', asyncHandler(async (_req, res) => {
  const settings = await BillingService.planConfig();
  res.json({
    platform: settings.platformName,
    registrationEnabled: settings.registrationEnabled,
  });
}));
