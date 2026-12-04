const os = require('os');

const THRESHOLD = parseFloat(process.env.CPU_THRESHOLD || '70'); // percent
const INTERVAL_MS = parseInt(process.env.CPU_SAMPLE_MS || '1000', 10);
const SUSTAIN = parseInt(process.env.CPU_SUSTAIN_SAMPLES || '3', 10); 
const RESTART_EXIT_CODE = 75;

let latest = { cpuPercent: 0, samplesOverThreshold: 0, at: null };
let timer = null;

// CPU used by this process 
function start(onThreshold) {
  let lastUsage = process.cpuUsage();
  let lastTime = process.hrtime.bigint();
  let over = 0;

  timer = setInterval(() => {
    const usage = process.cpuUsage(lastUsage);
    const now = process.hrtime.bigint();
    const elapsedMicros = Number(now - lastTime) / 1000;
    lastUsage = process.cpuUsage();
    lastTime = now;

    const pct = ((usage.user + usage.system) / elapsedMicros) * 100;
    over = pct >= THRESHOLD ? over + 1 : 0;
    latest = { cpuPercent: Math.round(pct * 10) / 10, samplesOverThreshold: over, at: new Date().toISOString() };

    if (over >= SUSTAIN) {
      console.error(`[cpu] ${latest.cpuPercent}% >= ${THRESHOLD}% for ${over} samples, restarting`);
      clearInterval(timer);
      onThreshold(latest);
    }
  }, INTERVAL_MS);
  timer.unref();
  console.log(`[cpu] monitoring: restart at ${THRESHOLD}% for ${SUSTAIN} consecutive ${INTERVAL_MS}ms samples (${os.cpus().length} cores on host)`);
}

const getStatus = () => ({ ...latest, thresholdPercent: THRESHOLD, sustainSamples: SUSTAIN });

module.exports = { start, getStatus, RESTART_EXIT_CODE };
