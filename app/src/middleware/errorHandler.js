const { writeLog } = require('./logger');

function errorHandler(err, req, res, _next) {
  const status = err.statusCode || 500;
  const code = err.code || (status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  writeLog({
    type: 'ERROR',
    request_id: req.requestId || null,
    status_code: status,
    code,
    message: err.message,
  });
  res.status(status).json({
    error: code,
    message: status === 500 ? 'An unexpected internal error occurred.' : err.message,
  });
}

module.exports = { errorHandler };
