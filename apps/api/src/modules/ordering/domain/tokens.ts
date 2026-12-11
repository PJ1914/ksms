import { createHash, createHmac, randomBytes } from 'node:crypto';

/** A table's QR secret: 128 bits from the system's random source, URL-safe. Only its hash is stored. */
export const newTableToken = (): string => randomBytes(16).toString('base64url');

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/**
 * The customer's order-status link secret. Derived from the order id with a server secret, so it is 256 bits,
 * cannot be guessed from an order id or number, and needs no plain copy anywhere: a replayed request rebuilds it.
 */
export const statusTokenFor = (secret: string, orderId: string): string =>
  createHmac('sha256', secret).update(`food-order-status:${orderId}`).digest('base64url');

/** Cheap shape check so garbage never reaches the database. Anything else is a plain 404. */
export const looksLikeToken = (token: string): boolean => /^[A-Za-z0-9_-]{20,64}$/.test(token);
