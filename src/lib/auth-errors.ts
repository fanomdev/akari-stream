export function authErrorMessage(message?: string | null): string {
  const raw = (message ?? '').trim();
  const lower = raw.toLowerCase();
  if (!raw) return 'Something went wrong while talking to the account service. Please try again.';
  if (lower.includes('invalid login credentials')) return 'That email and password combination did not match an account.';
  if (lower.includes('email not confirmed')) return 'Please confirm your email address using the link we sent before signing in.';
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'An account with that email already exists. Try signing in instead.';
  }
  if (lower.includes('password should be at least') || lower.includes('password is too short')) {
    return 'Use a password with at least 8 characters.';
  }
  if (
    lower.includes('email rate limit') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('email_address_not_authorized') ||
    lower.includes('email address not authorized')
  ) {
    return 'Email delivery is not available for that address right now. Try signing in with Google or GitHub, or wait a while before requesting another email.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'That sign-in provider is not enabled yet. Use email or another provider.';
  }
  if (lower.includes('rate limit') || lower.includes('too many') || lower.includes('security purposes')) {
    return 'Too many attempts in a short time. Wait a minute before trying again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network request failed')) {
    return 'The account service could not be reached. Check your connection and try again.';
  }
  if (lower.includes('different from the old password') || lower.includes('should be different')) {
    return 'Choose a password you have not used for this account before.';
  }
  if (lower.includes('auth session missing') || lower.includes('session expired') || lower.includes('invalid jwt')) {
    return 'Your session has expired. Request a new link or sign in again.';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid email') || lower.includes('email address is invalid')) {
    return 'Enter a valid email address.';
  }
  if (lower.includes('signups not allowed') || lower.includes('signup is disabled')) {
    return 'New registrations are currently disabled for this site.';
  }
  return raw;
}

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}
