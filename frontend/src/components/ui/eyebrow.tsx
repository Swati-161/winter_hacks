/** Small tag above a page heading. */
export const Eyebrow = ({ children }: { children: string }) => (
  <p className="mb-3 inline-block rounded-lg bg-tag px-3 py-1.5 text-sm font-semibold text-tag-ink">{children}</p>
)
