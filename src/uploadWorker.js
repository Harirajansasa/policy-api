const { parentPort, workerData } = require('worker_threads');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');
const { Agent, User, Account, LOB, Carrier, Policy } = require('./models');

const BATCH = 500;

function readRows(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.csv') {
    return parse(fs.readFileSync(filePath), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  }
  if (ext === '.xlsx' || ext === '.xls') {
    const wb = XLSX.readFile(filePath, { cellDates: true });
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });
  }
  throw new Error('Unsupported file type: ' + ext);
}

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());
const toDate = (v) => {
  const s = clean(v);
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
};
const toNum = (v) => {
  const n = parseFloat(clean(v));
  return isNaN(n) ? null : n;
};

async function upsertLookup(Model, field, names) {
  const list = [...names].filter(Boolean);
  if (list.length) {
    await Model.bulkWrite(
      list.map((n) => ({
        updateOne: { filter: { [field]: n }, update: { $setOnInsert: { [field]: n } }, upsert: true },
      }))
    );
  }
  const docs = await Model.find({ [field]: { $in: list } }, { [field]: 1 }).lean();
  return new Map(docs.map((d) => [d[field], d._id]));
}

async function run() {
  const { filePath, mongoUri } = workerData;
  const rows = readRows(filePath);
  await mongoose.connect(mongoUri);

  const stats = { totalRows: rows.length, skipped: 0, policiesUpserted: 0 };

  // Agents, LOB
  const agentMap = await upsertLookup(Agent, 'agentName', new Set(rows.map((r) => clean(r.agent))));
  const lobMap = await upsertLookup(LOB, 'categoryName', new Set(rows.map((r) => clean(r.category_name))));
  const carrierMap = await upsertLookup(Carrier, 'companyName', new Set(rows.map((r) => clean(r.company_name))));

  const userKey = (r) => [clean(r.firstname), clean(r.dob), clean(r.email)].join('|');
  const userCache = new Map();
  const accountCache = new Set();

  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);

    const newUsers = [];
    for (const r of chunk) {
      const k = userKey(r);
      if (!clean(r.firstname) || userCache.has(k)) continue;
      userCache.set(k, null);
      newUsers.push({
        updateOne: {
          filter: { firstName: clean(r.firstname), dob: toDate(r.dob), email: clean(r.email) },
          update: {
            $set: {
              address: clean(r.address),
              phone: clean(r.phone),
              state: clean(r.state),
              zip: clean(r.zip),
              gender: clean(r.gender),
              userType: clean(r.userType),
            },
          },
          upsert: true,
        },
      });
    }
    if (newUsers.length) await User.bulkWrite(newUsers);

    const emails = [...new Set(chunk.map((r) => clean(r.email)))];
    const userDocs = await User.find({ email: { $in: emails } }, { firstName: 1, dob: 1, email: 1 }).lean();
    for (const u of userDocs) {
      const k = [u.firstName, u.dob ? u.dob.toISOString().slice(0, 10) : '', u.email].join('|');
      userCache.set(k, u._id);
    }

    const accountOps = [];
    const policyOps = [];
    for (const r of chunk) {
      const userId = userCache.get(userKey(r));
      const policyNumber = clean(r.policy_number);
      if (!userId || !policyNumber) {
        stats.skipped++;
        continue;
      }
      const accName = clean(r.account_name);
      const accKey = userId + '|' + accName;
      if (accName && !accountCache.has(accKey)) {
        accountCache.add(accKey);
        accountOps.push({
          updateOne: {
            filter: { userId, accountName: accName },
            update: { $setOnInsert: { userId, accountName: accName } },
            upsert: true,
          },
        });
      }
      policyOps.push({
        updateOne: {
          filter: { policyNumber },
          update: {
            $set: {
              policyNumber,
              policyStartDate: toDate(r.policy_start_date),
              policyEndDate: toDate(r.policy_end_date),
              policyCategoryId: lobMap.get(clean(r.category_name)) || null,
              companyCollectionId: carrierMap.get(clean(r.company_name)) || null,
              userId,
              agentId: agentMap.get(clean(r.agent)) || null,
              premiumAmount: toNum(r.premium_amount),
            },
          },
          upsert: true,
        },
      });
    }
    if (accountOps.length) await Account.bulkWrite(accountOps);
    if (policyOps.length) {
      await Policy.bulkWrite(policyOps);
      stats.policiesUpserted += policyOps.length;
    }
  }

  stats.agents = agentMap.size;
  stats.lobs = lobMap.size;
  stats.carriers = carrierMap.size;
  stats.users = await User.countDocuments();
  stats.accounts = await Account.countDocuments();
  await mongoose.disconnect();
  return stats;
}

run()
  .then((stats) => parentPort.postMessage({ ok: true, stats }))
  .catch((err) => parentPort.postMessage({ ok: false, error: err.message }));
