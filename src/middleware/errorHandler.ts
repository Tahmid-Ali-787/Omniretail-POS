import { NextFunction, Request, Response, RequestHandler } from 'express';
import { HttpError } from '../infrastructure/db/pool';

export const asyncHandler = (fn: (req: any, res: Response, next: NextFunction) => Promise<any>): RequestHandler =>
  (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function notFound(req: Request, res: Response) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  return res.status(404).send('Not found');
}

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  const status = err instanceof HttpError ? err.status : Number(err.status || err.statusCode) || 500;
  const message = status >= 500
    ? 'An internal server error occurred.'
    : (err.message || 'Request failed.');
  if (status >= 500) {
    // Log the stack server-side; never return database internals to clients.
    console.error(`[${req.method} ${req.path}]`, err.message);
  }
  if (res.headersSent) return;
  res.status(status).json({
    error: message,
    ...(err.code ? { code: err.code } : {}),
    ...(err instanceof HttpError && err.code ? { code: err.code } : {}),
  });
}
