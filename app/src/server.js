const path = require('path');
const express = require('express');
const config = require('./config');
const { getDb, initSchema } = require('./db/database');
const { resetSeed } = require('./db/seed');
const { requestLogger } = require('./middleware/logger');
const { errorHandler } = require('./middleware/errorHandler');
const { startExpiryWorker, stopExpiryWorker } = require('./services/expiryWorker');

const authRoutes = require('./routes/authRoutes');
const eventRoutes = require('./routes/eventRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');

function createApp() {
  const db = getDb();
  initSchema(db);
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount === 0) {
    resetSeed(db);
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  app.use(requestLogger);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      concurrencyMode: config.concurrencyMode,
      holdDurationSeconds: config.holdDurationSeconds,
      mockGateway: config.mockGateway,
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'API endpoint not found.' });
  });

  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  const app = createApp();
  startExpiryWorker();
  const server = app.listen(config.port, '127.0.0.1', () => {
    console.log(`TixNusa SUT listening on http://127.0.0.1:${config.port} (mode=${config.concurrencyMode})`);
  });

  const shutdown = () => {
    stopExpiryWorker();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp };
