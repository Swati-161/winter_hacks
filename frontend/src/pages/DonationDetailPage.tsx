import { useCallback } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { getDonation, type AllocationSummary, type Donation } from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from '../components/ApiView'
import { Countdown } from '../components/Countdown'
import { Deadline } from '../components/Deadline'
import { FoodBadges } from '../components/FoodBadges'
import { MatchSourceBadge } from '../components/MatchSourceBadge'
import { CardList } from '../components/Page'
import { DetailSkeleton } from '../components/Skeleton'
import { StatusBadge } from '../components/StatusBadge'
import { StatusStepper } from '../components/StatusStepper'
import { VolunteerTracking } from '../components/VolunteerTracking'
import { Card } from '../components/ui/card'
import { Eyebrow } from '../components/ui/eyebrow'
import { beforeDeadline, isClosed, statusMessage } from '../lib/donationStatus'
import { formatDateTime, humanize } from '../lib/format'
import { volunteerName } from '../lib/volunteers'

function AllocationCard({ allocation, donation }: { allocation: AllocationSummary; donation: Donation }) {
  const { personas } = useApp()
  const rejection =
    allocation.status === 'rejected' ? donation.rejections.find((item) => item.ngoId === allocation.ngoId) : undefined
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{allocation.ngoName}</h3>
        <StatusBadge status={allocation.status} />
      </div>
      <p className="mt-1">
        <strong>{allocation.allocatedPlates}</strong> plates
      </p>
      {allocation.routeEtaMinutes !== null && (
        <p className="text-sm text-muted">About {allocation.routeEtaMinutes} min travel</p>
      )}
      {allocation.status === 'matched' && allocation.responseDeadline && (
        <p className="text-sm text-muted">Reply due by {formatDateTime(allocation.responseDeadline)}</p>
      )}
      {allocation.volunteerId && (
        <p className="text-sm font-medium">Assigned to {volunteerName(personas, allocation.volunteerId)}</p>
      )}
      {allocation.volunteerId && (allocation.status === 'accepted' || allocation.status === 'picked_up') && (
        <div className="mt-3" data-tracking>
          <VolunteerTracking
            allocationId={allocation.allocationId}
            title={`Delivery to ${allocation.ngoName}`}
            plates={allocation.allocatedPlates}
          />
        </div>
      )}
      {rejection && <p className="text-sm text-muted">Reason: {rejection.reason}</p>}
    </>
  )
}

function Detail({ donation, reviewReasons }: { donation: Donation; reviewReasons: string[] }) {
  const log = donation.agentLog ?? []
  const ngoName = (ngoId: string | null) => donation.allocations.find((item) => item.ngoId === ngoId)?.ngoName

  return (
    <div className="grid gap-4">
      <div>
        <Eyebrow>Donation</Eyebrow>
        <h1 className="text-4xl leading-tight font-extrabold break-words md:text-5xl">{donation.donorName}</h1>
        <div className="mt-3 flex flex-wrap gap-2">
          <StatusBadge status={donation.status} />
          {donation.allocations.length > 0 && <MatchSourceBadge source={donation.matchSource} />}
        </div>
      </div>

      <Card className="grid gap-4">
        <StatusStepper donation={donation} />
        <p aria-live="polite">{statusMessage(donation)}</p>
        {donation.status === 'needs_review' && reviewReasons.length > 0 && (
          <ul className="list-disc pl-5 text-sm">
            {reviewReasons.map((reason) => (
              <li key={reason}>{humanize(reason)}</li>
            ))}
          </ul>
        )}
        {donation.safeUntil && !isClosed(donation.status) ? (
          <Countdown safeUntil={donation.safeUntil} serverTime={donation.serverTime} />
        ) : (
          <Deadline at={donation.safeUntil} />
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-xl font-bold">{donation.plates} plates</h2>
        <dl className="mb-3 grid grid-cols-3 gap-2 text-center">
          {[
            { label: 'Offered to NGOs', value: donation.allocatedPlates },
            { label: 'Delivered', value: donation.deliveredPlates },
            { label: beforeDeadline(donation) || donation.remainingPlates === 0 ? 'No NGO yet' : 'No NGO', value: donation.remainingPlates },
          ].map((item) => (
            <div key={item.label} className="flex flex-col-reverse rounded-xl bg-surface-alt px-2 py-2">
              <dt className="text-sm text-muted">{item.label}</dt>
              <dd className="text-xl font-bold">{item.value}</dd>
            </div>
          ))}
        </dl>
        <FoodBadges items={donation.foodItems} />
        {donation.imageKeys.length > 0 && (
          <p className="mt-2 text-sm text-muted">
            {donation.imageKeys.length} {donation.imageKeys.length === 1 ? 'photo' : 'photos'} attached
          </p>
        )}
        <p className="mt-2 text-sm text-muted">
          {humanize(donation.category)}
          {donation.storageCondition && `, ${humanize(donation.storageCondition).toLowerCase()}`}. Pickup:{' '}
          {donation.addressText}
        </p>
      </Card>

      <section>
        <h2 className="mt-4 mb-4 text-2xl font-bold">NGOs</h2>
        {donation.matchReason && (
          <p className="mb-3">
            <strong>Why this match:</strong> {donation.matchReason}
          </p>
        )}
        <CardList
          items={donation.allocations}
          itemKey={(item) => item.allocationId}
          empty="No plates have been offered to an NGO yet."
        >
          {(item) => <AllocationCard allocation={item} donation={donation} />}
        </CardList>
      </section>

      {log.length > 0 && (
        <Card>
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
              Agent log ({log.length})
            </summary>
            <ol className="mt-2 grid gap-3">
              {log.map((entry, index) => (
                <li key={index} className="border-l-4 border-green pl-3">
                  <p className="font-medium">
                    {humanize(entry.action)}
                    {ngoName(entry.ngoId) && `: ${ngoName(entry.ngoId)}`}
                  </p>
                  <p>{entry.reason}</p>
                  <p className="text-sm text-muted">{formatDateTime(entry.at)}</p>
                </li>
              ))}
            </ol>
          </details>
        </Card>
      )}
    </div>
  )
}

export function DonationDetailPage() {
  const { config, persona } = useApp()
  const admin = persona.role === 'admin'
  const { donationId = '' } = useParams()
  // The reasons come only in the create response, so the form passes them along.
  const reviewReasons = (useLocation().state as { reviewReasons?: string[] } | null)?.reviewReasons ?? []
  const load = useCallback(() => getDonation(donationId), [donationId])

  return (
    <>
      <Link to={admin ? '/admin' : '/donor'} className="mb-2 inline-flex min-h-11 items-center font-semibold underline">
        {admin ? 'Back to command centre' : 'Back to my donations'}
      </Link>
      <ApiView
        key={donationId}
        load={load}
        skeleton={<DetailSkeleton />}
        pollSeconds={config.pollSeconds}
        notFound={<Card>This donation doesn't exist, or it belongs to another donor.</Card>}
      >
        {(donation) => <Detail donation={donation} reviewReasons={reviewReasons} />}
      </ApiView>
    </>
  )
}
