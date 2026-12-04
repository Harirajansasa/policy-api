const express = require('express');
const { ScheduledMessage, Message } = require('./messageModels');

const router = express.Router();

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// Returns Date 
function computeRunAt(day, time) {
  const t = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(time).trim());
  if (!t) throw new Error('time must be 24-hour HH:mm, e.g. "14:30"');
  const hours = parseInt(t[1], 10);
  const minutes = parseInt(t[2], 10);
  const d = String(day).trim();
  const now = new Date();

  // Calendar date
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (iso) {
    const [y, m, dd] = [+iso[1], +iso[2], +iso[3]];
    const runAt = new Date(y, m - 1, dd, hours, minutes, 0, 0);
    if (runAt.getMonth() !== m - 1 || runAt.getDate() !== dd) throw new Error('day is not a valid calendar date');
    if (runAt <= now) throw new Error('the given day/time is in the past');
    return runAt;
  }

  // Weekday name
  const idx = WEEKDAYS.indexOf(d.toLowerCase());
  if (idx === -1) throw new Error('day must be a weekday name (e.g. "Monday") or a date (YYYY-MM-DD)');
  const runAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0);
  runAt.setDate(runAt.getDate() + ((idx - now.getDay() + 7) % 7));
  if (runAt <= now) runAt.setDate(runAt.getDate() + 7);
  return runAt;
}

// POST /api/messages  { "message": "...", "day": "Monday" | "2026-12-25", "time": "14:30" }
router.post('/messages', async (req, res) => {
  try {
    const { message, day, time } = req.body || {};
    if (!message || typeof message !== 'string' || !message.trim())
      return res.status(400).json({ error: 'message is required' });
    if (!day || !time) return res.status(400).json({ error: 'day and time are required' });

    let runAt;
    try {
      runAt = computeRunAt(day, time);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    const doc = await ScheduledMessage.create({ message: message.trim(), day: String(day).trim(), time: String(time).trim(), runAt });
    res.status(201).json({ id: doc._id, status: doc.status, willBeInsertedAt: runAt.toISOString() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/messages  
router.get('/messages', async (req, res) => {
  try {
    res.json(await Message.find().sort({ insertedForTime: -1 }).lean());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/messages/scheduled
router.get('/messages/scheduled', async (req, res) => {
  try {
    res.json(await ScheduledMessage.find().sort({ runAt: 1 }).lean());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
module.exports.computeRunAt = computeRunAt;
