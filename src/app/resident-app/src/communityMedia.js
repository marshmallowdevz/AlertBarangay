const BUCKET = 'community-media';
const MAX_BYTES = 40 * 1024 * 1024;

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const videoTypes = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp']);
const extensionTypes = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  '3gp': 'video/3gpp',
};

function getExtension(fileName) {
  const name = String(fileName || '');
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
}

function getFileContentType(file) {
  const declaredType = String(file?.type || '').toLowerCase();
  if (imageTypes.has(declaredType) || videoTypes.has(declaredType)) return declaredType;
  return extensionTypes[getExtension(file?.name)] || '';
}

export function getCommunityFileMediaType(file) {
  const contentType = getFileContentType(file);
  if (videoTypes.has(contentType)) return 'video';
  if (imageTypes.has(contentType)) return 'image';
  return '';
}

function createMediaId() {
  // randomUUID is unavailable on some mobile browsers served over local-network HTTP.
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();

  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function normalizeStoragePath(value) {
  return String(value || '').replace(/^\/+/, '');
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim());
}

function mediaKindFromPath(value) {
  const pathname = String(value || '').split('?')[0].toLowerCase();
  return /\.(mp4|mov|webm|3gp|m4v)$/.test(pathname) ? 'video' : 'image';
}

export function getCommunityPostMediaKind(post) {
  if (post.media_type === 'video' || post.media_type === 'image') return post.media_type;
  return [post.media_path, post.media_url].some((value) => mediaKindFromPath(value) === 'video')
    ? 'video'
    : 'image';
}

/** Checks a picked file before upload. Returns an error message, or "" when the file is fine. */
export function validateCommunityFile(file) {
  if (!file) return 'Choose a photo or video first.';
  const contentType = getFileContentType(file);
  if (!imageTypes.has(contentType) && !videoTypes.has(contentType)) {
    return 'Choose a JPEG, PNG, WebP, or GIF photo, or an MP4, WebM, MOV, or 3GP video.';
  }
  if (file.size > MAX_BYTES) return 'Community photos and videos can be up to 40 MB.';
  if (file.size === 0) return 'This file is empty. Choose another photo or video.';
  return '';
}

/** Turns Supabase storage/database errors from posting into a message a resident can act on. */
export function describeCommunityPostError(error) {
  const message = String(error?.message || error?.error || '');
  const code = String(error?.code || error?.statusCode || error?.status || '');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return "You're offline. Check your connection and try again.";
  }
  if (/bucket not found/i.test(message) || /column .*media_(path|type).* does not exist|could not find the .*media_(path|type)/i.test(message) || code === '42703' || code === 'PGRST204') {
    return 'Community posts are not set up on the server yet. Please tell the barangay administrator (community media setup is missing).';
  }
  if (/row-level security|violates row-level|permission denied|unauthorized/i.test(message) || code === '42501' || code === '403') {
    return 'Your account is not allowed to post right now. Only active resident accounts can share community posts.';
  }
  if (/exceeded the maximum allowed size|payload too large|entity too large/i.test(message) || code === '413') {
    return 'This file is too large. Community photos and videos can be up to 40 MB.';
  }
  if (/mime type|invalid_mime_type|not supported/i.test(message) || code === '415') {
    return 'This file type is not supported. Choose a JPEG, PNG, WebP, or GIF photo, or an MP4, WebM, MOV, or 3GP video.';
  }
  if (/jwt|session|not authenticated/i.test(message) || code === '401') {
    return 'Your session has expired. Sign in again, then share your post.';
  }
  if (/failed to fetch|network|load failed/i.test(message)) {
    return "We couldn't reach the server. Check your connection and try again.";
  }
  return message ? `Could not share your post: ${message}` : 'Could not share your post. Please try again.';
}

export async function uploadCommunityMedia(supabase, userId, file) {
  const invalid = validateCommunityFile(file);
  if (invalid) throw new Error(invalid);
  const contentType = getFileContentType(file);
  const isVideo = videoTypes.has(contentType);

  const extension = getExtension(file.name);
  const path = `${userId}/${createMediaId()}${extension ? `.${extension}` : ''}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType,
    upsert: false,
  });
  if (error) throw error;

  return { path, mediaType: isVideo ? 'video' : 'image' };
}

async function resolveStoredMedia(supabase, bucket, items) {
  const mediaPaths = [...new Set(items
    .flatMap((post) => [
      ...(Array.isArray(post.media_paths) ? post.media_paths : []),
      post.media_path,
    ])
    .filter((path) => path && !isHttpUrl(path))
    .map(normalizeStoragePath)
    .filter(Boolean))];
  const signedUrls = new Map();
  const signingErrors = [];
  let batchAvailable = false;

  if (mediaPaths.length) {
    try {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrls(mediaPaths, 86400);
      if (error) throw error;
      batchAvailable = Array.isArray(data);
      for (const [index, item] of (data || []).entries()) {
        const path = normalizeStoragePath(item?.path || mediaPaths[index]);
        const signedUrl = item?.signedUrl || item?.signedURL;
        if (path && signedUrl && !item?.error) signedUrls.set(path, signedUrl);
      }
    } catch (error) {
      signingErrors.push(error);
    }

    const missingPaths = batchAvailable
      ? mediaPaths.filter((path) => !signedUrls.has(path))
      : [];
    const retryResults = await Promise.all(missingPaths.map(async (path) => {
      try {
        const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 86400);
        if (error) throw error;
        const signedUrl = data?.signedUrl || data?.signedURL;
        if (!signedUrl) throw new Error("Storage returned no signed URL.");
        return { path, signedUrl };
      } catch (error) {
        return { path, error };
      }
    }));
    for (const result of retryResults) {
      if (result.signedUrl) signedUrls.set(result.path, result.signedUrl);
      else signingErrors.push(result.error);
    }
  }

  if (signingErrors.length) {
    console.warn(
      `Could not create signed URLs for ${signingErrors.length} media item(s) in the ${bucket} bucket.`,
      signingErrors[0],
    );
  }

  return items.map((post) => {
    const rawPath = String(post.media_path || '').trim();
    const path = normalizeStoragePath(rawPath);
    const legacyUrl = String(post.media_url || '').trim();
    const paths = Array.isArray(post.media_paths) && post.media_paths.length
      ? post.media_paths
      : rawPath
        ? [rawPath]
        : [];
    const types = Array.isArray(post.media_types) ? post.media_types : [];
    const mediaUrls = paths.map((mediaPath, index) => {
      const mediaPathString = String(mediaPath || '').trim();
      const normalizedPath = normalizeStoragePath(mediaPathString);
      const url = (isHttpUrl(mediaPathString) ? mediaPathString : '')
        || signedUrls.get(normalizedPath)
        || (normalizedPath === path ? legacyUrl : '');
      if (!url) return null;
      const type = ['image', 'video'].includes(types[index])
        ? types[index]
        : normalizedPath === path
          ? getCommunityPostMediaKind(post)
          : getCommunityPostMediaKind({ media_path: mediaPathString });
      return { url, type };
    }).filter(Boolean);
    const displayMediaUrl = mediaUrls[0]?.url
      || (isHttpUrl(rawPath) ? rawPath : '')
      || signedUrls.get(path)
      || legacyUrl;
    const displayMediaType = mediaUrls[0]?.type || getCommunityPostMediaKind(post);

    return {
      ...post,
      media_urls: mediaUrls,
      displayMediaType,
      displayMediaUrl,
    };
  });
}

export function resolveCommunityPosts(supabase, posts) {
  return resolveStoredMedia(supabase, BUCKET, posts);
}

export async function resolveIncidentReports(supabase, incidents, { userId, canReadAll = false } = {}) {
  const canRead = (incident) =>
    canReadAll
    || Boolean(userId && incident.reporter_id
      && String(incident.reporter_id).toLowerCase() === String(userId).toLowerCase());
  const readableIncidents = incidents.filter(canRead);
  const resolvedIncidents = await resolveStoredMedia(supabase, 'incident-media', readableIncidents);
  const resolvedById = new Map(resolvedIncidents.map((incident) => [incident.id, incident]));

  return incidents.map((incident) => {
    const resolved = resolvedById.get(incident.id);
    if (resolved) return resolved;
    return {
      ...incident,
      media_path: null,
      media_type: null,
      media_paths: [],
      media_types: [],
      media_urls: [],
      displayMediaUrl: '',
    };
  });
}

export async function removeCommunityMedia(supabase, path) {
  if (!path) return;
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) console.warn('Could not remove the unused community upload.', error);
}
