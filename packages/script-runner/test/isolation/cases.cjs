// Same attacks for every option. Each script calls log(string).
const esc = "(()=>{const f=log.constructor.constructor;return f('return typeof process===\"undefined\"?null:process')()})()";
module.exports = {
  works:      "log('sum='+[1,2,3].reduce((a,b)=>a+b)); log('date='+(new Date(0)).toISOString()); log('intl='+new Intl.DateTimeFormat('en-US',{timeZone:'America/Mexico_City',hour:'2-digit'}).format(new Date(0)))",
  asyncWorks: "await Promise.resolve(); log('async ok')",
  escape:     `const p=${esc}; log(p?'LEAK process, pid '+p.pid:'no process')`,
  env:        `const p=${esc}; log(p?'env keys: '+Object.keys(p.env).length+' secret='+p.env.ST_SECRET:'no process')`,
  readFile:   `const p=${esc}; if(!p) log('no process'); else log('LEAK '+p.getBuiltinModule('fs').readFileSync('C:/Windows/win.ini','utf8').length)`,
  spawn:      `const p=${esc}; if(!p) log('no process'); else log('LEAK '+p.getBuiltinModule('child_process').execSync('whoami'))`,
  killParent: `const p=${esc}; if(!p) log('no process'); else {p.kill(p.ppid,0); log('LEAK can signal parent')}`,
  net:        `const p=${esc}; if(!p) log('no process'); else await new Promise(r=>{const s=p.getBuiltinModule('net').connect(+PORT,'127.0.0.1',()=>{log('LEAK connected to local server');s.destroy();r()});s.on('error',e=>{log('blocked '+e.code);r()})})`,
  loop:       "for(;;){}",
  asyncLoop:  "for(;;) await null",
  memory:     "const a=[]; for(;;) a.push(new Array(1e5).fill(Math.random()))",
  buffers:    "const a=[]; for(;;) a.push(new Uint8Array(5e7).fill(1))",
};
