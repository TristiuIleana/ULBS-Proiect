import { FormEvent, useEffect, useState } from 'react';
import { deleteScheduleException, fetchScheduleExceptions, fetchWeeklySchedules, saveScheduleException, staffError,
  type ScheduleException, type WeeklySchedule } from '../../staff-api';

const weekdays = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest' }).format(new Date());

export function StaffSchedulePage() {
  const [staff, setStaff] = useState<WeeklySchedule[]>([]);
  const [specialistId, setSpecialistId] = useState('');
  const [fromDate, setFromDate] = useState(today());
  const [toDate, setToDate] = useState(today());
  const [kind, setKind] = useState<'CLOSED' | 'SHORT_SHIFT'>('CLOSED');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('14:00');
  const [reason, setReason] = useState('');
  const [exceptions, setExceptions] = useState<ScheduleException[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    fetchWeeklySchedules(abort.signal).then(value => {
      if (abort.signal.aborted) return;
      setStaff(value.specialists);
      setSpecialistId(current => current || value.specialists[0]?.id || '');
    }).catch(failure => { if (!abort.signal.aborted) setError(staffError(failure)); });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    if (!specialistId || fromDate > toDate) { setExceptions([]); return; }
    const abort = new AbortController();
    fetchScheduleExceptions(specialistId, fromDate, toDate, abort.signal)
      .then(value => { if (!abort.signal.aborted) setExceptions(value.exceptions); })
      .catch(failure => { if (!abort.signal.aborted) setError(staffError(failure)); });
    return () => abort.abort();
  }, [specialistId, fromDate, toDate, revision]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await saveScheduleException({ specialistId, fromDate, toDate, kind, reason, ...(kind === 'SHORT_SHIFT' ? { startTime, endTime } : {}) });
      setNotice(`Excepția a fost salvată pentru ${result.saved} ${result.saved === 1 ? 'zi' : 'zile'}.`);
      setRevision(value => value + 1);
    } catch (failure) { setError(staffError(failure)); }
    finally { setBusy(false); }
  }
  async function remove(date: string) {
    setBusy(true); setError(''); setNotice('');
    try { await deleteScheduleException(specialistId, date); setNotice('Excepția a fost ștearsă.'); setRevision(value => value + 1); }
    catch (failure) { setError(staffError(failure)); }
    finally { setBusy(false); }
  }
  const selected = staff.find(person => person.id === specialistId);
  return <main className="staff-page staff-schedules">
    <header className="staff-row"><div><h1>Program personal</h1><p>Orarul săptămânal aprobat și excepțiile aplicate pe perioade.</p></div>
      <label className="field">Specialistă<select aria-label="Specialistă" value={specialistId} onChange={event => setSpecialistId(event.target.value)}>
        {staff.map(person => <option key={person.id} value={person.id}>{person.firstName}</option>)}
      </select></label>
    </header>
    {error && <p className="staff-error" role="alert">{error}</p>}{notice && <p className="staff-notice" role="status">{notice}</p>}
    {!selected && <p role="status">Se încarcă programul…</p>}
    {selected && <section className="card staff-workspace"><h2>Program săptămânal · {selected.firstName}</h2>
      <div className="staff-schedule-grid" role="table" aria-label={`Program săptămânal ${selected.firstName}`}>
        {weekdays.map((day, index) => {
          const schedule = selected.schedules.find(entry => entry.dayOfWeek === index);
          return <div className="staff-schedule-row" role="row" key={day}>
            <strong role="cell">{day}</strong><span role="cell">{schedule?.isWorking ? `${schedule.startTime}–${schedule.endTime}` : 'Zi liberă'}</span>
          </div>;
        })}
      </div>
    </section>}
    <section className="card staff-workspace">
      <div><h2>Adaugă o excepție</h2><p>Zi liberă, concediu sau program scurt pentru una ori mai multe zile.</p></div>
      <form className="staff-form" onSubmit={event => void submit(event)}>
        <div className="staff-fields">
          <label className="field">De la<input type="date" required value={fromDate} onChange={event => setFromDate(event.target.value)} /></label>
          <label className="field">Până la<input type="date" required min={fromDate} value={toDate} onChange={event => setToDate(event.target.value)} /></label>
        </div>
        <label className="field">Tip<select value={kind} onChange={event => setKind(event.target.value as typeof kind)}>
          <option value="CLOSED">Zi liberă / concediu</option><option value="SHORT_SHIFT">Program scurt</option>
        </select></label>
        {kind === 'SHORT_SHIFT' && <div className="staff-fields">
          <label className="field">Începe la<input type="time" required value={startTime} onChange={event => setStartTime(event.target.value)} /></label>
          <label className="field">Se termină la<input type="time" required value={endTime} onChange={event => setEndTime(event.target.value)} /></label>
        </div>}
        <label className="field">Motiv<input maxLength={160} value={reason} onChange={event => setReason(event.target.value)} placeholder="Ex. concediu" /></label>
        <button className="primary-button" disabled={busy || !selected || fromDate > toDate}>{busy ? 'Se salvează…' : 'Salvează excepția'}</button>
      </form>
    </section>
    <section className="card staff-workspace"><h2>Excepții · {fromDate} – {toDate}</h2>
      {!exceptions.length ? <p className="staff-empty">Nu există excepții în intervalul selectat.</p> : exceptions.map(item =>
        <article className="staff-visit" key={item.date}><div className="staff-row"><div><strong>{item.date}</strong>
          <p>{item.isWorking ? `Program scurt · ${item.startTime}–${item.endTime}` : 'Zi liberă'}{item.reason ? ` · ${item.reason}` : ''}</p></div>
          <button className="secondary-button" disabled={busy} onClick={() => void remove(item.date)}>Șterge excepția</button>
        </div></article>)}
    </section>
  </main>;
}
