import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Card } from './ui/card'

/** One grey bar. Put bars inside `Loading`, which announces the state. */
export const Bar = ({ className }: { className?: string }) => (
  <div className={cn('h-4 rounded-lg bg-line motion-safe:animate-pulse', className)} />
)

export function Loading({ children }: { children: ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true">{children}</div>
    </div>
  )
}

const LoadingCard = () => (
  <Card className="grid gap-3">
    <div className="flex justify-between gap-6">
      <Bar className="h-5 w-1/2" />
      <Bar className="h-5 w-20" />
    </div>
    <Bar className="w-2/3" />
    <Bar className="w-1/3" />
    <Bar className="h-14" />
  </Card>
)

export const ListSkeleton = () => (
  <Loading>
    <div className="grid gap-4 md:grid-cols-2">
      <LoadingCard />
      <LoadingCard />
    </div>
  </Loading>
)

export const ProfileSkeleton = () => (
  <Loading>
    <Card className="grid gap-3">
      <Bar className="h-5 w-1/2" />
      <Bar className="w-2/3" />
      <Bar className="h-14" />
    </Card>
  </Loading>
)

export const DetailSkeleton = () => (
  <Loading>
    <div className="grid gap-4">
      <Bar className="h-8 w-2/3" />
      <Card className="grid gap-4">
        <Bar className="h-7" />
        <Bar className="w-1/2" />
        <Bar className="h-14" />
      </Card>
      <LoadingCard />
    </div>
  </Loading>
)

export const StatsSkeleton = () => (
  <Loading>
    <Bar className="mx-auto h-18 w-56 md:h-24" />
    <Bar className="mx-auto mt-4 w-32" />
    <div className="my-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((item) => (
        <Card key={item} className="grid gap-2">
          <Bar className="h-7 w-1/2" />
          <Bar />
        </Card>
      ))}
    </div>
    <div className="grid gap-4 md:grid-cols-2">
      <LoadingCard />
      <LoadingCard />
    </div>
  </Loading>
)
