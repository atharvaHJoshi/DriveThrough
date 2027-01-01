/**
 * Operations console for ADMIN accounts.
 *
 * Every call here maps 1:1 to a route under /api/v1/admin (internal/app/router.go),
 * which is guarded by RequireRole(ADMIN). Admin accounts are provisioned out of
 * band — the login screen cannot self-register one (internal/users/service.go).
 * Lists may come back as `null` from Go when empty, so every list is normalised
 * with `?? []` before rendering.
 */

import { useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ApiError, api } from '../../api/client'
import type {
  Booking,
  BookingStatus,
  DashboardStats,
  Driver,
  DriverDetail,
  DriverEarning,
  Incident,
  IncidentStatus,
} from '../../api/types'
import {
  Alert,
  BookingStatusBadge,
  Card,
  DriverStatusBadge,
  Empty,
  Field,
  Loading,
  errorMessage,
  rupees,
  shortId,
  timeAgo,
} from '../../components/ui'

const BOOKING_STATUSES: BookingStatus[] = [
  'REQUESTED',
  'SEARCHING',
  'DRIVER_ASSIGNED',
  'DRIVER_EN_ROUTE',
  'DRIVER_ARRIVED',
  'OTP_VERIFIED',
  'TRIP_STARTED',
  'TRIP_PAUSED',
  'TRIP_RESUMED',
  'TRIP_COMPLETED',
  'CANCELLED',
  'CANCELLED_BY_DRIVER',
  'CANCELLED_BY_ADMIN',
  'DRIVER_NO_SHOW',
  'PAYMENT_FAILED',
  'SUPPORT_ESCALATION',
  'ACCIDENT',
]

const INCIDENT_STATUSES: IncidentStatus[] = ['OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED']

function StatusBadge({ value }: { value: string }) {
  const tone =
    value === 'APPROVED' || value === 'VERIFIED' || value === 'RESOLVED' || value === 'CLOSED'
      ? 'green'
      : value === 'REJECTED' || value === 'SUSPENDED' || value === 'OPEN' || value === 'CRITICAL'
        ? 'red'
        : value === 'PENDING' || value === 'SUBMITTED' || value === 'INVESTIGATING'
          ? 'amber'
          : ''
  return <span className={`badge ${tone}`}>{value}</span>
}

export function AdminScreen() {
  return (
    <Routes>
      <Route path="/" element={<AdminOverview />} />
      <Route path="/admin/drivers" element={<AdminDrivers />} />
      <Route path="/admin/bookings" element={<AdminBookings />} />
      <Route path="/admin/incidents" element={<AdminIncidents />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

/* ---- overview ---- */

function AdminOverview() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setStats(await api.adminDashboard())
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const items: { label: string; value: number | undefined; tone?: string }[] = [
    { label: 'Active trips', value: stats?.active_trips, tone: 'green' },
    { label: 'Online drivers', value: stats?.online_drivers },
    { label: 'Available drivers', value: stats?.available_drivers },
    { label: 'Bookings today', value: stats?.bookings_today },
    { label: 'Cancellations', value: stats?.cancellations, tone: 'red' },
    { label: 'Pending drivers', value: stats?.pending_drivers, tone: 'amber' },
    { label: 'Open incidents', value: stats?.open_incidents, tone: 'red' },
    { label: 'Open SOS', value: stats?.open_sos, tone: 'red' },
  ]

  return (
    <div className="stack">
      <div className="row between">
        <h1>Operations overview</h1>
        <button className="btn ghost sm" disabled={loading} onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      {loading && !stats ? (
        <Loading label="Loading dashboard" />
      ) : (
        <div className="admin-grid">
          {items.map((item) => (
            <Card key={item.label} tight>
              <div className="faint">{item.label}</div>
              <div className={`admin-stat ${item.tone ?? ''}`}>{item.value ?? '—'}</div>
            </Card>
          ))}
        </div>
      )}
      <p className="faint" style={{ margin: 0 }}>
        Counters come from GET /api/v1/admin/dashboard. Available drivers mirrors online,
        approved drivers.
      </p>
    </div>
  )
}

/* ---- drivers ---- */

function AdminDrivers() {
  const [drivers, setDrivers] = useState<Driver[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setDrivers((await api.adminPendingDrivers()) ?? [])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (selected) {
    return <AdminDriverDetail driverId={selected} onBack={() => setSelected(null)} />
  }

  return (
    <div className="stack">
      <div className="row between">
        <h1>Driver verification</h1>
        <button className="btn ghost sm" disabled={loading} onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      {loading ? (
        <Loading label="Loading drivers" />
      ) : drivers.length === 0 ? (
        <Empty icon="🪪" title="No pending drivers" hint="Newly submitted drivers appear here." />
      ) : (
        drivers.map((d) => (
          <Card key={d.id} tight>
            <div className="row between">
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{shortId(d.id)}</div>
                <div className="faint">
                  Verification: {d.verification_status} · {d.experience_years} yrs exp · ★{' '}
                  {d.rating.toFixed(1)}
                </div>
              </div>
              <StatusBadge value={d.verification_status} />
            </div>
            <div className="row between" style={{ marginTop: 8 }}>
              <DriverStatusBadge status={d.status} />
              <button className="btn sm secondary" onClick={() => setSelected(d.id)}>
                Review
              </button>
            </div>
          </Card>
        ))
      )}
    </div>
  )
}

function AdminDriverDetail({ driverId, onBack }: { driverId: string; onBack: () => void }) {
  const [detail, setDetail] = useState<DriverDetail | null>(null)
  const [earnings, setEarnings] = useState<DriverEarning[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const [d, e] = await Promise.all([
        api.adminDriverDetail(driverId),
        api.adminDriverEarnings(driverId),
      ])
      setDetail(d)
      setEarnings(e ?? [])
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [driverId])

  useEffect(() => {
    void load()
  }, [load])

  async function act(name: string, fn: () => Promise<unknown>, message: string) {
    setBusy(name)
    setError('')
    setNotice('')
    try {
      await fn()
      setNotice(message)
      await load()
    } catch (err) {
      // Approval without a verified licence returns 409 with a clear backend
      // message; surface it verbatim so the operator knows to verify the document.
      setError(err instanceof ApiError ? err.message : errorMessage(err))
    } finally {
      setBusy('')
    }
  }

  if (!detail) {
    return (
      <div className="stack">
        <button className="btn ghost sm" onClick={onBack}>
          ← Pending drivers
        </button>
        {error ? <Alert kind="error">{error}</Alert> : <Loading label="Loading driver" />}
      </div>
    )
  }

  const { driver, documents } = detail
  const isSuspended = driver.verification_status === 'SUSPENDED'

  return (
    <div className="stack">
      <button className="btn ghost sm" onClick={onBack}>
        ← Pending drivers
      </button>
      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      <Card title={`Driver ${shortId(driver.id)}`} action={<StatusBadge value={driver.verification_status} />}>
        <div className="kv"><span className="k">Account</span><span className="v mono">{shortId(driver.user_id)}</span></div>
        <div className="kv"><span className="k">Status</span><span className="v"><DriverStatusBadge status={driver.status} /></span></div>
        <div className="kv"><span className="k">Rating</span><span className="v">★ {driver.rating.toFixed(1)} ({driver.total_ratings})</span></div>
        <div className="kv"><span className="k">Trips</span><span className="v">{driver.total_trips}</span></div>
        <div className="kv"><span className="k">Experience</span><span className="v">{driver.experience_years} yrs</span></div>
        <div className="kv"><span className="k">Acceptance</span><span className="v">{driver.acceptance_rate.toFixed(0)}%</span></div>
        <div className="kv"><span className="k">Cancellations</span><span className="v">{driver.total_cancellations}</span></div>
        <div className="kv"><span className="k">Total earned</span><span className="v">{rupees(driver.earnings_total)}</span></div>
        <div className="kv"><span className="k">Joined</span><span className="v faint">{timeAgo(driver.created_at)}</span></div>

        <div style={{ height: 12 }} />
        <div className="btn-row">
          <button
            className="btn success"
            disabled={Boolean(busy)}
            onClick={() => void act('verify', () => api.adminVerifyDriver(driver.id, true), 'Driver approved.')}
          >
            {busy === 'verify' ? <span className="spinner" /> : 'Approve'}
          </button>
          <button
            className="btn danger"
            disabled={Boolean(busy)}
            onClick={() => void act('reject', () => api.adminVerifyDriver(driver.id, false), 'Driver rejected.')}
          >
            Reject
          </button>
        </div>
        <div style={{ height: 8 }} />
        <button
          className="btn ghost"
          disabled={Boolean(busy)}
          onClick={() =>
            void act(
              'suspend',
              () => api.adminSuspendDriver(driver.id, !isSuspended),
              isSuspended ? 'Suspension lifted.' : 'Driver suspended and taken offline.',
            )
          }
        >
          {busy === 'suspend'
            ? <span className="spinner" />
            : isSuspended
              ? 'Lift suspension'
              : 'Suspend driver'}
        </button>
      </Card>

      <Card title="Documents">
        {documents.length === 0 ? (
          <Empty icon="📄" title="No documents submitted" />
        ) : (
          documents.map((doc) => <DocumentRow key={doc.id} doc={doc} busy={Boolean(busy)} act={act} />)
        )}
      </Card>

      <Card title="Recent earnings">
        {earnings.length === 0 ? (
          <Empty icon="💰" title="No earnings yet" />
        ) : (
          earnings.map((e) => (
            <div className="kv" key={e.id}>
              <span className="k">
                {shortId(e.booking_id)} · <span className="faint">{timeAgo(e.created_at)}</span>
              </span>
              <span className="v">
                {rupees(e.amount)} <StatusBadge value={e.status} />
              </span>
            </div>
          ))
        )}
      </Card>
    </div>
  )
}

function DocumentRow({
  doc,
  busy,
  act,
}: {
  doc: DriverDetail['documents'][number]
  busy: boolean
  act: (name: string, fn: () => Promise<unknown>, message: string) => Promise<void>
}) {
  return (
    <div style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
      <div className="row between">
        <div>
          <strong>{doc.type}</strong>
          <div className="faint mono">{doc.document_number}</div>
        </div>
        <StatusBadge value={doc.status} />
      </div>
      {doc.expiry_date && <div className="faint">Expires {doc.expiry_date}</div>}
      {doc.status !== 'VERIFIED' && (
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button
            className="btn sm success"
            disabled={busy}
            onClick={() => void act(`doc-${doc.id}`, () => api.adminVerifyDocument(doc.id, true), 'Document verified.')}
          >
            Verify
          </button>
          <button
            className="btn sm danger"
            disabled={busy}
            onClick={() => void act(`doc-${doc.id}`, () => api.adminVerifyDocument(doc.id, false), 'Document rejected.')}
          >
            Reject
          </button>
        </div>
      )}
    </div>
  )
}

/* ---- bookings ---- */

function AdminBookings() {
  const [status, setStatus] = useState('')
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setBookings((await api.adminBookings({ status: status || undefined })) ?? [])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [status])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="stack">
      <div className="row between">
        <h1>Bookings</h1>
        <button className="btn ghost sm" disabled={loading} onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <Field label="Status">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {BOOKING_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </Field>
      {error && <Alert kind="error">{error}</Alert>}
      {loading ? (
        <Loading label="Loading bookings" />
      ) : bookings.length === 0 ? (
        <Empty icon="🧾" title="No bookings" hint="Try another status filter." />
      ) : (
        bookings.map((b) => (
          <Card key={b.id} tight>
            <div className="row between">
              <span className="mono">{shortId(b.id)}</span>
              <BookingStatusBadge status={b.status} />
            </div>
            <div style={{ marginTop: 6 }}>{b.pickup_location}</div>
            {b.destination && <div className="faint">→ {b.destination}</div>}
            <div className="kv">
              <span className="k">Customer</span>
              <span className="v mono">{shortId(b.customer_id)}</span>
            </div>
            <div className="kv">
              <span className="k">Driver</span>
              <span className="v mono">{shortId(b.driver_id)}</span>
            </div>
            <div className="kv">
              <span className="k">Amount</span>
              <span className="v">{rupees(b.final_price ?? b.estimated_price)}</span>
            </div>
            <div className="faint">Created {timeAgo(b.created_at)}</div>
          </Card>
        ))
      )}
    </div>
  )
}

/* ---- incidents ---- */

function AdminIncidents() {
  const [status, setStatus] = useState('')
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setIncidents((await api.adminIncidents({ status: status || undefined })) ?? [])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [status])

  useEffect(() => {
    void load()
  }, [load])

  if (selected) {
    return <AdminIncidentDetail incidentId={selected} onBack={() => setSelected(null)} />
  }

  return (
    <div className="stack">
      <div className="row between">
        <h1>Safety &amp; incidents</h1>
        <button className="btn ghost sm" disabled={loading} onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <Field label="Status">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {INCIDENT_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </Field>
      {error && <Alert kind="error">{error}</Alert>}
      {loading ? (
        <Loading label="Loading incidents" />
      ) : incidents.length === 0 ? (
        <Empty icon="🚨" title="No incidents" hint="Try another status filter." />
      ) : (
        incidents.map((inc) => (
          <Card key={inc.id} tight>
            <div className="row between">
              <div className="row" style={{ gap: 6 }}>
                <StatusBadge value={inc.severity} />
                <span className="badge">{inc.type}</span>
              </div>
              <StatusBadge value={inc.status} />
            </div>
            <p style={{ margin: '8px 0' }}>{inc.description}</p>
            <div className="row between">
              <span className="faint">
                {shortId(inc.id)} · {timeAgo(inc.created_at)}
              </span>
              <button className="btn sm secondary" onClick={() => setSelected(inc.id)}>
                Review
              </button>
            </div>
          </Card>
        ))
      )}
    </div>
  )
}

function AdminIncidentDetail({ incidentId, onBack }: { incidentId: string; onBack: () => void }) {
  const [incident, setIncident] = useState<Incident | null>(null)
  const [nextStatus, setNextStatus] = useState<IncidentStatus>('RESOLVED')
  const [resolution, setResolution] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const inc = await api.adminIncidentDetail(incidentId)
        if (!cancelled) {
          setIncident(inc)
          setResolution(inc.resolution ?? '')
          setNextStatus(inc.status === 'CLOSED' ? 'CLOSED' : 'RESOLVED')
        }
      } catch (err) {
        if (!cancelled) setError(errorMessage(err))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [incidentId])

  async function submit() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.adminResolveIncident(incidentId, nextStatus, resolution.trim() || undefined)
      setIncident(await api.adminIncidentDetail(incidentId))
      setNotice('Incident updated.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <button className="btn ghost sm" onClick={onBack}>
        ← Incidents
      </button>
      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}
      {!incident ? (
        <Loading label="Loading incident" />
      ) : (
        <Card title={`Incident ${shortId(incident.id)}`} action={<StatusBadge value={incident.status} />}>
          <div className="kv"><span className="k">Type</span><span className="v">{incident.type}</span></div>
          <div className="kv"><span className="k">Severity</span><span className="v"><StatusBadge value={incident.severity} /></span></div>
          <div className="kv"><span className="k">Booking</span><span className="v mono">{shortId(incident.booking_id)}</span></div>
          <div className="kv"><span className="k">Trip</span><span className="v mono">{shortId(incident.trip_id)}</span></div>
          <div className="kv"><span className="k">Reported by</span><span className="v mono">{shortId(incident.reported_by)}</span></div>
          <div className="kv"><span className="k">Created</span><span className="v faint">{timeAgo(incident.created_at)}</span></div>
          <p style={{ margin: '10px 0' }}>{incident.description}</p>
          {incident.resolution && <Alert kind="info">Resolution: {incident.resolution}</Alert>}

          <div className="stack" style={{ marginTop: 12 }}>
            <Field label="New status">
              <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value as IncidentStatus)}>
                {INCIDENT_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Resolution note" hint="Also copied to any open SOS when resolving or closing.">
              <textarea
                rows={3}
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                placeholder="Action taken"
              />
            </Field>
            <button className="btn" disabled={busy} onClick={() => void submit()}>
              {busy ? <span className="spinner" /> : 'Update incident'}
            </button>
          </div>
        </Card>
      )}
    </div>
  )
}
