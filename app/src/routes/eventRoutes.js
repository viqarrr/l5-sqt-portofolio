const express = require('express');
const eventService = require('../services/eventService');

const router = express.Router();

router.get('/', (_req, res, next) => {
  try {
    res.json({ events: eventService.listEvents() });
  } catch (err) {
    next(err);
  }
});

router.get('/:eventId', (req, res, next) => {
  try {
    const ev = eventService.getEventById(req.params.eventId);
    if (!ev) {
      return res.status(404).json({ error: 'EVENT_NOT_FOUND', message: 'Event not found.' });
    }
    return res.json({ event: ev });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
