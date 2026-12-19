import { useState } from 'react'
import { listAllocations, type Allocation, type AllocationStatus } from '../api'
import { useApp } from '../app/AppContext'
import { DeliverAction, OfferActions, PickupAction, type RunAction } from '../components/AllocationActions'
import { ApiView } from '../components/ApiView'
import { Countdown } from '../components/Countdown'
import { Deadline } from '../components/Deadline'
import { FoodBadges } from '../components/FoodBadges'
import { NgoProfile } from '../components/NgoProfile'
import { CardList, Page } from '../components/Page'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/button'
import { buttonClass } from '../components/ui/buttonClass'
import { formatDateTime } from '../lib/format'
import { errorMessage } from '../lib/useApi'

/** The most the API returns in one page. */
const LIMIT = 50
const load = () => listAllocations({ limit: LIMIT })

const groups: { title: string; statuses: AllocationStatus[]; empty: string }[] = [
  { title: 'Offers', statuses: ['matched'], empty: 'No offers right now.' },
  { title: 'Accepted', statuses: ['accepted'], empty: 'Nothing waiting for pickup.' },
  { title: 'Picked up', statuses: ['picked_up'], empty: 'Nothing on the way.' },
  { title: 'Done', statuses: ['delivered', 'rejected', 'timed_out', 'expired'], empty: 'Nothing finished yet.' },
]

const directionsUrl = ({ lat, lng }: { lat: number; lng: number }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`

function AllocationCard({ allocation, run }: { allocation: Allocation; run: RunAction }) {
  const { personas } = useApp()
  const { status, donation, volunteerId } = allocation
  const onTheWay = status === 'accepted' || status === 'picked_up'
  const open = status === 'matched' || onTheWay
  // The API gives only the volunteer's id; the demo personas have the name.
  const volunteer = personas.find((item) => volunteerId !== null && item.volunteerId === volunteerId)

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
            {volunteerId === null
              ? 'No volunteer assigned. Please collect this yourself.'
              : `Volunteer: ${volunteer?.displayName ?? volunteerId}`}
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
          {status === 'accepted' && volunteerId === null && <PickupAction allocation={allocation} run={run} />}
          <DeliverAction allocation={allocation} run={run} />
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
  const [error, setError] = useState<string | null>(null)

  return (
    <Page title="NGO inbox" intro="Food offered to your kitchen.">
      {persona.ngoId && <NgoProfile ngoId={persona.ngoId} />}

      {/* Kept outside the cards: a failed action often moves its card to another group. */}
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
          {({ items, nextCursor }, refresh) => {
            const run: RunAction = async (action) => {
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
