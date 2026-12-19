import { listDonations } from '../api'
import { ApiView } from '../components/ApiView'
import { Deadline } from '../components/Deadline'
import { CardList, Page } from '../components/Page'
import { StatusBadge } from '../components/StatusBadge'

const load = () => listDonations()

export function DonorPage() {
  return (
    <Page title="My donations" intro="Surplus food you have offered, and where it is going.">
      <ApiView load={load}>
        {({ items }) => (
          <CardList items={items} itemKey={(item) => item.donationId} empty="You have no donations yet.">
            {(item) => (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{item.donorName}</h2>
                  <StatusBadge status={item.status} />
                </div>
                <p className="mt-1">
                  {item.plates} plates: {item.foodItems.map((food) => food.name).join(', ')}
                </p>
                <p className="text-sm text-muted">{item.addressText}</p>
                <Deadline at={item.safeUntil} />
              </>
            )}
          </CardList>
        )}
      </ApiView>
    </Page>
  )
}
