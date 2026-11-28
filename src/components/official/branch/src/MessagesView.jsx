import './Official.css';
import { Messenger } from '@/components/messages/messenger/messenger';

/**
 * Messenger-style direct messages with residents. Each report also keeps its own
 * private thread in Reports ("Messages with the resident").
 */
export default function MessagesView({ userId, request, onOpenIncident }) {
  if (!userId) {
    return <section className="card"><p className="empty">Sign in with your official account to message residents.</p></section>;
  }
  return (
    <section className="official-dm" aria-label="Messages">
      <Messenger viewerId={userId} viewerRole="official" request={request} onOpenIncident={onOpenIncident} />
    </section>
  );
}
