export type AuthFormMode = "sign-in" | "sign-up";

export interface RegistrationInput {
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly confirmPassword: string;
}

export interface SignInInput {
  readonly email: string;
  readonly password: string;
}

export function normalizeAuthEmail(email: string): string {
  return email.trim();
}

export function validateRegistrationInput(
  input: RegistrationInput,
): string | null {
  const name = input.name.trim();
  const email = normalizeAuthEmail(input.email);

  if (name.length < 2 || name.length > 100) {
    return "Enter a name between 2 and 100 characters.";
  }

  if (email.length === 0 || email.length > 254) {
    return "Enter a valid email address.";
  }

  if (input.password.length < 12 || input.password.length > 128) {
    return "Use a password between 12 and 128 characters.";
  }

  if (input.password !== input.confirmPassword) {
    return "The passwords do not match.";
  }

  return null;
}

export function validateSignInInput(input: SignInInput): string | null {
  const email = normalizeAuthEmail(input.email);

  if (email.length === 0 || email.length > 254) {
    return "Enter a valid email address.";
  }

  if (input.password.length === 0 || input.password.length > 128) {
    return "Enter your password.";
  }

  return null;
}

export function authRequestErrorMessage(
  mode: AuthFormMode,
  status?: number,
): string {
  if (status === undefined || status === 0) {
    return "The authentication service could not be reached. Check the service configuration and try again.";
  }

  if (status >= 500) {
    return "Authentication is temporarily unavailable. Confirm the Better Auth database schema has been migrated, then try again.";
  }

  return mode === "sign-in"
    ? "Sign-in failed. Check your email and password, then try again."
    : "Registration could not be completed. Check the submitted details, then try again.";
}


/**
 * Accept only a same-origin path for the post-authentication destination.
 * Reject absolute/protocol-relative URLs and backslash-based URL confusion.
 */
export function normalizeAuthCallbackURL(value: string | null | undefined): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\") ||
    value.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    return "/";
  }

  try {
    const resolved = new URL(value, "http://localhost");
    if (resolved.origin !== "http://localhost") {
      return "/";
    }
    return resolved.pathname + resolved.search + resolved.hash;
  } catch {
    return "/";
  }
}


export function validatePasswordResetRequestInput(email: string): string | null {
  const normalizedEmail = normalizeAuthEmail(email);
  if (normalizedEmail.length === 0 || normalizedEmail.length > 254) {
    return "Enter a valid email address.";
  }
  return null;
}

export interface PasswordResetInput {
  readonly newPassword: string;
  readonly confirmPassword: string;
}

export function validatePasswordResetInput(input: PasswordResetInput): string | null {
  if (input.newPassword.length < 12 || input.newPassword.length > 128) {
    return "Use a password between 12 and 128 characters.";
  }
  if (input.newPassword !== input.confirmPassword) {
    return "The passwords do not match.";
  }
  return null;
}
