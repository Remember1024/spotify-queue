import { config } from '../config.js';
import { getAllSettings, updateSettings } from '../database/db.js';

/**
 * Validates incoming Fossabot $(customapi ...) requests using the official
 * single-use x-fossabot-customapitoken validation & context mechanism.
 * Never trusts username or moderator status from query parameters.
 */
export async function verifyFossabotRequest(req, res, next) {
  try {
    const settings = getAllSettings();
    if (!settings.fossabot_enabled) {
      return res.status(503).type('text/plain').send('Fossabot integration is currently disabled.');
    }

    const token = req.get('x-fossabot-customapitoken');
    if (!token || typeof token !== 'string' || token.length < 8 || token.length > 512) {
      return res.status(401).type('text/plain').send('Unauthorized: Missing or invalid Fossabot token.');
    }

    const provider = (req.get('x-fossabot-channelprovider') || '').toLowerCase();
    if (provider && provider !== 'twitch') {
      return res.status(403).type('text/plain').send('Unsupported platform. Twitch only.');
    }

    const channelLogin = (req.get('x-fossabot-channellogin') || '').trim().toLowerCase();
    const channelProviderId = (req.get('x-fossabot-channelproviderid') || '').trim();

    if (config.fossabot.channelLogin && channelLogin !== config.fossabot.channelLogin) {
      return res.status(403).type('text/plain').send('Unauthorized Twitch channel.');
    }

    if (config.fossabot.channelId && channelProviderId && channelProviderId !== config.fossabot.channelId) {
      return res.status(403).type('text/plain').send('Unauthorized Twitch channel ID.');
    }

    // Step 1: Validate single-use token with Fossabot API
    const validateUrl = `${config.fossabot.apiBase}/customapi/validate/${encodeURIComponent(token)}`;
    const validateRes = await fetch(validateUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });

    if (!validateRes.ok) {
      return res.status(401).type('text/plain').send('Unauthorized: Fossabot token validation failed.');
    }

    const validateData = await validateRes.json().catch(() => null);
    if (!validateData?.context_url) {
      return res.status(401).type('text/plain').send('Unauthorized: Invalid Fossabot validation response.');
    }

    // Step 2: Fetch verified context JSON (user, roles, channel)
    let contextData = null;
    try {
      const contextRes = await fetch(validateData.context_url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      });
      if (contextRes.ok) {
        contextData = await contextRes.json().catch(() => null);
      }
    } catch {
      contextData = null;
    }

    // Extract verified channel & user info from contextData, falling back to Fossabot-signed headers
    const verifiedChannelLogin = (
      contextData?.channel?.login ||
      channelLogin ||
      ''
    ).toLowerCase();

    if (config.fossabot.channelLogin && verifiedChannelLogin !== config.fossabot.channelLogin) {
      return res.status(403).type('text/plain').send('Unauthorized Twitch channel.');
    }

    const contextUser = contextData?.message?.user || contextData?.user || null;
    const userLogin = (
      contextUser?.login ||
      req.get('x-fossabot-message-userlogin') ||
      ''
    ).trim().toLowerCase();

    const userDisplay = (
      contextUser?.display_name ||
      contextUser?.displayName ||
      req.get('x-fossabot-message-userdisplayname') ||
      userLogin
    ).trim();

    const userId = String(
      contextUser?.provider_id ||
      contextUser?.id ||
      req.get('x-fossabot-message-userproviderid') ||
      ''
    );

    const roles = Array.isArray(contextUser?.roles)
      ? contextUser.roles.map((r) => String(r?.name || r).toLowerCase())
      : [];

    const isBroadcaster =
      roles.includes('broadcaster') ||
      (verifiedChannelLogin && userLogin === verifiedChannelLogin);
    const isModerator =
      isBroadcaster ||
      roles.includes('moderator') ||
      roles.includes('mod') ||
      roles.includes('admin');

    updateSettings({ last_fossabot_event_at: Date.now() });

    req.fossabot = {
      channelLogin: verifiedChannelLogin,
      userLogin,
      userDisplay,
      userId: userId || null,
      roles,
      isBroadcaster,
      isModerator,
    };

    return next();
  } catch (err) {
    console.error('[FossabotAuth] Verification error:', err.message);
    return res.status(502).type('text/plain').send('Unable to verify Fossabot request right now.');
  }
}

