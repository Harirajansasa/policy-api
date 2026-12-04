const mongoose = require('mongoose');
const { Schema } = mongoose;

const ScheduledMessage = mongoose.model(
  'ScheduledMessage',
  new Schema(
    {
      message: { type: String, required: true },
      day: { type: String, required: true }, //  YYYY-MM-DD
      time: { type: String, required: true }, // HH:mm (24h)
      runAt: { type: Date, required: true, index: true },
      status: { type: String, enum: ['pending', 'processing', 'done'], default: 'pending', index: true },
    },
    { timestamps: true }
  )
);

const Message = mongoose.model(
  'Message',
  new Schema(
    {
      message: { type: String, required: true },
      scheduledId: { type: Schema.Types.ObjectId, ref: 'ScheduledMessage', unique: true },
      insertedForTime: Date,
    },
    { timestamps: true }
  )
);

module.exports = { ScheduledMessage, Message };
