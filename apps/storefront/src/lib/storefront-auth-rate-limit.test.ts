import { afterEach, describe, expect, it } from 'vitest';
import { checkStorefrontAuthRateLimit, resetStorefrontAuthRateLimitForTests } from './storefront-auth-rate-limit';

describe('storefront authentication rate limits', () => {
  afterEach(() => resetStorefrontAuthRateLimitForTests());

  it('limits repeated sign-in attempts by client address', async () => {
    const request = new Request('https://shop.example.test/api/auth/login', { headers: { 'x-forwarded-for': '192.0.2.10' } });
    for (let index = 0; index < 3; index += 1) {
      expect(await checkStorefrontAuthRateLimit(request, 'staff-login', 3, 60)).toEqual({ allowed: true });
    }
    expect(await checkStorefrontAuthRateLimit(request, 'staff-login', 3, 60)).toMatchObject({ allowed: false, available: true });
  });

  it('isolates customer and staff login buckets', async () => {
    const request = new Request('https://shop.example.test/api/auth/login', { headers: { 'x-forwarded-for': '192.0.2.11' } });
    for (let index = 0; index < 3; index += 1) await checkStorefrontAuthRateLimit(request, 'staff-login', 3, 60);
    expect(await checkStorefrontAuthRateLimit(request, 'customer-login', 3, 60)).toEqual({ allowed: true });
  });
});
