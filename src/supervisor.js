// threshold

const { fork } = require('child_process');
const path = require('path');

const RESTART_DELAY_MS = parseInt(process.env.RESTART_DELAY_MS || '1000', 10);
let child = null;
let shuttingDown = false;

function launch() {
  child = fork(path.join(__dirname, 'server.js'), [], { env: { ...process.env, SUPERVISED: '1' } });
  console.log(`[supervisor] server started (pid ${child.pid})`);
  child.on('exit', (code, signal) => {
    if (shuttingDown) return process.exit(0);
    if (code === 78) {
      console.error('[supervisor] server could not start (see message above). Fix it and run "npm start" again.');
      return process.exit(1);
    }
    console.log(`[supervisor] server exited (code ${code}, signal ${signal}), restarting in ${RESTART_DELAY_MS}ms`);
    setTimeout(launch, RESTART_DELAY_MS);
  });
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    shuttingDown = true;
    if (child) child.kill(sig);
    else process.exit(0);
  });
}

launch();
