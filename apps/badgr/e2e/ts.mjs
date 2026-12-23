/** Lets plain Node read the shared packages, which leave the ".ts" off their imports like the bundler does. */
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && ctx.parentURL?.includes('/packages/') && !/\.[cm]?[jt]s$/.test(spec)) {
      const at = new URL(spec, ctx.parentURL);
      for (const tail of ['.ts', '/index.ts']) if (existsSync(fileURLToPath(at) + tail)) return next(at.href + tail, ctx);
    }
    return next(spec, ctx);
  },
});
