require('dotenv').config();
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const routes = require('./routes');
const messageRoutes = require('./messageRoutes');
const scheduler = require('./scheduler');
const cpuMonitor = require('./cpuMonitor');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public'))); // upload page at "/"
app.use('/api', routes);
app.use('/api', messageRoutes);

// Real time CPU reading 
app.get('/api/health/cpu', (req, res) => res.json(cpuMonitor.getStatus()));

app.use((err, req, res, next) => res.status(400).json({ error: err.message }));

const PORT = process.env.PORT || 3000;
const FATAL_CONFIG_EXIT_CODE = 78; 

if (!process.env.MONGO_URI) {
  console.error('MONGO_URI is not set. Create a .env file in the project folder (copy .env.example to .env).');
  process.exit(FATAL_CONFIG_EXIT_CODE);
}

mongoose
  .connect(process.env.MONGO_URI)
  .then(async () => {
    const server = app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
    await scheduler.start();

    cpuMonitor.start(() => {
      if (!process.env.SUPERVISED) {
        console.error('[cpu] threshold hit but not running under the supervisor, so nothing would restart us. Use "npm start".');
        return;
      }
      scheduler.stop();
      server.close(() => process.exit(cpuMonitor.RESTART_EXIT_CODE));
      setTimeout(() => process.exit(cpuMonitor.RESTART_EXIT_CODE), 5000).unref(); // don't wait forever on open connections
    });
  })
  .catch((e) => {
    console.error('MongoDB connection failed:', e.message);
    process.exit(FATAL_CONFIG_EXIT_CODE);
  });
