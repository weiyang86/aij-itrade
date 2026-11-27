import type { LoginFormOptions } from "./model";

/** Synthetic test values only; never real credentials or accounts. */
export const TEST_PASSWORD = "  fixture-only  ";
export const TEST_EMAIL = "Synthetic@EXAMPLE.INVALID";
export const TEST_PHONE = "+442079460958";
export function fixtureOptions(overrides: Partial<LoginFormOptions> = {}): LoginFormOptions {
  return { method: "email", pending: false, error: null, supportedMethods: ["email", "phone"], ...overrides };
}
