/**
 * An error whose message is written for the person at the screen ("Not enough
 * money on the card"). Forms show it as is; any other error is logged and shown
 * as a plain apology, so internals never leak to a parent's browser.
 */
export class UserError extends Error {}
