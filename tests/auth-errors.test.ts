import { describe, expect, it } from 'vitest';
import { authErrorMessage, isValidEmail } from '../src/lib/auth-errors';

describe('authErrorMessage', () => {
  it('maps common Supabase auth errors to friendly messages', () => {
    expect(authErrorMessage('Invalid login credentials')).toMatch(/did not match/);
    expect(authErrorMessage('Email not confirmed')).toMatch(/confirm your email/);
    expect(authErrorMessage('User already registered')).toMatch(/already exists/);
    expect(authErrorMessage('Password should be at least 6 characters.')).toMatch(/at least 8 characters/);
    expect(authErrorMessage('For security purposes, you can only request this after 60 seconds.')).toMatch(/Too many attempts/);
    expect(authErrorMessage('Failed to fetch')).toMatch(/could not be reached/);
    expect(authErrorMessage('New password should be different from the old password.')).toMatch(/not used/);
    expect(authErrorMessage('Auth session missing!')).toMatch(/session has expired/);
    expect(authErrorMessage('Unable to validate email address: invalid format')).toMatch(/valid email/);
    expect(authErrorMessage('Signups not allowed for this instance')).toMatch(/registrations are currently disabled/);
    expect(authErrorMessage('Email rate limit exceeded')).toMatch(/Email delivery is not available/);
    expect(authErrorMessage('Email address not authorized')).toMatch(/Email delivery is not available/);
    expect(authErrorMessage('Unsupported provider: provider is not enabled')).toMatch(/not enabled yet/);
  });

  it('falls back to a generic message for blank input and passes through unknown errors', () => {
    expect(authErrorMessage('')).toMatch(/Something went wrong/);
    expect(authErrorMessage(null)).toMatch(/Something went wrong/);
    expect(authErrorMessage('  ')).toMatch(/Something went wrong/);
    expect(authErrorMessage('Unexpected provider error')).toBe('Unexpected provider error');
  });
});

describe('isValidEmail', () => {
  it('accepts normal addresses and trims whitespace', () => {
    expect(isValidEmail('viewer@akari.example')).toBe(true);
    expect(isValidEmail('  viewer+tag@sub.example.co.uk  ')).toBe(true);
  });

  it('rejects malformed or unreasonable addresses', () => {
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('viewer')).toBe(false);
    expect(isValidEmail('viewer@example')).toBe(false);
    expect(isValidEmail('viewer @example.com')).toBe(false);
    expect(isValidEmail('viewer@example.c')).toBe(false);
    expect(isValidEmail(`${'a'.repeat(250)}@example.com`)).toBe(false);
  });
});
