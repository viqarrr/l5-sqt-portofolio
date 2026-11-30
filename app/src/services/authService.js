const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { getDb } = require('../db/database');
const { hashPassword, verifyPassword } = require('../db/seed');

function login(username, password) {
  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    const err = new Error('Username and password are required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const db = getDb();
  const user = db.prepare('SELECT user_id, username, password_hash, role FROM users WHERE username = ?').get(username.trim().toLowerCase());
  if (!user || !verifyPassword(password, user.password_hash)) {
    const err = new Error('Invalid username or password.');
    err.statusCode = 401;
    err.code = 'INVALID_CREDENTIALS';
    throw err;
  }

  const token = jwt.sign(
    { user_id: user.user_id, username: user.username, role: user.role },
    config.jwtSecret,
    { expiresIn: '2h' }
  );

  return {
    token,
    user: {
      user_id: user.user_id,
      username: user.username,
      role: user.role,
    },
  };
}

function register(username, password) {
  if (!username || typeof username !== 'string' || username.trim().length < 3 || username.trim().length > 40) {
    const err = new Error('Username must be between 3 and 40 characters.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(username.trim())) {
    const err = new Error('Username may only contain letters, numbers, underscores, and hyphens.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    const err = new Error('Password must be at least 8 characters.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const cleanUsername = username.trim().toLowerCase();
  const db = getDb();
  const existing = db.prepare('SELECT user_id FROM users WHERE username = ?').get(cleanUsername);
  if (existing) {
    const err = new Error('Username is already taken.');
    err.statusCode = 409;
    err.code = 'USERNAME_EXISTS';
    throw err;
  }

  const userId = `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.prepare(
    'INSERT INTO users (user_id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, cleanUsername, passwordHash, 'USER', now);

  return {
    user_id: userId,
    username: cleanUsername,
    role: 'USER',
  };
}

module.exports = { login, register };
