import { Link } from 'react-router-dom'
import { listDonations } from '../api'
import { useApp } from '../app/AppContext'
import { ApiView } from '../components/ApiView'
import { Countdown } from '../components/Countdown'
import { Deadline } from '../components/Deadline'
import { CardList, Page } from '../components/Page'
import { ListSkeleton } from '../components/Skeleton'
import { StatusBadge } from '../components/StatusBadge'
import { Arrow } from '../components/ui/arrow'
import { buttonClass } from '../components/ui/buttonClass'
import { isClosed, unallocatedText } from '../lib/donationStatus'

/** The most the API returns in one page. */
const LIMIT = 50
const load = () => listDonations({ limit: LIMIT })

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
            <CardList items={items} itemKey={(item) => item.donationId} empty="No donations yet. Post your surplus food and follow it here.">
              {(item) => (
                <div className="grid gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-bold">
                      <Link
                        to={`/donor/donations/${encodeURIComponent(item.donationId)}`}
                        className="inline-flex min-h-11 items-center gap-3 hover:underline"
                      >
                        {item.donorName}
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line">
                          <Arrow />
                        </span>
                      </Link>
                    </h2>
                    <StatusBadge status={item.status} />
                  </div>
                  <p>
                    {item.plates} plates: {item.foodItems.map((food) => food.name).join(', ')}
                  </p>
                  {item.deliveredPlates > 0 && item.deliveredPlates < item.plates && (
                    <p className="text-sm">
                      {item.deliveredPlates} of {item.plates} plates delivered
                    </p>
                  )}
                  {item.remainingPlates > 0 && item.status !== 'needs_review' && item.status !== 'delivered' && (
                    <p className="text-sm font-medium">{unallocatedText(item)}</p>
                  )}
                  <p className="text-sm text-muted">{item.addressText}</p>
                  {item.safeUntil && !isClosed(item.status) ? (
                    <Countdown safeUntil={item.safeUntil} serverTime={item.serverTime} />
                  ) : (
                    <Deadline at={item.safeUntil} />
                  )}
                </div>
              )}
            </CardList>
            {nextCursor && <p className="mt-3 text-sm text-muted">Showing your latest {LIMIT} donations.</p>}
          </>
        )}
      </ApiView>
    </Page>
  )
}
