const path = require('path');

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  dbPath: process.env.DB_PATH || path.join(__dirname, '..', 'data', 'tixnusa.db'),
  logPath: process.env.LOG_PATH || path.join(__dirname, '..', 'logs', 'app.log'),
  jwtSecret: process.env.JWT_SECRET || 'tixnusa-local-test-secret-do-not-use-in-prod',
  holdDurationSeconds: parseInt(process.env.HOLD_DURATION_SECONDS || '60', 10),
  expiryPollSeconds: parseInt(process.env.EXPIRY_POLL_SECONDS || '5', 10),
  concurrencyMode: process.env.CONCURRENCY_MODE === 'unsafe' ? 'unsafe' : 'safe',
  mockGateway: {
    outcome: process.env.MOCK_GATEWAY_OUTCOME || 'SUCCESS', // 'SUCCESS' | 'FAILED'
    delayMs: parseInt(process.env.MOCK_GATEWAY_DELAY_MS || '0', 10),
  },
  defaultTestPassword: process.env.DEFAULT_TEST_PASSWORD || 'TixNusaTest123!',
};

module.exports = config;
