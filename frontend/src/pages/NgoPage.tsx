import { listAllocations } from '../api'
import { ApiView } from '../components/ApiView'
import { Deadline } from '../components/Deadline'
import { CardList, Page } from '../components/Page'
import { StatusBadge } from '../components/StatusBadge'

const load = () => listAllocations()

export function NgoPage() {
  return (
    <Page title="NGO inbox" intro="Food offered to your kitchen.">
      <ApiView load={load}>
        {({ items }) => (
          <CardList items={items} itemKey={(item) => item.allocationId} empty="No offers right now.">
            {(item) => (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{item.donation.donorName}</h2>
                  <StatusBadge status={item.status} />
                </div>
                <p className="mt-1">
                  {item.allocatedPlates} plates: {item.donation.foodItems.map((food) => food.name).join(', ')}
                </p>
                <p className="text-sm text-muted">{item.donation.addressText}</p>
                <Deadline at={item.safeUntil} />
              </>
            )}
          </CardList>
        )}
      </ApiView>
    </Page>
  )
}
