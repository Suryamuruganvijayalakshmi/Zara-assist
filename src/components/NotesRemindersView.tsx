import { useState, type FormEvent } from 'react';
import { Bell, CheckCircle2, Circle, Plus, StickyNote, Trash2 } from 'lucide-react';
import type { ZaraNote, ZaraReminder } from '../types/assistant';

interface NotesRemindersViewProps {
  notes: ZaraNote[];
  reminders: ZaraReminder[];
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotificationPermission: () => void;
  onAddNote: (text: string) => void;
  onDeleteNote: (id: string) => void;
  onAddReminder: (text: string, dueAt?: string) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
}

export function NotesRemindersView({
  notes,
  reminders,
  notificationPermission,
  onRequestNotificationPermission,
  onAddNote,
  onDeleteNote,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
}: NotesRemindersViewProps) {
  const [noteInput, setNoteInput] = useState('');
  const [reminderInput, setReminderInput] = useState('');
  const [reminderDue, setReminderDue] = useState('');

  const submitNote = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = noteInput.trim();
    if (!cleaned) return;
    onAddNote(cleaned);
    setNoteInput('');
  };

  const submitReminder = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = reminderInput.trim();
    if (!cleaned) return;
    onAddReminder(cleaned, reminderDue || undefined);
    setReminderInput('');
    setReminderDue('');
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-header">
          <h2>Reminders & Notes</h2>
          <p>
            Saved privately inside this browser’s local storage. Works offline and never leaves your
            device.
          </p>
        </div>

        <div className="panel">
          <h3>
            <Bell size={18} />
            Browser Notifications
          </h3>
          <p>
            {notificationPermission === 'unsupported'
              ? 'This browser does not support the Notification API. Reminders still appear here inside Zara.'
              : notificationPermission === 'granted'
                ? 'Notifications are enabled. Due reminders trigger a notification while Zara is open in this browser.'
                : notificationPermission === 'denied'
                  ? 'Notifications are blocked in browser site settings. Re-enable them there if you want alerts.'
                  : 'Optional: grant permission if you want Zara to display due-reminder notifications while open.'}
          </p>
          {notificationPermission === 'default' ? (
            <div>
              <button type="button" className="btn btn-primary btn-sm" onClick={onRequestNotificationPermission}>
                Enable reminder notifications
              </button>
            </div>
          ) : null}
        </div>

        <div className="grid-2">
          <section className="panel" aria-label="Reminders">
            <h3>
              <Bell size={18} />
              Reminders ({reminders.filter((r) => !r.done).length} active)
            </h3>
            <form onSubmit={submitReminder} className="list-stack">
              <div className="field">
                <label htmlFor="reminder-text">New reminder</label>
                <input
                  id="reminder-text"
                  className="text-input"
                  placeholder="e.g. Call dentist"
                  value={reminderInput}
                  onChange={(e) => setReminderInput(e.target.value)}
                  maxLength={240}
                />
              </div>
              <div className="field">
                <label htmlFor="reminder-due">Optional time</label>
                <input
                  id="reminder-due"
                  type="datetime-local"
                  className="text-input"
                  value={reminderDue}
                  onChange={(e) => setReminderDue(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!reminderInput.trim()}>
                <Plus size={15} />
                Add reminder
              </button>
            </form>

            {reminders.length === 0 ? (
              <p>No reminders saved yet. Try saying “Remind me to stretch at 4 PM”.</p>
            ) : (
              <div className="list-stack">
                {reminders.map((r) => (
                  <div key={r.id} className="list-item">
                    <div className={`list-item-body ${r.done ? 'done' : ''}`}>
                      <strong>{r.text}</strong>
                      <small>
                        {r.dueAt ? `Due ${formatDate(r.dueAt)} · ` : ''}
                        Added {formatDate(r.createdAt)}
                      </small>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onToggleReminder(r.id)}
                        aria-label={r.done ? 'Mark reminder incomplete' : 'Mark reminder complete'}
                      >
                        {r.done ? <CheckCircle2 size={17} color="var(--success)" /> : <Circle size={17} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        onClick={() => onDeleteReminder(r.id)}
                        aria-label={`Delete reminder: ${r.text}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel" aria-label="Notes">
            <h3>
              <StickyNote size={18} />
              Notes ({notes.length})
            </h3>
            <form onSubmit={submitNote} className="list-stack">
              <div className="field">
                <label htmlFor="note-text">New note</label>
                <input
                  id="note-text"
                  className="text-input"
                  placeholder="e.g. Idea for weekend trip"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  maxLength={1000}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!noteInput.trim()}>
                <Plus size={15} />
                Save note
              </button>
            </form>

            {notes.length === 0 ? (
              <p>No notes saved yet. Try saying “Take a note: buy coffee beans”.</p>
            ) : (
              <div className="list-stack">
                {notes.map((n) => (
                  <div key={n.id} className="list-item">
                    <div className="list-item-body">
                      <strong>{n.text}</strong>
                      <small>Saved {formatDate(n.createdAt)}</small>
                    </div>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => onDeleteNote(n.id)}
                      aria-label={`Delete note: ${n.text}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
