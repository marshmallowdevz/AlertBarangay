import { supabase } from './supabaseClient';
import { fetchJson } from '@/lib/fetch-json';

function toResident(row) {
  return {
    id: row.id,
    name: row.full_name?.trim() || 'Unnamed resident',
    avatarUrl: row.avatar_url || '',
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

// Loaded through the server (staff-checked), so the list doesn't depend on the profiles RLS
// policies being present in the database. Public account details only: no email or phone.
export async function listResidents() {
  const { residents } = await fetchJson('/api/official/residents');
  return (residents ?? []).map(toResident);
}

const POLL_MS = 30_000;

/**
 * Keeps the list fresh: realtime profile changes (needs migration 20261129100000 and the staff
 * read policy) plus a 30-second refresh as a fallback when realtime can't deliver them.
 */
export function subscribeToResidents(onChange) {
  const channel = supabase
    .channel('official-residents')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, onChange)
    .subscribe();
  const poll = window.setInterval(() => { if (document.visibilityState === 'visible') onChange(); }, POLL_MS);
  return () => {
    window.clearInterval(poll);
    supabase.removeChannel(channel);
  };
}
