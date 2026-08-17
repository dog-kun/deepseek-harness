/** Package-owned invariant companion for `@deepseek-ai/dsh-host-attachment-anyfile`.
 * @module @deepseek-ai/dsh-host-attachment-anyfile/invariant
 */

/* jscpd:ignore-start */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-host-attachment-anyfile'
/** Cordis companion plugin name. */
export const name = 'host-attachment-anyfile-invariant'
/** Services required before package ownership can be reserved. */
export const inject = ['invariants', 'anyFileAttachments']
/** No runtime invariant: immutable writes and verified reads are enforced directly at the backend boundary. */
const install: InvariantInstaller = () => {}
/**
 * Register the package invariant companion.
 * @param ctx - Cordis context carrying the invariant service.
 * @returns the registration disposer.
 */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
/* jscpd:ignore-end */
