import { Router } from 'express';
import { requireAdmin } from '../middleware/auth.js';
import {
  addSongRequest,
  castSkipVote,
  clearPendingRequests,
  getPendingQueue,
  getRequestHistory,
  getUserRules,
  removeSongRequest,
  RequestRuleError,
  setUserRule,
} from '../services/queueService.js';
import { SpotifyApiError } from '../services/spotifyService.js';

const router = Router();

router.get('/', requireAdmin, (req, res) => {
  return res.json({
    queue: getPendingQueue(),
  });
});

router.get('/queue', (req, res) => {
  return res.json({
    queue: getPendingQueue(),
  });
});

router.get('/history', requireAdmin, (req, res) => {
  const limit = Number.parseInt(String(req.query.limit || '50'), 10);
  return res.json({
    history: getRequestHistory(limit),
  });
});

router.post('/add', requireAdmin, async (req, res) => {
  try {
    const { url, requestedBy } = req.body || {};
    const result = await addSongRequest({
      urlOrUri: url,
      requesterLogin: requestedBy || 'streamer',
      requesterDisplay: requestedBy || 'Streamer',
      isModerator: true,
      bypassRules: true,
    });
    return res.status(201).json(result);
  } catch (err) {
    if (err instanceof RequestRuleError || err instanceof SpotifyApiError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Failed to add song request.' });
  }
});

router.post('/clear', requireAdmin, (req, res) => {
  const cleared = clearPendingRequests('dashboard');
  return res.json({ cleared });
});

router.post('/skip', requireAdmin, async (req, res) => {
  try {
    const result = await castSkipVote({
      voterLogin: 'streamer',
      voterDisplay: 'Streamer',
      isModerator: true,
      forceSkip: true,
    });
    return res.json(result);
  } catch (err) {
    if (err instanceof RequestRuleError || err instanceof SpotifyApiError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Failed to skip track.' });
  }
});

router.get('/user-rules', requireAdmin, (req, res) => {
  return res.json({ rules: getUserRules() });
});

router.post('/user-rules', requireAdmin, (req, res) => {
  try {
    const { userLogin, rule, note } = req.body || {};
    const rules = setUserRule(userLogin, rule, note);
    return res.json({ rules });
  } catch (err) {
    if (err instanceof RequestRuleError) {
      return res.status(err.status).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Failed to update user rule.' });
  }
});

router.delete('/:id', requireAdmin, (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }
    const removed = removeSongRequest(id, 'dashboard');
    return res.json({ removed });
  } catch (err) {
    if (err instanceof RequestRuleError) {
      return res.status(err.status).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Failed to remove song request.' });
  }
});

export default router;

