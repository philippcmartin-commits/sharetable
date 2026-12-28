const { spawn } = require('child_process'), net = require('net'), path = require('path');
const [,, modesArg, ivmPath = ''] = process.argv;
const cases = Object.keys(require('./cases.cjs'));
const srv = net.createServer(s => s.end()).listen(0, '127.0.0.1', async () => {
  const port = String(srv.address().port);
  const here = __dirname;
  const args = {
    'child-vm':      ['--permission', `--allow-fs-read=${here}`, '--max-old-space-size=64', 'runner.cjs', 'vm'],
    'ivm-plain':     ['--no-node-snapshot', 'runner.cjs', 'ivm'],
    'child-ivm':     ['--permission', `--allow-fs-read=${here}`, `--allow-fs-read=${path.dirname(path.dirname(ivmPath || here))}`, '--allow-addons', '--no-node-snapshot', 'runner.cjs', 'ivm'],
  };
  const jobs = modesArg.split(',').flatMap(m => cases.map(c => [m, c]));
  const out = [];
  const one = ([m, c]) => new Promise(res => {
    const t = Date.now();
    const p = spawn(process.execPath, [...args[m], c, port, ivmPath], { cwd: here, env: { SystemRoot: process.env.SystemRoot } });
    let o = '', e = '', killed = false;
    const k = setTimeout(() => { killed = true; p.kill(); }, 5000);
    p.stdout.on('data', d => o += d); p.stderr.on('data', d => e += d);
    p.on('close', (code) => { clearTimeout(k);
      const err = (e.match(/(ERR_[A-Z_]+|heap out of memory|allocation failed|Fatal[^\n]*)/i) || [])[0] || '';
      out.push([m, c, killed ? 'KILLED at 5s' : 'exit ' + code, `${Date.now() - t}ms`, (o.trim().replace(/\r?\n/g, ' | ') + (err ? ' [' + err + ']' : '')).slice(0, 190)]); res(); });
  });
  const q = [...jobs]; // 6 at a time so memory cases cannot overload the PC
  await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) await one(q.shift()); }));
  out.sort((a, b) => a[0].localeCompare(b[0]) || cases.indexOf(a[1]) - cases.indexOf(b[1]));
  for (const r of out) console.log(r.join('  '));
  console.log('server process still alive, node', process.version); srv.close();
});
