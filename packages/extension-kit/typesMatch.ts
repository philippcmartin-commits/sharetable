import type * as Said from '@sharetable/extension';
import type * as Real from './src/api/index.ts';

/** Compares names and what comes back. What goes in is tried by the example (`example`), which is compiled against what is said. */
type Loose<T> = T extends (...given: infer _Given) => infer Got ? (...given: never[]) => Got : T;
type Offered = { [K in keyof typeof Said]: Loose<(typeof Said)[K]> };
type Built = { [K in keyof typeof Real]: Loose<(typeof Real)[K]> };
/** Fails to compile when something is said that isn't there, or gives something else. */
type Fits = Built extends Offered ? Offered extends Record<keyof Built, unknown> ? true : never : never;
true satisfies Fits;
