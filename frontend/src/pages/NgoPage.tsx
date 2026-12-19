import { listAllocations, type Allocation, type AllocationStatus } from '../api'
import { useApp } from '../app/AppContext'
import { DeliverAction, OfferActions, SelfPickupAction } from '../components/AllocationActions'
import { ApiView } from '../components/ApiView'
import { Countdown } from '../components/Countdown'
import { Deadline } from '../components/Deadline'
import { ErrorBar } from '../components/ErrorBar'
import { FoodBadges } from '../components/FoodBadges'
import { NgoProfile } from '../components/NgoProfile'
import { CardList, Page } from '../components/Page'
import { StatusBadge } from '../components/StatusBadge'
import { buttonClass } from '../components/ui/buttonClass'
import { formatDateTime } from '../lib/format'
import { directionsUrl } from '../lib/maps'
import { useActionRunner, type RunAction } from '../lib/useActions'
import { volunteerName } from '../lib/volunteers'

/** The most the API returns in one page. */
const LIMIT = 50
const load = () => listAllocations({ limit: LIMIT })

const groups: { title: string; statuses: AllocationStatus[]; empty: string }[] = [
  { title: 'Offers', statuses: ['matched'], empty: 'No offers right now.' },
  { title: 'Accepted', statuses: ['accepted'], empty: 'Nothing waiting for pickup.' },
  { title: 'Picked up', statuses: ['picked_up'], empty: 'Nothing on the way.' },
  { title: 'Done', statuses: ['delivered', 'rejected', 'timed_out', 'expired'], empty: 'Nothing finished yet.' },
]

function AllocationCard({ allocation, run }: { allocation: Allocation; run: RunAction }) {
  const { personas } = useApp()
  const { status, donation, volunteerId } = allocation
  const onTheWay = status === 'accepted' || status === 'picked_up'
  const open = status === 'matched' || onTheWay
  const volunteer = volunteerId === null ? null : volunteerName(personas, volunteerId)

  return (
    <div className="grid gap-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">{donation.donorName}</h3>
        <StatusBadge status={status} />
      </div>
      <FoodBadges items={donation.foodItems} />
      <p>
        <strong>{allocation.allocatedPlates}</strong> plates
        {open && allocation.routeEtaMinutes !== null && `, about ${allocation.routeEtaMinutes} min away`}
      </p>
      <p className="text-sm text-muted">{donation.addressText}</p>

      {open && allocation.safeUntil ? (
        <Countdown safeUntil={allocation.safeUntil} serverTime={allocation.serverTime} />
      ) : (
        <Deadline at={allocation.safeUntil} />
      )}

      {status === 'matched' && (
        <>
          {allocation.matchReason && (
            <p className="text-sm">
              <strong>Why this match:</strong> {allocation.matchReason}
            </p>
          )}
          <OfferActions allocation={allocation} run={run} />
        </>
      )}

      {onTheWay && (
        <>
          <p>
            {/* The API doesn't tell NGOs whether the volunteer has accepted the task, only about pickup. */}
            {volunteer
              ? `Assigned to ${volunteer}: ${status === 'picked_up' ? 'picked up' : 'not picked up yet'}`
              : 'No volunteer assigned. Please collect this yourself.'}
          </p>
          {status === 'accepted' && (
            <a
              href={directionsUrl(donation)}
              target="_blank"
              rel="noreferrer"
              className={buttonClass('outline')}
            >
              Directions to pickup
            </a>
          )}
          {status === 'accepted' && !volunteer && <SelfPickupAction allocation={allocation} run={run} />}
          <DeliverAction allocation={allocation} volunteer={volunteer} run={run} />
        </>
      )}

      {status === 'delivered' && (
        <p>
          {allocation.deliveredPlates} plates delivered, {allocation.peopleFed} people fed
          {allocation.deliveredAt && ` on ${formatDateTime(allocation.deliveredAt)}`}
        </p>
      )}
      {allocation.rejectionReason && <p className="text-sm">Reason: {allocation.rejectionReason}</p>}
    </div>
  )
}

export function NgoPage() {
  const { config, persona } = useApp()
  const { error, clearError, runWith } = useActionRunner()

  return (
    <Page title="NGO inbox" intro="Food offered to your kitchen.">
      {persona.ngoId && <NgoProfile ngoId={persona.ngoId} />}

      <ErrorBar message={error} onDismiss={clearError} />

      <div className="mt-6">
        <ApiView load={load} pollSeconds={config.pollSeconds}>
          {({ items, nextCursor }, refresh) => {
            const run = runWith(refresh)
            return (
              <div className="grid gap-6">
                {groups.map((group) => {
                  const members = items.filter((item) => group.statuses.includes(item.status))
                  return (
                    <section key={group.title}>
                      <h2 className="mb-3 text-lg font-bold text-maroon">
                        {group.title} ({members.length})
                      </h2>
                      <CardList items={members} itemKey={(item) => item.allocationId} empty={group.empty}>
                        {(item) => <AllocationCard allocation={item} run={run} />}
                      </CardList>
                    </section>
                  )
                })}
                {nextCursor && <p className="text-sm text-muted">Showing your latest {LIMIT} allocations.</p>}
              </div>
            )
          }}
        </ApiView>
      </div>
    </Page>
  )
}
