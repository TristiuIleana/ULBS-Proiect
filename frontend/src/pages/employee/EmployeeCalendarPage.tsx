import { FormEvent, useEffect, useMemo, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import roLocale from '@fullcalendar/core/locales/ro';
import timeGridPlugin from '@fullcalendar/timegrid';
import luxonPlugin from '@fullcalendar/luxon3';
import { fetchCalendar, calendarUrl, dayLabel, shiftDate, staffError, studioDate, studioTime, studioZone,
  fetchIcalSubscription, regenerateIcalSubscription, visitAction, visitLabels, type Appointment, type Staff,
  createTimeBlock, deleteTimeBlock, type StaffCalendar, type StaffSpecialist, type View } from '../../staff-api';
import { StaffDialog } from '../../components/staff/StaffDialog';
import { DeskBookingForm } from '../admin/DeskBookingForm';
import { WaitlistManagementPage } from '../admin/WaitlistManagementPage';

type Dialog = { type: 'detail' | 'move'; appointment: Appointment } | { type: 'create' | 'waitlist' | 'ical' | 'block' };
const plugins = [timeGridPlugin, luxonPlugin];
const calendarDateFormat = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short', year: 'numeric',
});
const shortCalendarDateFormat = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'UTC', day: 'numeric', month: 'short',
});
const contactName = (appointment: Appointment) =>
  [appointment.contact.firstName, appointment.contact.lastName].filter(Boolean).join(' ') || 'Clientă';

export function EmployeeCalendarPage({ staff, reception = false }: { staff: Staff; reception?: boolean }) {
  const [today, setToday] = useState(studioDate);
  const [date, setDate] = useState(today);
  const [view, setView] = useState<View>('day');
  const [specialistId, setSpecialist] = useState('');
  const [calendar, setCalendar] = useState<StaffCalendar | null>(null);
  const [specialists, setSpecialists] = useState<StaffSpecialist[]>([]);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [pending, setPending] = useState(false);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [subscriptionUrl, setSubscriptionUrl] = useState('');
  const [subscriptionError, setSubscriptionError] = useState('');
  const [subscriptionNotice, setSubscriptionNotice] = useState('');
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const query = useMemo(() => ({ date, view, ...(specialistId ? { specialistId } : {}) }), [date, view, specialistId]);

  useEffect(() => {
    const updateToday = () => setToday(studioDate());
    const timer = window.setInterval(updateToday, 60_000);
    window.addEventListener('focus', updateToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', updateToday);
    };
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    setError('');
    fetchCalendar(reception, query, abort.signal).then(result => {
      setCalendar(result);
      if (!specialistId) setSpecialists(result.specialists);
    }).catch(failure => { if (!abort.signal.aborted) setError(staffError(failure)); });
    return () => abort.abort();
  }, [reception, query, revision, specialistId]);

  useEffect(() => {
    const next = calendar?.appointments.reduce((end, row) => {
      const deadline = reception && row.status === 'CONFIRMED' ? Date.parse(row.endTime) : row.exportUntil;
      return Math.min(end, deadline ?? Infinity);
    }, Infinity);
    if (next === undefined || !Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setRevision(value => value + 1),
      Math.max(1_000, Math.min(next - Date.now(), 2_147_483_647)));
    return () => window.clearTimeout(timer);
  }, [calendar, reception]);

  useEffect(() => {
    if (dialog?.type !== 'ical') return;
    const abort = new AbortController();
    setSubscriptionUrl('');
    setSubscriptionError('');
    setSubscriptionNotice('');
    fetchIcalSubscription(abort.signal).then(result => setSubscriptionUrl(result.url))
      .catch(failure => { if (!abort.signal.aborted) setSubscriptionError(staffError(failure)); });
    return () => abort.abort();
  }, [dialog]);

  function selectDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value === date) return;
    setCalendar(null);
    setDate(value);
  }

  function selectView(value: View) {
    if (value === view) return;
    setCalendar(null);
    setView(value);
  }

  function open(value: Dialog | null) {
    setDialog(value);
    setDialogError('');
    setCancelConfirm(false);
  }

  function saved(message = 'Programarea a fost actualizată.') {
    open(null);
    setNotice(message);
    setRevision(value => value + 1);
  }

  async function action(appointment: Appointment, command: 'no-show' | 'cancel') {
    setPending(true);
    setDialogError('');
    try {
      await visitAction(reception, appointment.id, command);
      saved();
    } catch (failure) {
      setDialogError(staffError(failure));
    } finally {
      setPending(false);
    }
  }

  async function removeTimeBlock(id: string) {
    setPending(true); setError(''); setNotice('');
    try { await deleteTimeBlock(id); setNotice('Blocarea a fost ștearsă.'); setRevision(value => value + 1); }
    catch (failure) { setError(staffError(failure)); }
    finally { setPending(false); }
  }

  async function copySubscriptionUrl() {
    setSubscriptionNotice('');
    try {
      await navigator.clipboard.writeText(subscriptionUrl);
      setSubscriptionNotice('URL copiat');
      setSubscriptionError('');
    } catch {
      setSubscriptionError('Clipboardul nu este disponibil. Selectează și copiază URL-ul afișat.');
    }
  }

  async function rotateSubscriptionUrl() {
    if (!window.confirm('Generezi un URL nou? Linkul existent va înceta să funcționeze.')) return;
    setSubscriptionBusy(true);
    setSubscriptionNotice('');
    setSubscriptionError('');
    try {
      setSubscriptionUrl((await regenerateIcalSubscription()).url);
      setSubscriptionNotice('URL-ul de abonare a fost regenerat.');
    } catch (failure) {
      setSubscriptionError(staffError(failure));
    } finally {
      setSubscriptionBusy(false);
    }
  }

  const dayStep = view === 'week' ? 7 : 1;
  const receptionWeek = reception && view === 'week';
  const isToday = date === today;
  const selectedDate = new Date(`${date}T00:00:00Z`);
  const dateLabel = calendarDateFormat.format(selectedDate);
  const shortDateLabel = shortCalendarDateFormat.format(selectedDate);
  const snapshot = dialog && 'appointment' in dialog ? dialog.appointment : null;
  const selected = calendar?.appointments.find(appointment => appointment.id === snapshot?.id) ?? snapshot;
  const now = Date.now();
  const mayManage = reception && selected?.status === 'CONFIRMED' && Date.parse(selected.endTime) > now;
  const mayMark = selected?.canMarkNoShow && studioDate(new Date(selected.endTime)) === studioDate();
  const canDownload = calendar?.appointments.some(row => reception
    ? row.status === 'CONFIRMED' : row.exportUntil !== null && row.exportUntil > now);
  const visitLabel = (status: Appointment['status']) => !reception && status === 'PENDING_CONFIRMATION'
    ? 'Programată · în așteptarea confirmării' : visitLabels[status];
  const splitStageLabel = (stage: Appointment['stages'][number]) =>
    `${studioTime(stage.startTime)}–${studioTime(stage.endTime)} ${stage.isBusy ? 'Ocupat' : 'Liber'}`;

  return <main className={`staff-page ${reception ? 'staff-reception' : ''}`}>
    <header className="studio-header card staff-row">
      <div><span className="staff-brand">Beauty Studio</span>
        <h1>{reception ? 'Calendar Recepție' : 'Programările mele'}</h1>
        <p>{staff.firstName} · {staff.role === 'ADMIN' ? 'Administratoare' : 'Specialistă Make-up'}</p>
      </div>
      {reception && <button className="primary-button" disabled={!specialists.length}
        onClick={() => open({ type: 'create' })}>Programare nouă</button>}
    </header>
    <section className="card staff-workspace" aria-label="Calendar">
      <div className="staff-row">
        <div className="staff-controls staff-date-navigation" role="group" aria-label="Perioada calendarului">
          <button className="secondary-button" aria-label="Perioada anterioară" onClick={() => selectDate(shiftDate(date, -dayStep))}>‹</button>
          <button className="secondary-button" disabled={isToday} title={isToday ? undefined : 'Revino la astăzi'}
            onClick={() => selectDate(studioDate())}>{isToday ? `Astăzi, ${shortDateLabel}` : shortDateLabel}</button>
          <button className="secondary-button" aria-label="Perioada următoare" onClick={() => selectDate(shiftDate(date, dayStep))}>›</button>
          <div className="staff-controls staff-date-value">
            <label className="field"><span className="sr-only">Data calendarului</span>
              <input type="date" value={date} onChange={event => selectDate(event.target.value)} />
            </label>
            <p role="status"><strong>
              {isToday && 'Astăzi · '}
              <time dateTime={date}>{dateLabel.charAt(0).toLocaleUpperCase('ro-RO') + dateLabel.slice(1)}</time>
            </strong></p>
          </div>
        </div>
        <div className="staff-controls" aria-label="Vizualizare">
          <button className="secondary-button" aria-pressed={view === 'day'} onClick={() => selectView('day')}>Zi</button>
          <button className="secondary-button" aria-pressed={view === 'week'} onClick={() => selectView('week')}>Săptămână</button>
        </div>
      </div>
      <div className="staff-row">
        <div className="staff-controls">
          {reception && <label className="field"><span className="sr-only">Filtru specialistă</span>
            <select value={specialistId} onChange={event => { setCalendar(null); setSpecialist(event.target.value); }}>
              <option value="">Ambele specialiste</option>
              {specialists.map(person => <option key={person.id} value={person.id}>{person.firstName}</option>)}
            </select>
          </label>}
        </div>
        <div className="staff-controls">
          {reception && <button className="secondary-button" onClick={() => open({ type: 'block' })}>Blochează interval</button>}
          {reception && <button className="secondary-button" onClick={() => open({ type: 'waitlist' })}>Waitlist</button>}
          <button className="secondary-button" onClick={() => open({ type: 'ical' })}>Abonare iCal</button>
          {canDownload
            ? <a className="secondary-button staff-download" href={calendarUrl(reception, '/calendar.ics', query)} download>Descarcă .ics</a>
            : <button className="secondary-button" disabled>Descarcă .ics</button>}
        </div>
      </div>
      {notice && <p role="status" className="staff-notice">{notice}</p>}
      {error && <p role="alert" className="staff-error">{error} <button className="secondary-button"
        onClick={() => setRevision(value => value + 1)}>Reîncearcă</button></p>}
      {!calendar && !error && <p role="status">Se încarcă programările…</p>}
      {calendar?.fullDays.map(day => <p key={`${day.specialistId}-${day.date}`} className="staff-full">
        <strong>Zi Full · {dayLabel(day.date)} · {specialists.find(person => person.id === day.specialistId)?.firstName}</strong>
        {' '}Anularea și reprogramarea se fac prin salon în Zi Full.
      </p>)}
      {calendar && <div className={`staff-columns ${!receptionWeek && calendar.specialists.length === 2 ? 'staff-columns-combined' : ''}`}>
        {calendar.specialists.map(person => {
          const rows = calendar.appointments.filter(row =>
            row.specialistId === person.id && (!receptionWeek || row.status !== 'CANCELLED'));
          return <section key={person.id} className={`staff-lane ${receptionWeek ? 'staff-lane-week' : ''}`}
            aria-label={`Agenda ${person.firstName}`}>
            <h2>{reception ? person.firstName : dayLabel(date)}</h2>
            {rows.length === 0 && <p className="staff-empty">Nicio programare în perioada selectată.</p>}
            {(calendar.timeBlocks ?? []).filter(block => block.specialistId === person.id).map(block => <article className="staff-visit staff-time-block" key={block.id}>
              <span className="staff-visit-time">{dayLabel(studioDate(new Date(block.startTime)))} · {studioTime(block.startTime)}–{studioTime(block.endTime)}</span>
              <strong>Interval blocat</strong><span>{block.reason}</span>
              {reception && <button className="secondary-button" disabled={pending} onClick={() => void removeTimeBlock(block.id)}>Șterge blocarea</button>}
            </article>)}
            {view === 'week' ? <FullCalendar key={date} plugins={plugins} locale={roLocale} timeZone={studioZone}
              initialDate={date} initialView="timeGridWeek" firstDay={1} headerToolbar={false} allDaySlot={false}
              slotMinTime="09:00:00" slotMaxTime="19:00:00" height="auto" eventMinHeight={34}
              slotEventOverlap={!receptionWeek}
              events={rows.map(row => ({
                id: row.id, start: row.startTime, end: row.endTime,
                title: receptionWeek ? row.service.name : `${row.service.name} · ${contactName(row)}`,
                className: `staff-event-${row.status}`, extendedProps: { appointment: row },
              }))}
              eventContent={info => {
                const appointment = info.event.extendedProps.appointment as Appointment;
                const title = receptionWeek
                  ? `${studioTime(appointment.startTime)}–${studioTime(appointment.endTime)} · ${appointment.service.name} · ${contactName(appointment)} · ${visitLabel(appointment.status)}`
                  : undefined;
                return <button type="button" className="staff-event" title={title}
                  onClick={() => open({ type: 'detail', appointment })}>
                  <span>{receptionWeek ? studioTime(appointment.startTime) : info.timeText}</span>
                  <strong>{info.event.title}</strong>
                </button>;
              }} /> : rows.map(row => <button className="staff-visit staff-visit-button" key={row.id}
              onClick={() => open({ type: 'detail', appointment: row })}>
              <span className="staff-visit-time">{studioTime(row.startTime)}–{studioTime(row.endTime)}</span>
              <strong>{row.service.name}</strong><span>{contactName(row)}</span>
              <span className="staff-badge" data-status={row.status}>{visitLabel(row.status)}</span>
              {row.stages.length > 1 && <span className="staff-stages">{row.stages.map(stage => <span
                key={stage.startTime} data-busy={stage.isBusy}>{splitStageLabel(stage)}</span>)}</span>}
            </button>)}
          </section>;
        })}
      </div>}
    </section>
    {dialog?.type === 'waitlist' && <StaffDialog title="Waitlist" wide onClose={() => open(null)}>
      <WaitlistManagementPage query={query} refreshCalendar={() => setRevision(value => value + 1)} />
    </StaffDialog>}
    {dialog?.type === 'block' && <StaffDialog title="Blochează interval" onClose={() => open(null)}>
      <TimeBlockForm specialists={specialists} specialistId={specialistId} date={date} busy={pending} error={dialogError}
        onSave={async draft => {
          setPending(true); setDialogError('');
          try { await createTimeBlock(draft); saved('Intervalul a fost blocat.'); }
          catch (failure) { setDialogError(staffError(failure)); }
          finally { setPending(false); }
        }} />
    </StaffDialog>}
    {dialog?.type === 'ical' && <StaffDialog title="Abonare iCal" onClose={() => open(null)}>
      <p>Folosește acest URL în Google Calendar sau Outlook la abonarea la un calendar web. Conține programările viitoare și vizitele finalizate recent din agenda ta.</p>
      <label className="field"><span>URL de abonare</span>
        <input aria-label="URL de abonare iCal" value={subscriptionUrl || 'Se încarcă URL-ul…'} readOnly onFocus={event => event.currentTarget.select()} />
      </label>
      {subscriptionError && <p role="alert" className="staff-error">{subscriptionError}</p>}
      {subscriptionNotice && <p role="status" className="staff-notice">{subscriptionNotice}</p>}
      <div className="staff-controls">
        <button className="primary-button" disabled={!subscriptionUrl} onClick={() => void copySubscriptionUrl()}>Copiază URL abonare</button>
        <button className="secondary-button" disabled={!subscriptionUrl || subscriptionBusy} onClick={() => void rotateSubscriptionUrl()}>
          {subscriptionBusy ? 'Se regenerează…' : 'Regenerează URL'}
        </button>
      </div>
    </StaffDialog>}
    {(dialog?.type === 'create' || dialog?.type === 'move') && <StaffDialog
      title={dialog.type === 'create' ? 'Programare nouă' : 'Reprogramează vizita'} onClose={() => open(null)}>
      <DeskBookingForm specialists={specialists} date={selected ? studioDate(new Date(selected.startTime)) : date}
        appointment={selected ?? undefined} onSaved={() => saved(dialog.type === 'create' ? 'Programarea a fost confirmată.' : undefined)} />
    </StaffDialog>}
    {dialog?.type === 'detail' && selected && <StaffDialog title="Detalii programare" onClose={() => open(null)}>
      <dl className="staff-details">
        <dt>Serviciu</dt><dd>{selected.service.name}</dd>
        <dt>Specialistă</dt><dd>{selected.specialist.firstName}</dd>
        <dt>Dată și oră</dt><dd>{dayLabel(studioDate(new Date(selected.startTime)))} · {studioTime(selected.startTime)}–{studioTime(selected.endTime)}</dd>
        <dt>Clientă</dt><dd>{contactName(selected)}</dd>
        <dt>Telefon</dt><dd>{selected.contact.phone || '—'}</dd>
        <dt>E-mail</dt><dd>{selected.contact.email || '—'}</dd>
        <dt>Notițe</dt><dd>{selected.notes || '—'}</dd>
        <dt>Stare</dt><dd>{visitLabel(selected.status)}</dd>
      </dl>
      {dialogError && <p role="alert" className="staff-error">{dialogError}</p>}
      <div className="staff-controls">
        {mayMark && <button className="secondary-button" disabled={pending}
          onClick={() => void action(selected, 'no-show')}>Neprezentare</button>}
        {mayManage && <>
          <button className="secondary-button" disabled={pending} onClick={() => open({ type: 'move', appointment: selected })}>Reprogramează</button>
          <button className="secondary-button" disabled={pending} onClick={() => cancelConfirm
            ? void action(selected, 'cancel') : setCancelConfirm(true)}>
            {cancelConfirm ? 'Confirmă anularea' : 'Anulează programarea'}
          </button>
        </>}
      </div>
    </StaffDialog>}
  </main>;
}

function TimeBlockForm({ specialists, specialistId, date, busy, error, onSave }: {
  specialists: StaffSpecialist[]; specialistId: string; date: string; busy: boolean; error: string;
  onSave: (draft: { specialistId: string; date: string; startTime: string; endTime: string; reason: string }) => Promise<void>;
}) {
  const [person, setPerson] = useState(specialistId || specialists[0]?.id || '');
  const [day, setDay] = useState(date);
  const [startTime, setStart] = useState('12:00');
  const [endTime, setEnd] = useState('13:00');
  const [reason, setReason] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    void onSave({ specialistId: person, date: day, startTime, endTime, reason });
  }
  return <form className="staff-form" onSubmit={submit}>
    <label className="field">Specialistă<select aria-label="Specialistă pentru blocare" value={person} onChange={event => setPerson(event.target.value)}>
      {specialists.map(item => <option key={item.id} value={item.id}>{item.firstName}</option>)}
    </select></label>
    <label className="field">Data<input type="date" required value={day} onChange={event => setDay(event.target.value)} /></label>
    <div className="staff-fields">
      <label className="field">De la<input aria-label="Ora de început a blocării" type="time" required value={startTime} onChange={event => setStart(event.target.value)} /></label>
      <label className="field">Până la<input aria-label="Ora de sfârșit a blocării" type="time" required value={endTime} onChange={event => setEnd(event.target.value)} /></label>
    </div>
    <label className="field">Motiv<input maxLength={160} value={reason} onChange={event => setReason(event.target.value)} placeholder="Ex. pauză" /></label>
    {error && <p role="alert" className="staff-error">{error}</p>}
    <button className="primary-button" disabled={busy || !person || startTime >= endTime}>Blochează interval</button>
  </form>;
}
