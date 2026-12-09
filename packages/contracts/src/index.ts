export type ApiError = { error: { code: string; message: string; correlationId?: string; fieldErrors?: Record<string,string[]> } };
export type HealthResponse = { status: 'ok' | 'ready'; service: string; timestamp?: string };
export type Money = { /** Integer minor units; never use floating-point values for money. */ amountMinor: number; currency: 'INR' };
export type PageRequest = { limit: number; cursor?: string };
