const mongoose = require('mongoose');
const { Schema } = mongoose;

//Agent
const Agent = mongoose.model(
  'Agent',
  new Schema({ agentName: { type: String, required: true, unique: true } }, { timestamps: true })
);

// User
const User = mongoose.model(
  'User',
  new Schema(
    {
      firstName: { type: String, index: true },
      dob: Date,
      address: String,
      phone: String,
      state: String,
      zip: String,
      email: String,
      gender: String,
      userType: String,
    },
    { timestamps: true }
  )
);

//User's Account
const Account = mongoose.model(
  'Account',
  new Schema(
    {
      accountName: { type: String, required: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    },
    { timestamps: true }
  )
);

// Policy Category (LOB)
const LOB = mongoose.model(
  'LOB',
  new Schema({ categoryName: { type: String, required: true, unique: true } }, { timestamps: true })
);

// Policy Carrier
const Carrier = mongoose.model(
  'Carrier',
  new Schema({ companyName: { type: String, required: true, unique: true } }, { timestamps: true })
);

// Policy Info
const Policy = mongoose.model(
  'Policy',
  new Schema(
    {
      policyNumber: { type: String, required: true, unique: true },
      policyStartDate: Date,
      policyEndDate: Date,
      policyCategoryId: { type: Schema.Types.ObjectId, ref: 'LOB', index: true },
      companyCollectionId: { type: Schema.Types.ObjectId, ref: 'Carrier', index: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
      agentId: { type: Schema.Types.ObjectId, ref: 'Agent' },
      premiumAmount: Number,
    },
    { timestamps: true }
  )
);

module.exports = { Agent, User, Account, LOB, Carrier, Policy };
