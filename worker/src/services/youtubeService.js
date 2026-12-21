export function parseYouTubeUrl(input) {
  if (!input || typeof input !== 'string') {
    return { valid: false, reason: 'Please provide a YouTube video URL.' };
  }

  const urlMatch = input.match(
    /https?:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\/[^\s]+/i
  );
  const candidate = urlMatch ? urlMatch[0] : input.trim();

  let url;
  try {
    url = new URL(candidate);
  } catch {
    return { valid: false, reason: 'Invalid YouTube URL.' };
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  let videoId = null;

  if (host === 'youtu.be') {
    videoId = url.pathname.split('/').filter(Boolean)[0] || null;
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v');
    } else {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed') {
        videoId = parts[1] || null;
      }
    }
  } else {
    return { valid: false, reason: 'Not a YouTube URL.' };
  }

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return {
      valid: false,
      reason: 'Please send a valid YouTube video link (playlists/channels without a video are not supported).',
    };
  }

  return {
    valid: true,
    videoId,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

export async function getYouTubeVideoMetadata(videoId) {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;

  const res = await fetch(oembedUrl, {
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error('YouTube video not found or embedding is disabled for this video.');
  }

  const data = await res.json();
  return {
    id: videoId,
    uri: watchUrl,
    name: data.title || 'YouTube Video',
    artists: data.author_name || 'YouTube',
    album: 'YouTube',
    albumArtUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    durationMs: 0,
    explicit: false,
    externalUrl: watchUrl,
  };
}

