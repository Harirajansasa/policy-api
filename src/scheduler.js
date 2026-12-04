const { ScheduledMessage, Message } = require('./messageModels');

const POLL_MS = parseInt(process.env.SCHEDULER_POLL_MS || '5000', 10);
let timer = null;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    // Claim due schedules one at a time 
    for (;;) {
      const job = await ScheduledMessage.findOneAndUpdate(
        { status: 'pending', runAt: { $lte: new Date() } },
        { $set: { status: 'processing' } },
        { sort: { runAt: 1 }, new: true }
      );
      if (!job) break;
      // Upsert on scheduledId
      await Message.updateOne(
        { scheduledId: job._id },
        { $setOnInsert: { message: job.message, scheduledId: job._id, insertedForTime: job.runAt } },
        { upsert: true }
      );
      await ScheduledMessage.updateOne({ _id: job._id }, { $set: { status: 'done' } });
      console.log(`[scheduler] inserted message for ${job.runAt.toISOString()}`);
    }
  } catch (e) {
    console.error('[scheduler] error:', e.message);
  } finally {
    running = false;
  }
}

async function start() {
  // CPU restart  put it back in the queue
  await ScheduledMessage.updateMany({ status: 'processing' }, { $set: { status: 'pending' } });
  await tick(); // catch up
  timer = setInterval(tick, POLL_MS);
  console.log(`[scheduler] started, polling every ${POLL_MS}ms`);
}

function stop() {
  if (timer) clearInterval(timer);
}

module.exports = { start, stop };
