import { Link } from 'react-router-dom'
import { listDonations, type Donation } from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from '../components/ApiView'
import { Countdown } from '../components/Countdown'
import { Deadline } from '../components/Deadline'
import { FoodBadges } from '../components/FoodBadges'
import { CardList, Page } from '../components/Page'
import { Plates } from '../components/Plates'
import { ListSkeleton } from '../components/Skeleton'
import { StatusBadge } from '../components/StatusBadge'
import { Arrow } from '../components/ui/arrow'
import { buttonClass } from '../components/ui/buttonClass'
import { isClosed, sortForList, unallocatedText } from '../lib/donationStatus'
import { formatDateTime } from '../lib/format'

/** The most the API returns in one page. */
const LIMIT = 50
const load = () => listDonations({ limit: LIMIT })

/** The title link covers the whole card, so the card needs `relative` and shows the focus outline. */
function DonationCard({ donation }: { donation: Donation }) {
  const { status, safeUntil, deliveredAt, plates, deliveredPlates, remainingPlates } = donation
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 text-lg font-bold break-words">
          <Link
            to={`/donor/donations/${encodeURIComponent(donation.donationId)}`}
            className="outline-none after:absolute after:inset-0 after:rounded-[28px]"
          >
            {donation.donorName}
          </Link>
        </h2>
        <StatusBadge status={status} />
      </div>
      <Plates count={plates} />
      <FoodBadges items={donation.foodItems} />
      {deliveredPlates > 0 && deliveredPlates < plates && (
        <p className="text-sm">
          {deliveredPlates} of {plates} plates delivered
        </p>
      )}
      {remainingPlates > 0 && status !== 'needs_review' && status !== 'delivered' && (
        <p className="text-sm font-medium">{unallocatedText(donation)}</p>
      )}
      {safeUntil && !isClosed(status) && status !== 'needs_review' && (
        <Countdown safeUntil={safeUntil} serverTime={donation.serverTime} />
      )}
      <div className="mt-auto flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm break-words text-muted">{donation.addressText}</p>
          {status === 'delivered' && deliveredAt ? (
            <p className="text-sm text-muted">
              Delivered: <time dateTime={deliveredAt}>{formatDateTime(deliveredAt)}</time>
            </p>
          ) : (
            (isClosed(status) || status === 'needs_review') && <Deadline at={safeUntil} />
          )}
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line">
          <Arrow />
        </span>
      </div>
    </div>
  )
}

export function DonorPage() {
  const { config } = useApp()
  return (
    <Page eyebrow="Donor" title="My donations" intro="Surplus food you have offered, and where it is going.">
      <Link to="/donor/new" className={buttonClass('primary', 'mb-6 w-full sm:w-auto')}>
        Donate surplus food
      </Link>
      <ApiView load={load} skeleton={<ListSkeleton />} pollSeconds={config.pollSeconds}>
        {({ items, nextCursor }) => (
          <>
            <CardList
              items={sortForList(items)}
              itemKey={(item) => item.donationId}
              empty="No donations yet. Post your surplus food and follow it here."
              cardClassName="relative transition-colors hover:border-green-strong has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-green-strong"
            >
              {(item) => <DonationCard donation={item} />}
            </CardList>
            {nextCursor && <p className="mt-3 text-sm text-muted">Showing your latest {LIMIT} donations.</p>}
          </>
        )}
      </ApiView>
    </Page>
  )
}
