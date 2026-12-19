import { useState, type FormEvent } from 'react'
import { acceptAllocation, deliverAllocation, pickupAllocation, rejectAllocation, type Allocation } from '../api'
import { formatDuration } from '../lib/format'
import { useIdempotencyKey } from '../lib/useIdempotencyKey'
import { useServerNow } from '../lib/useServerNow'
import { Button } from './ui/button'
import { Field, Input, Textarea } from './ui/field'

const REASON_MIN = 3
const REASON_MAX = 280

/** Runs one API action. Resolves to false when it failed; the inbox shows the message. */
export type RunAction = (action: () => Promise<unknown>) => Promise<boolean>

/** `busy` stays on after success: the card is replaced as soon as the inbox refreshes. */
function useAction(run: RunAction) {
  const [busy, setBusy] = useState(false)
  const start = async (action: () => Promise<unknown>) => {
    setBusy(true)
    if (!(await run(action))) setBusy(false)
  }
  return { busy, start }
}

function useDeadlinePassed(allocation: Allocation) {
  const now = useServerNow(allocation.serverTime)
  return { now, passed: allocation.safeUntil !== null && now >= Date.parse(allocation.safeUntil) }
}

export function OfferActions({ allocation, run }: { allocation: Allocation; run: RunAction }) {
  const { now, passed } = useDeadlinePassed(allocation)
  const { busy, start } = useAction(run)
  const key = useIdempotencyKey()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')

  const id = allocation.allocationId
  const replyLeft = allocation.responseDeadline ? Date.parse(allocation.responseDeadline) - now : Infinity
  const disabled = busy || passed || replyLeft <= 0
  const trimmed = reason.trim()

  const reject = (event: FormEvent) => {
    event.preventDefault()
    if (!disabled && trimmed.length >= REASON_MIN) {
      void start(() => rejectAllocation(id, trimmed, key('reject', trimmed)))
    }
  }

  return (
    <div className="grid gap-3">
      {Number.isFinite(replyLeft) && (
        <p className="text-sm font-medium">
          {replyLeft > 0 ? `Reply within ${formatDuration(replyLeft)}` : 'The time to reply has passed.'}
        </p>
      )}
      {rejecting ? (
        <form onSubmit={reject} className="grid gap-3">
          <Field label="Why can't you take it?" hint={`${trimmed.length} of ${REASON_MAX} characters, at least ${REASON_MIN}.`}>
            <Textarea
              required
              autoFocus
              rows={2}
              maxLength={REASON_MAX}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={disabled || trimmed.length < REASON_MIN}>
              Send rejection
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={disabled}
            onClick={() => void start(() => acceptAllocation(id, key('accept', null)))}
          >
            Accept
          </Button>
          <Button variant="outline" className="flex-1" disabled={disabled} onClick={() => setRejecting(true)}>
            Reject
          </Button>
        </div>
      )}
    </div>
  )
}

export function PickupAction({ allocation, run }: { allocation: Allocation; run: RunAction }) {
  const { passed } = useDeadlinePassed(allocation)
  const { busy, start } = useAction(run)
  const key = useIdempotencyKey()
  const disabled = busy || passed

  return (
    <Button disabled={disabled} onClick={() => void start(() => pickupAllocation(allocation.allocationId, key('pickup', null)))}>
      Confirm pickup
    </Button>
  )
}

export function DeliverAction({ allocation, run }: { allocation: Allocation; run: RunAction }) {
  const { passed } = useDeadlinePassed(allocation)
  const { busy, start } = useAction(run)
  const key = useIdempotencyKey()
  const [open, setOpen] = useState(false)
  const [plates, setPlates] = useState(String(allocation.allocatedPlates))
  const [people, setPeople] = useState('')

  // Food already on its way can still be recorded after the deadline (CLAUDE.md, lazy expiry).
  const pickedUp = allocation.status === 'picked_up'
  const waitingForVolunteer = !pickedUp && allocation.volunteerId !== null
  const disabled = busy || waitingForVolunteer || (!pickedUp && passed)

  const deliver = (event: FormEvent) => {
    event.preventDefault()
    if (disabled) return
    const body = { deliveredPlates: Number(plates), peopleFed: Number(people) }
    void start(() => deliverAllocation(allocation.allocationId, body, key('deliver', body)))
  }

  if (!open) {
    return (
      <div className="grid gap-1">
        <Button disabled={disabled} onClick={() => setOpen(true)}>
          Mark delivered
        </Button>
        {waitingForVolunteer && !passed && (
          <p className="text-sm text-muted">Available once the volunteer has picked up the food.</p>
        )}
      </div>
    )
  }
  return (
    <form onSubmit={deliver} className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Plates delivered">
          <Input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={allocation.allocatedPlates}
            step={1}
            value={plates}
            onChange={(event) => setPlates(event.target.value)}
          />
        </Field>
        <Field label="People fed">
          <Input
            type="number"
            inputMode="numeric"
            required
            min={0}
            step={1}
            value={people}
            onChange={(event) => setPeople(event.target.value)}
          />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={disabled}>
          Confirm delivery
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
