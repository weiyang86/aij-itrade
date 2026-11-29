import { AccountEntryLinks } from "./index";
import type { AccountEntryLinksProps } from "./index";

// Compile-only public contract checks; no route, callback or arbitrary content API.
const ready: AccountEntryLinksProps = { configured: true };
export const configuredEntry = <AccountEntryLinks {...ready} pending={false} />;
// @ts-expect-error The host must explicitly provide configuration readiness.
export const missingConfiguration = <AccountEntryLinks />;
// @ts-expect-error Destinations are fixed and cannot be supplied by callers.
export const arbitraryDestination = <AccountEntryLinks configured href="https://example.invalid" />;
// @ts-expect-error No return URL can be appended to the existing account pages.
export const arbitraryReturn = <AccountEntryLinks configured returnTo="/admin" />;
// @ts-expect-error Account navigation cannot create or confirm a session.
export const authenticationCallback = <AccountEntryLinks configured onAuthenticated={() => {}} />;
// @ts-expect-error Labels and descriptions are fixed, escaped React text.
export const arbitraryContent = <AccountEntryLinks configured><script /></AccountEntryLinks>;
