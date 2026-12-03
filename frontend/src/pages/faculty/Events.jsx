import { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import {
  Calendar,
  PlusCircle,
  Users,
  Share2,
  Building2,
  Pencil,
  Download,
  Power,
  QrCode,
} from 'lucide-react';
import {
  listEvents,
  createEvent,
  updateEvent,
  getEventQrBlob,
  getEventAttendees,
  downloadEventAttendeesCsv,
} from '../../api/events';
import { listDepartments } from '../../api/departments';
import { extractApiError } from '../../api/errors';
import {
  PageTransition,
  MotionCard,
  Modal,
  StatusBadge,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

const CATEGORIES = [
  { value: 'technical', label: 'Technical' },
  { value: 'hackathon', label: 'Hackathon' },
  { value: 'sports', label: 'Sports' },
  { value: 'cultural', label: 'Cultural' },
  { value: 'ncc_nss', label: 'NCC/NSS' },
  { value: 'social_service', label: 'Social Service' },
  { value: 'certification', label: 'Certification' },
  { value: 'internship', label: 'Internship' },
  { value: 'publication', label: 'Publication' },
  { value: 'workshop', label: 'Workshop' },
  { value: 'other', label: 'Other' },
];

const LEVELS = [
  { value: 'college', label: 'College Level' },
  { value: 'state', label: 'State Level' },
  { value: 'national', label: 'National Level' },
  { value: 'international', label: 'International Level' },
];

export default function Events() {
  const [events, setEvents] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Create / Edit Modal
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: 'technical',
    level: 'college',
    event_date: new Date().toISOString().split('T')[0],
    description: '',
    department_id: '',
    qr_expires_hours: 24,
  });

  // QR Projector Modal (authenticated Blob URL)
  const [selectedQR, setSelectedQR] = useState(null);
  const [qrBlobUrl, setQrBlobUrl] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const activeQrRequestRef = useRef(0);
  const isMountedRef = useRef(true);

  // Attendees Modal
  const [attendeesEvent, setAttendeesEvent] = useState(null);
  const [attendees, setAttendees] = useState([]);
  const [loadingAttendees, setLoadingAttendees] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    fetchEvents();
    fetchDepartments();
    return () => {
      isMountedRef.current = false;
      activeQrRequestRef.current += 1;
    };
  }, []);

  // Revoke QR object URL on change/unmount
  useEffect(() => {
    return () => {
      if (qrBlobUrl) URL.revokeObjectURL(qrBlobUrl);
    };
  }, [qrBlobUrl]);

  const fetchEvents = async () => {
    try {
      setLoading(true);
      const res = await listEvents();
      setEvents(res.items || []);
    } catch (err) {
      console.error('Failed to load events:', err);
      toast.error('Failed to load campus events');
    } finally {
      setLoading(false);
    }
  };

  const fetchDepartments = async () => {
    try {
      const res = await listDepartments();
      const items = res.items || [];
      setDepartments(items);
      if (items.length > 0) {
        setForm((prev) => ({ ...prev, department_id: prev.department_id || String(items[0].id) }));
      }
    } catch (err) {
      console.error('Failed to load departments:', err);
    }
  };

  const openCreateModal = () => {
    setEditingEvent(null);
    setForm({
      title: '',
      category: 'technical',
      level: 'college',
      event_date: new Date().toISOString().split('T')[0],
      description: '',
      department_id: departments[0]?.id ? String(departments[0].id) : '',
      qr_expires_hours: 24,
    });
    setShowEventModal(true);
  };

  const openEditModal = (ev) => {
    setEditingEvent(ev);
    setForm({
      title: ev.title || '',
      category: ev.category || 'technical',
      level: ev.level || 'college',
      event_date: ev.event_date || new Date().toISOString().split('T')[0],
      description: ev.description || '',
      department_id: ev.department_id ? String(ev.department_id) : '',
      qr_expires_hours: 24,
    });
    setShowEventModal(true);
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    setSavingEvent(true);
    try {
      const payload = {
        ...form,
        department_id: form.department_id ? parseInt(form.department_id, 10) : null,
        qr_expires_hours: parseInt(form.qr_expires_hours, 10) || 24,
      };
      if (editingEvent) {
        await updateEvent(editingEvent.id, payload);
        toast.success('Event updated successfully');
      } else {
        await createEvent(payload);
        toast.success('Event published successfully');
      }
      setShowEventModal(false);
      await fetchEvents();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to save event'));
    } finally {
      setSavingEvent(false);
    }
  };

  const handleToggleActive = async (ev) => {
    try {
      await updateEvent(ev.id, { is_active: !ev.is_active });
      toast.success(ev.is_active ? 'Event deactivated' : 'Event activated');
      fetchEvents();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to update event status'));
    }
  };

  const openQrProjector = async (ev) => {
    const requestId = activeQrRequestRef.current + 1;
    activeQrRequestRef.current = requestId;
    setSelectedQR(ev);
    setQrLoading(true);
    if (qrBlobUrl) {
      URL.revokeObjectURL(qrBlobUrl);
      setQrBlobUrl('');
    }
    try {
      const blob = await getEventQrBlob(ev.id);
      if (blob && typeof URL.createObjectURL === 'function') {
        const objUrl = URL.createObjectURL(blob);
        if (!isMountedRef.current || activeQrRequestRef.current !== requestId) {
          URL.revokeObjectURL(objUrl);
          return;
        }
        setQrBlobUrl(objUrl);
      }
    } catch {
      // Fallback to inline QRCodeSVG
      if (isMountedRef.current && activeQrRequestRef.current === requestId) {
        setQrBlobUrl('');
      }
    } finally {
      if (isMountedRef.current && activeQrRequestRef.current === requestId) {
        setQrLoading(false);
      }
    }
  };

  const closeQrProjector = () => {
    activeQrRequestRef.current += 1;
    setSelectedQR(null);
    setQrLoading(false);
    if (qrBlobUrl) {
      URL.revokeObjectURL(qrBlobUrl);
      setQrBlobUrl('');
    }
  };

  const openAttendeesModal = async (ev) => {
    setAttendeesEvent(ev);
    setLoadingAttendees(true);
    try {
      const res = await getEventAttendees(ev.id);
      setAttendees(res.items || []);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load attendees'));
      setAttendees([]);
    } finally {
      setLoadingAttendees(false);
    }
  };

  const handleExportAttendeesCsv = async (ev) => {
    try {
      const blob = await downloadEventAttendeesCsv(ev.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `event_${ev.id}_attendees.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Attendees CSV downloaded');
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to export CSV'));
    }
  };

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            Campus Events &amp; Attendance Management
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Publish department activities, export attendee rosters, and project live QR check-in codes.
          </p>
        </div>

        <button type="button" onClick={openCreateModal} className="btn-primary">
          <PlusCircle className="mr-2 h-4 w-4" /> Create New Event
        </button>
      </div>

      {/* Events Grid */}
      {loading ? (
        <SkeletonLoader variant="card" count={3} />
      ) : events.length === 0 ? (
        <EmptyState
          icon={Calendar}
          title="No events scheduled"
          description='Click "Create New Event" above to schedule a seminar, workshop, or hackathon.'
          action={
            <button type="button" onClick={openCreateModal} className="btn-primary">
              <PlusCircle className="mr-2 h-4 w-4" /> Create New Event
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {events.map((ev) => (
            <MotionCard key={ev.id} className="flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <span className="capitalize text-xs font-bold px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50">
                    {String(ev.category || '').replace(/_/g, ' ')}
                  </span>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={ev.is_active ? 'ACTIVE' : 'INACTIVE'} />
                  </div>
                </div>

                <h2 className="font-bold text-base text-neutral-950 dark:text-white leading-snug break-words">
                  {ev.title}
                </h2>

                {ev.description && (
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2">
                    {ev.description}
                  </p>
                )}

                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-purple-500" />
                    <span>
                      {ev.event_date} • <span className="uppercase font-semibold">{ev.level}</span>
                    </span>
                  </div>
                  {ev.department_name && (
                    <div className="flex items-center gap-2">
                      <Building2 className="h-3.5 w-3.5 text-purple-500" />
                      <span>{ev.department_name}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 text-purple-500" />
                    <span>Attendees Checked-in: {ev.attendee_count || 0}</span>
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                <button
                  type="button"
                  onClick={() => openQrProjector(ev)}
                  className="w-full inline-flex items-center justify-center px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
                >
                  <Share2 className="mr-1.5 h-3.5 w-3.5" /> Project QR Check-in Code
                </button>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => openAttendeesModal(ev)}
                    className="inline-flex items-center justify-center px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300"
                  >
                    <Users className="mr-1 h-3 w-3" /> Roster
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(ev)}
                    className="inline-flex items-center justify-center px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300"
                  >
                    <Pencil className="mr-1 h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(ev)}
                    className="inline-flex items-center justify-center px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300"
                  >
                    <Power className="mr-1 h-3 w-3" /> {ev.is_active ? 'Pause' : 'Enable'}
                  </button>
                </div>
              </div>
            </MotionCard>
          ))}
        </div>
      )}

      {/* QR Code Projector Modal */}
      <Modal
        isOpen={Boolean(selectedQR)}
        onClose={closeQrProjector}
        title="Event Attendance QR"
        subtitle={selectedQR?.title}
        icon={QrCode}
        maxWidth="max-w-sm"
        footer={
          <button type="button" onClick={closeQrProjector} className="btn-primary w-full">
            Close Projector
          </button>
        }
      >
        {selectedQR && (
          <div className="bg-neutral-50 dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 flex flex-col items-center text-center">
            {qrLoading ? (
              <div className="w-52 h-52 flex items-center justify-center text-xs text-neutral-500">
                Generating QR...
              </div>
            ) : qrBlobUrl ? (
              <img
                src={qrBlobUrl}
                alt="Event QR Code"
                className="w-52 h-52 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-800 bg-white p-2 object-contain"
              />
            ) : (
              <div className="p-3 bg-white rounded-xl border border-neutral-200">
                <QRCodeSVG value={selectedQR.qr_token || String(selectedQR.id)} size={192} />
              </div>
            )}

            <p className="font-bold text-sm text-neutral-950 dark:text-white mt-4">
              {selectedQR.title}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Scan via student verifiED portal
            </p>

            <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 w-full">
              <span className="text-[10px] text-neutral-500 uppercase tracking-wider block">
                Passcode Token
              </span>
              <code className="text-xs font-mono font-bold text-purple-600 dark:text-purple-400 break-all">
                {selectedQR.qr_token}
              </code>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Event Modal */}
      <Modal
        isOpen={showEventModal}
        onClose={() => setShowEventModal(false)}
        title={editingEvent ? 'Edit College Event' : 'Create New College Event'}
        icon={Calendar}
      >
        <form onSubmit={handleSaveEvent} className="space-y-4 text-xs">
          <div>
            <label
              htmlFor="event-title-input"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
            >
              Event Title *
            </label>
            <input
              id="event-title-input"
              type="text"
              required
              placeholder="e.g. National Smart India Hackathon 2026"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label
              htmlFor="event-dept-select"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
            >
              Department
            </label>
            <select
              id="event-dept-select"
              value={form.department_id}
              onChange={(e) => setForm({ ...form, department_id: e.target.value })}
              className="input-field"
            >
              <option value="">All Departments (Campus-wide)</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="event-category-select"
                className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
              >
                Category
              </label>
              <select
                id="event-category-select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="input-field"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="event-level-select"
                className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
              >
                Event Level
              </label>
              <select
                id="event-level-select"
                value={form.level}
                onChange={(e) => setForm({ ...form, level: e.target.value })}
                className="input-field"
              >
                {LEVELS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="event-date-input"
                className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
              >
                Event Date *
              </label>
              <input
                id="event-date-input"
                type="date"
                required
                value={form.event_date}
                onChange={(e) => setForm({ ...form, event_date: e.target.value })}
                className="input-field"
              />
            </div>

            <div>
              <label
                htmlFor="event-expiry-select"
                className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
              >
                QR Expiry
              </label>
              <select
                id="event-expiry-select"
                value={form.qr_expires_hours}
                onChange={(e) => setForm({ ...form, qr_expires_hours: e.target.value })}
                className="input-field"
              >
                <option value={12}>12 Hours</option>
                <option value={24}>24 Hours</option>
                <option value={48}>48 Hours</option>
                <option value={72}>72 Hours</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="event-desc-input"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
            >
              Description &amp; Venue
            </label>
            <textarea
              id="event-desc-input"
              rows={3}
              placeholder="Provide details about the event schedule, rules, and venue..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input-field"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowEventModal(false)}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingEvent} className="btn-primary">
              {savingEvent ? 'Saving...' : editingEvent ? 'Save Changes' : 'Publish Event'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Attendees Modal */}
      <Modal
        isOpen={Boolean(attendeesEvent)}
        onClose={() => setAttendeesEvent(null)}
        title={attendeesEvent ? `Attendees — ${attendeesEvent.title}` : 'Event Attendees'}
        icon={Users}
        maxWidth="max-w-2xl"
        footer={
          attendeesEvent && (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleExportAttendeesCsv(attendeesEvent)}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => setAttendeesEvent(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Close
              </button>
            </div>
          )
        }
      >
        {loadingAttendees ? (
          <SkeletonLoader variant="table-row" count={3} />
        ) : attendees.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No check-ins yet"
            description="Students who scan the event QR code will appear in this attendance roster."
          />
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {attendees.map((att) => (
              <div
                key={att.attendance_id || att.student_id}
                className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-bold text-neutral-950 dark:text-white">{att.student_name}</p>
                  <p className="text-neutral-500 dark:text-neutral-400">
                    {att.enrollment_no || att.email} • {att.department_name || 'N/A'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {att.checked_in_at ? new Date(att.checked_in_at).toLocaleString() : ''}
                  </span>
                  {att.activity_status && <StatusBadge status={att.activity_status} />}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </PageTransition>
  );
}
