import { listMyTasks } from '../api'
import { ApiView } from '../components/ApiView'
import { Deadline } from '../components/Deadline'
import { CardList, Page } from '../components/Page'
import { StatusBadge } from '../components/StatusBadge'

export function VolunteerPage() {
  return (
    <Page title="My pickups" intro="Deliveries assigned to you.">
      <ApiView load={listMyTasks}>
        {({ items }) => (
          <CardList items={items} itemKey={(item) => item.taskId} empty="No pickups assigned right now.">
            {(item) => (
              <>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{item.allocatedPlates} plates</h2>
                  <StatusBadge status={item.status} />
                </div>
                <p className="mt-1">
                  From {item.pickup.label}, {item.pickup.addressText}
                </p>
                <p>
                  To {item.dropoff.label}, {item.dropoff.addressText}
                </p>
                <Deadline at={item.safeUntil} />
              </>
            )}
          </CardList>
        )}
      </ApiView>
    </Page>
  )
}
