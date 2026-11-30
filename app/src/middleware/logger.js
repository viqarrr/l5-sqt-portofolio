const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');

function ensureLogDir() {
  const dir = path.dirname(config.logPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function writeLog(entry) {
  ensureLogDir();
  const record = {
    timestamp: new Date().toISOString(),
    ...entry,
  };
  fs.appendFileSync(config.logPath, JSON.stringify(record) + '\n', 'utf8');
}

function requestLogger(req, res, next) {
  const requestId = crypto.randomUUID();
  req.requestId = requestId;
  const start = Date.now();
  res.on('finish', () => {
    writeLog({
      type: 'HTTP_REQUEST',
      request_id: requestId,
      method: req.method,
      path: req.originalUrl,
      status_code: res.statusCode,
      user_id: req.user ? req.user.user_id : null,
      duration_ms: Date.now() - start,
    });
  });
  next();
}

module.exports = { writeLog, requestLogger };
