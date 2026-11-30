import { useEffect, useState } from 'react';
import { convertEntry, fetchQueue, notifyEntry, staffError, studioTime, type QueueEntry, type WaitlistBoard } from '../../staff-api';

const states: Record<QueueEntry['status'], string> = { WAITING: 'În așteptare', NOTIFIED: 'Ofertă activă' };
const windows: Record<QueueEntry['window'], string> = { ANY: 'Toată ziua', MORNING: 'Dimineață', AFTERNOON: 'După-amiază' };

export function WaitlistManagementPage({ query, refreshCalendar }: {
  query: Record<string, string>; refreshCalendar: () => void;
}) {
  const [board, setBoard] = useState<WaitlistBoard | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<{ id: string; action: 'notify' | 'convert' }>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    fetchQueue({ ...query, view: 'day' }, abort.signal)
      .then(response => {
        if (abort.signal.aborted) return;
        setBoard(response);
        setLoadError('');
      })
      .catch(failure => {
        if (abort.signal.aborted) return;
        setBoard(null);
        setLoadError(staffError(failure));
      });
    return () => abort.abort();
  }, [query, revision]);

  useEffect(() => {
    const expiration = board?.entries.reduce((first, entry) =>
      entry.canConvert && entry.expiresAt ? Math.min(first, Date.parse(entry.expiresAt)) : first, Infinity);
    if (expiration === undefined || !Number.isFinite(expiration)) return;
    const timer = window.setTimeout(() => setRevision(value => value + 1), Math.max(1000, expiration - Date.now()));
    return () => window.clearTimeout(timer);
  }, [board]);

  async function act(id: string, action: 'notify' | 'convert') {
    setPending({ id, action });
    setError('');
    setMessage('');
    try {
      if (action === 'convert') {
        await convertEntry(id);
        setBoard(current => current && { ...current, entries: current.entries.filter(entry => entry.id !== id) });
        setMessage('Programarea a fost confirmată.');
      } else {
        const result = await notifyEntry(id);
        setMessage(result.notified ? 'Oferta a fost expediată.' : 'Expedierea nu este încă confirmată.');
      }
    } catch (failure) {
      setError(staffError(failure));
    } finally {
      if (action === 'convert') refreshCalendar();
      setPending(undefined);
      setRevision(value => value + 1);
    }
  }

  return <div className="staff-form">
    {loadError && <p className="staff-error" role="alert">{loadError}{' '}
      <button type="button" className="secondary-button" onClick={() => {
        setLoadError('');
        setRevision(value => value + 1);
      }}>Reîncearcă</button>
    </p>}
    {error && <p className="staff-error" role="alert">{error}</p>}
    {message && <p className="staff-notice" role="status">{message}</p>}
    {!board && !loadError && <p role="status">Se încarcă cererile și programările anulate…</p>}
    <div className="staff-columns staff-columns-combined staff-waitlist">
      <section className="staff-lane" aria-labelledby="waitlist-requests">
        <h3 id="waitlist-requests">Cereri în așteptare</h3>
        {board?.entries.length === 0 && <p className="staff-empty">Nu există cereri Waitlist pentru perioada selectată.</p>}
        {board?.entries.map(entry => <article className="staff-visit" key={entry.id}>
          <strong>{[entry.firstName, entry.lastName].filter(Boolean).join(' ') || 'Clientă'}</strong>
          <span>{entry.phone || '—'}</span>
          <span>{entry.email || '—'}</span>
          <span><span>{entry.service.name}</span> · <span>{entry.specialist.firstName}</span> · <time dateTime={entry.desiredDate}>{entry.desiredDate}</time></span>
          <span>{windows[entry.window]}</span>
          <span className="staff-badge">{states[entry.status]}</span>
          {entry.offeredStartAt && <span>Ora oferită {studioTime(entry.offeredStartAt)}</span>}
          {entry.expiresAt && <span>Expiră la {studioTime(entry.expiresAt)}</span>}
          {entry.notifiedAt && <span>Expediată la {studioTime(entry.notifiedAt)}</span>}
          <div className="staff-controls">
            {entry.canNotify && <button type="button" className="secondary-button" disabled={Boolean(pending)}
              onClick={() => void act(entry.id, 'notify')}>
              {pending?.id === entry.id && pending.action === 'notify' ? 'Se expediază…' : 'Trimite notificarea'}
            </button>}
            <button type="button" className="primary-button" disabled={Boolean(pending) || !entry.canConvert}
              onClick={() => void act(entry.id, 'convert')}>
              {pending?.id === entry.id && pending.action === 'convert' ? 'Se salvează…' : 'Confirmă programarea'}
            </button>
          </div>
        </article>)}
      </section>
      <section className="staff-lane" aria-labelledby="waitlist-cancellations">
        <h3 id="waitlist-cancellations">Programări anulate / Locuri eliberate</h3>
        {board?.cancelledAppointments.length === 0 && <p className="staff-empty">Nu există programări anulate pentru data și specialista selectate.</p>}
        {board?.cancelledAppointments.map(visit => <article className="staff-visit" key={visit.id}>
          <strong className="staff-visit-time">{studioTime(visit.startTime)}–{studioTime(visit.endTime)}</strong>
          <span>{visit.service.name}</span>
          <span>{visit.specialist.firstName}</span>
        </article>)}
      </section>
    </div>
  </div>;
}
