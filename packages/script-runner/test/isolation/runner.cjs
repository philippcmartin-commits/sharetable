const [,, mode, name, port, ivmPath] = process.argv;
const code = `(async()=>{${require('./cases.cjs')[name]}})()`;
const say = (m) => require('fs').writeSync(1, m + '\n');
(async () => {
  if (mode === 'vm') {
    const vm = require('vm');
    const ctx = vm.createContext({ log: say, PORT: port });
    await vm.runInContext(code, ctx, { timeout: 2000 });
  } else {
    const ivm = require(ivmPath);
    const iso = new ivm.Isolate({ memoryLimit: 64 });
    const ctx = await iso.createContext();
    await ctx.global.set('log', new ivm.Callback(say));
    await ctx.global.set('PORT', port);
    await ctx.eval(code, { timeout: 2000, promise: true });
  }
  say('END ok'); process.exit(0);
})().catch(e => { say('END error: ' + String(e && (e.code || '') + ' ' + e.message).trim().slice(0, 140)); process.exit(3); });
