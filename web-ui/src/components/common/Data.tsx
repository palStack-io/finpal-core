import type { ReactNode } from 'react';

/**
 * What a person or a bank wrote — an account name, a merchant, a category they
 * made. It is never translated: not by the catalogs, and not by the browser's
 * own translate button, which would turn "Rent Payment" into somebody else's
 * words. (i18n phase 3; the llm pseudo sweep reads translate="no" as data.)
 */
export const Data = ({ children }: { children: ReactNode }) => <span translate="no">{children}</span>;

/**
 * English the SERVER wrote — lesson titles, badges, teaching moments, tips.
 * Until the backend speaks Spanish these stay English, and lang="en" says so,
 * so a screen reader pronounces them as English inside a Spanish page (WCAG
 * 3.1.2, language of parts) rather than mangling them.
 */
export const ServerCopy = ({ children }: { children: ReactNode }) => <span lang="en">{children}</span>;
