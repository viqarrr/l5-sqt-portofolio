const express = require('express');
const { authenticate, requireAdmin } = require('../middleware/auth');
const adminService = require('../services/adminService');

const router = express.Router();

router.use(authenticate, requireAdmin);

router.post('/events', (req, res, next) => {
  try {
    const event = adminService.createEvent(req.body);
    res.status(201).json({ event });
  } catch (err) {
    next(err);
  }
});

router.post('/categories', (req, res, next) => {
  try {
    const category = adminService.createCategory(req.body);
    res.status(201).json({ category });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-seed', (_req, res, next) => {
  try {
    const result = adminService.performSeedReset();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/mock-gateway', (req, res, next) => {
  try {
    const result = adminService.updateMockGateway(req.body);
    res.json({ mockGateway: result });
  } catch (err) {
    next(err);
  }
});

router.post('/config', (req, res, next) => {
  try {
    const result = adminService.updateRuntimeConfig(req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', (req, res, next) => {
  try {
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit || '100', 10)));
    res.json({ audit_logs: adminService.getAuditLogs(limit) });
  } catch (err) {
    next(err);
  }
});

router.get('/exceptions', (_req, res, next) => {
  try {
    res.json({ payment_exceptions: adminService.getPaymentExceptions() });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
