import { listAllocations, listMyTasks, pickupAllocation, volunteerAcceptTask, type VolunteerTask } from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from '../components/ApiView'
import { Countdown } from '../components/Countdown'
import { CardList, Page } from '../components/Page'
import { ListSkeleton } from '../components/Skeleton'
import { StatusBadge } from '../components/StatusBadge'
import { Arrow } from '../components/ui/arrow'
import { Button } from '../components/ui/button'
import { buttonClass } from '../components/ui/buttonClass'
import { LocationSharing } from '../components/LocationSharing'
import { VolunteerTracking } from '../components/VolunteerTracking'
import { VolunteerProfile } from '../components/VolunteerProfile'
import { directionsUrl } from '../lib/maps'
import { useAction, useActionRunner, type RunAction } from '../lib/useActions'
import { useIdempotencyKey } from '../lib/useIdempotencyKey'
import { useServerNow } from '../lib/useServerNow'

/** Tasks come without `serverTime` (contract §10.5), so take it from an allocation read. */
async function load() {
  const [{ items }, { serverTime }] = await Promise.all([listMyTasks(), listAllocations({ limit: 1 })])
  return { tasks: items, serverTime }
}

const waitingForPickup = (task: VolunteerTask) => task.status === 'assigned' || task.status === 'accepted'
const isPast = (deadline: string | null, now: number) => deadline !== null && now >= Date.parse(deadline)

/** Still needs attention. Food not picked up by the deadline does not. */
const isCurrent = (task: VolunteerTask, serverTime: string) =>
  task.status === 'picked_up' || (waitingForPickup(task) && !isPast(task.safeUntil, Date.parse(serverTime)))

function TaskActions({ task, serverTime, run }: { task: VolunteerTask; serverTime: string; run: RunAction }) {
  const passed = isPast(task.safeUntil, useServerNow(serverTime))
  const { busy, start } = useAction(run)
  const key = useIdempotencyKey()
  const id = task.allocationId

  return task.status === 'assigned' ? (
    <Button
      disabled={busy || passed}
      onClick={() => void start(() => volunteerAcceptTask(id, key('volunteer-accept', null)))}
    >
      Accept task
    </Button>
  ) : (
    <Button disabled={busy || passed} onClick={() => void start(() => pickupAllocation(id, key('pickup', null)))}>
      Confirm pickup
    </Button>
  )
}

function TaskCard({ task, serverTime, run }: { task: VolunteerTask; serverTime: string; run: RunAction }) {
  const { pickup, dropoff } = task
  const pickedUp = task.status === 'picked_up'
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold">
          {task.allocatedPlates} plates
          {task.etaMinutes !== null && (
            <span className="block text-sm font-normal text-muted">About {task.etaMinutes} min travel</span>
          )}
        </h3>
        <StatusBadge status={task.status} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
        <dt className="text-muted">Pickup</dt>
        <dd>
          <strong className="block">{pickup.label}</strong>
          {pickup.addressText}
        </dd>
        <dt className="text-muted">Dropoff</dt>
        <dd>
          <strong className="block">{dropoff.label}</strong>
          {dropoff.addressText}
        </dd>
      </dl>
      {(waitingForPickup(task) || pickedUp) && (
        <>
          {task.safeUntil && (
            <Countdown safeUntil={task.safeUntil} serverTime={serverTime} />
          )}
          <p className="text-sm">{task.handlingNotes}</p>
          <div data-tracking>
            <VolunteerTracking
              allocationId={task.taskId}
              title={`Delivery from ${pickup.label} to ${dropoff.label}`}
              plates={task.allocatedPlates}
            />
          </div>
          {pickedUp && (
            <a href={directionsUrl(dropoff)} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
              Directions to dropoff
              <Arrow />
            </a>
          )}
        </>
      )}
      {/* Keyed by status, so the next step starts fresh. */}
      {waitingForPickup(task) && <TaskActions key={task.status} task={task} serverTime={serverTime} run={run} />}
      {pickedUp && <p className="font-medium">Waiting for {dropoff.label} to confirm delivery.</p>}
    </div>
  )
}

export function VolunteerPage() {
  const { config } = useApp()
  const runWith = useActionRunner()

  return (
    <Page eyebrow="Volunteer" title="My pickups" intro="Collect food from donors and take it to NGOs.">
      <VolunteerProfile />
      <LocationSharing />
      <div className="mt-10">
        <ApiView load={load} skeleton={<ListSkeleton />} pollSeconds={config.pollSeconds}>
          {({ tasks, serverTime }, refresh) => {
            const run = runWith(refresh)
            const current = tasks.filter((task) => isCurrent(task, serverTime))
            const finished = tasks.filter((task) => !isCurrent(task, serverTime))
            const card = (task: VolunteerTask) => <TaskCard task={task} serverTime={serverTime} run={run} />
            return (
              <div className="grid gap-10">
                <section>
                  <h2 className="mb-4 text-2xl font-bold">Tasks ({current.length})</h2>
                  <CardList
                    items={current}
                    itemKey={(task) => task.taskId}
                    empty="No tasks yet. When an NGO accepts food near you, it appears here."
                  >
                    {card}
                  </CardList>
                </section>
                {finished.length > 0 && (
                  <section>
                    <h2 className="mb-4 text-2xl font-bold">Finished ({finished.length})</h2>
                    <CardList items={finished} itemKey={(task) => task.taskId} empty="">
                      {card}
                    </CardList>
                  </section>
                )}
              </div>
            )
          }}
        </ApiView>
      </div>
    </Page>
  )
}
