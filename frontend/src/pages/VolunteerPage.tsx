import { useState } from 'react'
import { listMyTasks, pickupAllocation, volunteerAcceptTask, type VolunteerTask } from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from '../components/ApiView'
import { Deadline } from '../components/Deadline'
import { CardList, Page } from '../components/Page'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/button'
import { buttonClass } from '../components/ui/buttonClass'
import { errorMessage } from '../lib/useApi'
import { useIdempotencyKey } from '../lib/useIdempotencyKey'

const load = () => listMyTasks()

const directionsUrl = ({ lat, lng }: { lat: number; lng: number }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`

function TaskCard({
  task,
  run,
}: {
  task: VolunteerTask
  run: (action: () => Promise<unknown>) => Promise<boolean>
}) {
  const key = useIdempotencyKey()
  const [busy, setBusy] = useState(false)
  const passed = task.safeUntil !== null && Date.now() >= Date.parse(task.safeUntil)

  const start = async (action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await run(action)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{task.allocatedPlates} plates</h2>
        <StatusBadge status={task.status} />
      </div>
      <p className="mt-1">
        From {task.pickup.label}, {task.pickup.addressText}
      </p>
      <p>
        To {task.dropoff.label}, {task.dropoff.addressText}
      </p>
      <Deadline at={task.safeUntil} />
      <p className="text-sm text-muted">{task.handlingNotes}</p>
      {task.status !== 'delivered' && task.status !== 'cancelled' && (
        <a href={directionsUrl(task.status === 'picked_up' ? task.dropoff : task.pickup)} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
          {task.status === 'picked_up' ? 'Directions to dropoff' : 'Directions to pickup'}
        </a>
      )}
      {task.status === 'assigned' && (
        <Button
          disabled={busy || passed}
          onClick={() => void start(() => volunteerAcceptTask(task.allocationId, key('volunteer-accept', null)))}
        >
          Accept task
        </Button>
      )}
      {task.status === 'accepted' && (
        <Button
          disabled={busy || passed}
          onClick={() => void start(() => pickupAllocation(task.allocationId, key('pickup', null)))}
        >
          Confirm pickup
        </Button>
      )}
      {task.status === 'picked_up' && <p className="text-sm text-muted">On the way. The NGO will confirm delivery.</p>}
    </>
  )
}

export function VolunteerPage() {
  const { config } = useApp()
  const [error, setError] = useState<string | null>(null)

  return (
    <Page title="My pickups" intro="Deliveries assigned to you.">
      {error && (
        <div
          role="alert"
          className="sticky top-20 z-5 mt-4 flex items-center justify-between gap-3 rounded-xl border border-maroon bg-rose-soft px-3 py-2"
        >
          <p className="min-w-0 break-words">{error}</p>
          <Button variant="outline" onClick={() => setError(null)}>
            Dismiss
          </Button>
        </div>
      )}
      <div className="mt-6">
        <ApiView load={load} pollSeconds={config.pollSeconds}>
          {({ items }, refresh) => {
            const run = async (action: () => Promise<unknown>) => {
              setError(null)
              try {
                await action()
                return true
              } catch (problem) {
                setError(errorMessage(problem))
                return false
              } finally {
                refresh()
              }
            }
            return (
              <CardList items={items} itemKey={(item) => item.taskId} empty="No pickups assigned right now.">
                {(item) => <TaskCard task={item} run={run} />}
              </CardList>
            )
          }}
        </ApiView>
      </div>
    </Page>
  )
}
