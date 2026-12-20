import { useState } from 'react'
import {
  approveRegistrationRequest,
  listRegistrationRequests,
  rejectRegistrationRequest,
  type RegistrationRequest,
} from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from '../components/ApiView'
import { CardList, Page } from '../components/Page'
import { ListSkeleton } from '../components/Skeleton'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/button'
import { Field, Select, Textarea } from '../components/ui/field'
import { formatDateTime, humanize } from '../lib/format'
import { useAction, useActionRunner, type RunAction } from '../lib/useActions'

const labels: Record<string, string> = {
  organisationName: 'Organisation',
  contactPerson: 'Contact person',
  name: 'Name',
  phone: 'Phone',
  addressText: 'Address',
  lat: 'Latitude',
  lng: 'Longitude',
  acceptsNonVeg: 'Accepts non-vegetarian food',
  storageCapabilities: 'Storage capabilities',
}

function detailText(value: string | number | boolean | string[]): string {
  if (Array.isArray(value)) return value.map(humanize).join(', ')
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}

function RequestCard({ request, run }: { request: RegistrationRequest; run: RunAction }) {
  const { busy, start } = useAction(run)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const title =
    request.requestedRole === 'ngo'
      ? String(request.details.organisationName ?? 'NGO')
      : String(request.details.name ?? 'Volunteer')

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-bold break-words">{title}</h3>
          <p className="text-sm break-words text-muted">
            {request.requestedRole === 'ngo' ? 'NGO' : 'Volunteer'} request
            {request.email ? `, ${request.email}` : ''}
          </p>
        </div>
        <StatusBadge status={request.status} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {Object.entries(request.details).map(([key, value]) => (
          <div key={key} className="contents">
            <dt className="text-muted">{labels[key] ?? humanize(key)}</dt>
            <dd className="min-w-0 break-words">{detailText(value)}</dd>
          </div>
        ))}
        <dt className="text-muted">Sent</dt>
        <dd>{formatDateTime(request.createdAt)}</dd>
      </dl>
      {request.rejectionReason && <p className="text-sm">Reason: {request.rejectionReason}</p>}
      {request.status === 'approved' && (
        <p className="text-sm">
          {request.ngoId ? `NGO record: ${request.ngoId}` : request.volunteerId ? `Volunteer record: ${request.volunteerId}` : ''}
        </p>
      )}
      {request.status === 'pending' &&
        (rejecting ? (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void start(() => rejectRegistrationRequest(request.requestId, reason.trim()))
            }}
          >
            <Field label="Reason (optional)" hint={`${reason.length} of 280 characters`}>
              <Textarea rows={2} maxLength={280} value={reason} onChange={(event) => setReason(event.target.value)} />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={busy}>
                Confirm rejection
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setRejecting(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex gap-2">
            <Button className="flex-1" disabled={busy} onClick={() => void start(() => approveRegistrationRequest(request.requestId))}>
              Approve
            </Button>
            <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setRejecting(true)}>
              Reject
            </Button>
          </div>
        ))}
    </div>
  )
}

export function RegistrationRequestsPage() {
  const { config } = useApp()
  const [status, setStatus] = useState('pending')
  const runWith = useActionRunner()
  const load = () => listRegistrationRequests(status ? { status } : {})

  return (
    <Page eyebrow="Admin" title="Registration requests" intro="Approve or reject NGO and volunteer registration requests.">
      <Field label="Show" className="mb-6 max-w-xs">
        <Select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="">All</option>
        </Select>
      </Field>
      <ApiView key={status} load={load} skeleton={<ListSkeleton />} pollSeconds={config.pollSeconds}>
        {({ items }, refresh) => {
          const run = runWith(refresh)
          return (
            <CardList
              items={items}
              itemKey={(item) => item.requestId}
              empty={status === 'pending' ? 'No registration requests are waiting for approval.' : 'No requests to show.'}
            >
              {(item) => <RequestCard request={item} run={run} />}
            </CardList>
          )
        }}
      </ApiView>
    </Page>
  )
}
