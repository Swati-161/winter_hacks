import { listAllocations, listDonations, type Allocation, type AllocationStatus, type Donation } from '../api'
import { useApp } from '../app/AppContext'
import { DeliverAction, OfferActions, SelfPickupAction } from '../components/AllocationActions'
import { ApiView } from '../components/ApiView'
import { Countdown } from '../components/Countdown'
import { Deadline } from '../components/Deadline'
import { FoodBadges } from '../components/FoodBadges'
import { MatchSourceBadge } from '../components/MatchSourceBadge'
import { NgoProfile } from '../components/NgoProfile'
import { Plates } from '../components/Plates'
import { RouteMap } from '../components/RouteMap'
import { CardList, Page } from '../components/Page'
import { ListSkeleton } from '../components/Skeleton'
import { StatusBadge } from '../components/StatusBadge'
import { VolunteerTracking } from '../components/VolunteerTracking'
import { Arrow } from '../components/ui/arrow'
import { buttonClass } from '../components/ui/buttonClass'
import { formatDateTime } from '../lib/format'
import { directionsUrl } from '../lib/maps'
import { useActionRunner, type RunAction } from '../lib/useActions'
import { volunteerName } from '../lib/volunteers'

/** The most the API returns in one page. */
const LIMIT = 50
type MatchSources = Map<string, Donation['matchSource']>

/** Allocations come without `matchSource`, so offers take it from their donation. */
async function loadMatchSources(allocations: Allocation[]): Promise<MatchSources> {
  if (!allocations.some((item) => item.status === 'matched')) return new Map()
  try {
    const { items } = await listDonations({ limit: LIMIT })
    return new Map(items.map((item) => [item.donationId, item.matchSource]))
  } catch {
    // Only a badge: the offers still work without it.
    return new Map()
  }
}

async function load() {
  const response = await listAllocations({ limit: LIMIT })
  return { ...response, matchSources: await loadMatchSources(response.items) }
}

const groups: { title: string; statuses: AllocationStatus[]; empty: string }[] = [
  { title: 'Offers', statuses: ['matched'], empty: 'No offers right now.' },
  { title: 'Accepted', statuses: ['accepted'], empty: 'Nothing waiting for pickup.' },
  { title: 'Picked up', statuses: ['picked_up'], empty: 'Nothing on the way.' },
  { title: 'Done', statuses: ['delivered', 'rejected', 'timed_out', 'expired'], empty: 'Nothing finished yet.' },
]

function AllocationCard({
  allocation,
  matchSource,
  run,
}: {
  allocation: Allocation
  matchSource: Donation['matchSource'] | undefined
  run: RunAction
}) {
  const { personas } = useApp()
  const { status, donation, volunteerId } = allocation
  const onTheWay = status === 'accepted' || status === 'picked_up'
  const open = status === 'matched' || onTheWay
  const volunteer = volunteerId === null ? null : volunteerName(personas, volunteerId)

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{donation.donorName}</h3>
        <StatusBadge status={status} />
      </div>
      <Plates count={allocation.allocatedPlates} />
      <FoodBadges items={donation.foodItems} />
      <p className="text-sm text-muted">
        {donation.addressText}
        {open && allocation.routeEtaMinutes !== null && `, about ${allocation.routeEtaMinutes} min away`}
      </p>

      {open && allocation.safeUntil ? (
        <Countdown safeUntil={allocation.safeUntil} serverTime={allocation.serverTime} />
      ) : (
        <Deadline at={allocation.safeUntil} />
      )}

      {status === 'matched' && (
        <>
          <div className="empty:hidden">
            <MatchSourceBadge source={matchSource} />
          </div>
          {allocation.matchReason && (
            <p className="text-sm">
              <strong>Why this match:</strong> {allocation.matchReason}
            </p>
          )}
          <OfferActions allocation={allocation} run={run} />
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Show route</summary>
            <div className="mt-2">
              <RouteMap routeId={allocation.allocationId} />
            </div>
          </details>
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
              <Arrow />
            </a>
          )}
          {status === 'accepted' && !volunteer && <SelfPickupAction allocation={allocation} run={run} />}
          {volunteerId ? (
            <div data-tracking>
              <VolunteerTracking
                allocationId={allocation.allocationId}
                title={`Delivery from ${donation.donorName}`}
                plates={allocation.allocatedPlates}
              />
            </div>
          ) : (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Show route</summary>
              <div className="mt-2">
                <RouteMap routeId={allocation.allocationId} />
              </div>
            </details>
          )}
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
  const runWith = useActionRunner()

  return (
    <Page eyebrow="NGO" title="NGO inbox" intro="Food offered to your kitchen.">
      {persona.ngoId && <NgoProfile ngoId={persona.ngoId} />}

      <div className="mt-10">
        <ApiView load={load} skeleton={<ListSkeleton />} pollSeconds={config.pollSeconds}>
          {({ items, nextCursor, matchSources }, refresh) => {
            const run = runWith(refresh)
            return (
              <div className="grid gap-10">
                {groups.map((group) => {
                  const members = items.filter((item) => group.statuses.includes(item.status))
                  return (
                    <section key={group.title}>
                      <h2 className="mb-4 text-2xl font-bold">
                        {group.title} ({members.length})
                      </h2>
                      <CardList items={members} itemKey={(item) => item.allocationId} empty={group.empty}>
                        {(item) => (
                          <AllocationCard
                            allocation={item}
                            matchSource={matchSources.get(item.donationId)}
                            run={run}
                          />
                        )}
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
