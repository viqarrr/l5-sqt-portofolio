const express = require('express');
const authService = require('../services/authService');

const router = express.Router();

router.post('/login', (req, res, next) => {
  try {
    const result = authService.login(req.body.username, req.body.password);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/register', (req, res, next) => {
  try {
    const user = authService.register(req.body.username, req.body.password);
    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
