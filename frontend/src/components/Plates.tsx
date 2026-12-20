/** A plate count, with the number standing out. */
export const Plates = ({ count }: { count: number }) => (
  <p>
    <strong className="font-heading text-2xl font-bold tabular-nums">{count}</strong> {count === 1 ? 'plate' : 'plates'}
  </p>
)
