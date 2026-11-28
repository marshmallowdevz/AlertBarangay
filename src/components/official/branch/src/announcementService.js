import { supabase } from './supabaseClient';

// Writes go through the server so it can check permissions and record who posted.
const API = '/api/official/announcements';
const FALLBACK_AUTHOR = 'Barangay';

function fromApi(row) {
  return { ...row, author: row.author?.name || FALLBACK_AUTHOR, author_role: row.author?.role ?? null };
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    cache: 'no-store',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The announcement request failed.');
  return result;
}

export async function listAnnouncements() {
  const { announcements } = await request(API);
  return (announcements ?? []).map(fromApi);
}

export async function createAnnouncement({ title, body }) {
  const { announcement } = await request(API, { method: 'POST', body: JSON.stringify({ title, body }) });
  return fromApi(announcement);
}

export async function updateAnnouncement({ id, title, body }) {
  const { announcement } = await request(`${API}/${id}`, { method: 'PATCH', body: JSON.stringify({ title, body }) });
  return fromApi(announcement);
}

export async function deleteAnnouncement(id) {
  await request(`${API}/${id}`, { method: 'DELETE' });
}

/**
 * Live changes from other dashboards. Realtime rows carry no author name, so callers
 * keep the name they already have for that announcement.
 */
export function subscribeToAnnouncements(onUpsert, onDelete, onError) {
  const channel = supabase
    .channel('public-announcements')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'announcements' }, ({ new: announcement }) => { if (announcement.is_published) onUpsert(announcement); })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'announcements' }, ({ new: announcement }) => {
      // An admin unpublishing a post removes it from the community feed.
      if (announcement.is_published) onUpsert(announcement);
      else onDelete(announcement.id);
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'announcements' }, ({ old: announcement }) => onDelete(announcement.id))
    .subscribe((status) => {
      if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
        onError?.(new Error(`Announcement updates are unavailable (${status.toLowerCase().replaceAll('_', ' ')}).`));
      }
    });

  return () => { supabase.removeChannel(channel); };
}
