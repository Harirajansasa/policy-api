const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { Worker } = require('worker_threads');
const { User, Policy } = require('./models');

const router = express.Router();

const uploadDir = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  dest: uploadDir,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(ext === '.csv' || ext === '.xlsx' || ext === '.xls' ? null : new Error('Only CSV/XLSX files allowed'), true);
  },
});

// Task 1.1 - Upload CSV/XLSX
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Attach a file in form field "file"' });

  const ext = path.extname(req.file.originalname).toLowerCase();
  const filePath = req.file.path + ext;
  fs.renameSync(req.file.path, filePath);

  const worker = new Worker(path.join(__dirname, 'uploadWorker.js'), {
    workerData: { filePath, mongoUri: process.env.MONGO_URI },
  });
  let done = false;
  const finish = (status, body) => {
    if (done) return;
    done = true;
    fs.unlink(filePath, () => {});
    res.status(status).json(body);
  };
  worker.on('message', (m) =>
    m.ok ? finish(200, { message: 'Upload processed', ...m.stats }) : finish(500, { error: m.error })
  );
  worker.on('error', (e) => finish(500, { error: e.message }));
  worker.on('exit', (code) => code !== 0 && finish(500, { error: 'Worker exited with code ' + code }));
});

// Task 1.2 - Search policy info by username (first name)
router.get('/policies/search', async (req, res) => {
  try {
    const username = (req.query.username || '').trim();
    if (!username) return res.status(400).json({ error: 'username query param is required' });
    const safe = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const users = await User.find({ firstName: new RegExp(safe, 'i') }).lean();
    const policies = await Policy.find({ userId: { $in: users.map((u) => u._id) } })
      .populate('userId', 'firstName email phone state zip userType')
      .populate('policyCategoryId', 'categoryName')
      .populate('companyCollectionId', 'companyName')
      .lean();
    res.json({ count: policies.length, policies });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Task 1.3 - Aggregated policies per user
// GET /api/policies/aggregate
router.get('/policies/aggregate', async (req, res) => {
  try {
    const data = await Policy.aggregate([
      {
        $group: {
          _id: '$userId',
          totalPolicies: { $sum: 1 },
          totalPremium: { $sum: { $ifNull: ['$premiumAmount', 0] } },
          policies: {
            $push: {
              policyNumber: '$policyNumber',
              startDate: '$policyStartDate',
              endDate: '$policyEndDate',
              premiumAmount: '$premiumAmount',
              categoryId: '$policyCategoryId',
              carrierId: '$companyCollectionId',
            },
          },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: '$user' },
      {
        $project: {
          _id: 0,
          userId: '$_id',
          firstName: '$user.firstName',
          email: '$user.email',
          totalPolicies: 1,
          totalPremium: { $round: ['$totalPremium', 2] },
          policies: 1,
        },
      },
      { $sort: { totalPolicies: -1, firstName: 1 } },
    ]);
    res.json({ count: data.length, users: data });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
