/**
 * Any-file attachment card plugin, browser half: registers the locale
 * namespace for the attachment card and reserves a placeholder seat in the
 * composer's attachment area. M0 ships the card atom and the locale; the
 * drop overlay, file input, and composer rail integration arrive in M1+
 * once the host-side text extraction pipeline for PDF/office is wired.
 *
 * The card is a pure React atom exported from the package root; this apply
 * only owns the locale registration and the future composer seat reservation.
 * @module @deepseek-ai/dsh-client-ui-attachment-anyfile/client
 */

// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import { en, NS, zh, type AnyFileCardKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** The any-file attachment card's copy. */
    'attachment-anyfile': AnyFileCardKey
  }
}

/** Required services: locale registry for the card copy. */
export const inject = ['locale']

/**
 * Client plugin body: register the dictionaries for the attachment card.
 * The composer seat reservation is a no-op in M0 — the card atom is
 * already exported from the package root and consumable by the conversation
 * layer; the full rail integration lands in M1 alongside the host-side
 * PDF/office extractors.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-attachment-anyfile: dictionaries')
}
