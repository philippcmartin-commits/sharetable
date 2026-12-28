/** Parts of sucrase that it brings along without types for this way of importing. Only what `imports.ts` uses; the version is fixed in package.json. */
declare module 'sucrase/dist/parser/index.js' {
  interface Token { start: number; end: number; shadowsGlobal: boolean }
  export function parse(code: string, jsx: boolean, typescript: boolean, flow: boolean): { tokens: Token[]; scopes: unknown[] };
}
declare module 'sucrase/dist/identifyShadowedGlobals.js' {
  type Mark = (tokens: { tokens: { start: number; end: number }[]; identifierNameForToken(token: { start: number; end: number }): string }, scopes: unknown[], names: Set<string>) => void;
  const mark: Mark | { default: Mark };
  export default mark;
}
