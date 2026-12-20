import { useState } from 'react'
import { presignUpload } from '../api'
import { useApp } from '../app/AppContext'
import { errorMessage } from '../lib/useApi'
import { Card } from './ui/card'

const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 5 * 1024 * 1024

/** Uploads photos of the surplus food and returns their image keys for the donation. */
export function ImageUpload({ imageKeys, onChange }: { imageKeys: string[]; onChange: (keys: string[]) => void }) {
  const { config } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!config.uploadsEnabled) return null

  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    setError('')
    const added: string[] = []
    try {
      for (const file of Array.from(files)) {
        if (!TYPES.includes(file.type)) throw new Error(`${file.name}: choose a JPEG, PNG or WebP image.`)
        if (file.size > MAX_BYTES) throw new Error(`${file.name}: the image must be 5 MB or smaller.`)
        const presigned = await presignUpload({ fileName: file.name, contentType: file.type, byteSize: file.size })
        const response = await fetch(presigned.uploadUrl, {
          method: 'PUT',
          headers: presigned.headers,
          body: file,
        })
        if (!response.ok) throw new Error(`${file.name}: the upload failed (HTTP ${response.status}).`)
        added.push(presigned.imageKey)
      }
    } catch (problem) {
      setError(errorMessage(problem))
    }
    if (added.length) onChange([...imageKeys, ...added])
    setBusy(false)
  }

  return (
    <Card className="grid gap-3">
      <div>
        <h2 className="text-xl font-bold">Photos (optional)</h2>
        <p className="text-sm text-muted">Add photos of the surplus food. JPEG, PNG or WebP, up to 5 MB each.</p>
      </div>
      <label className="block font-medium">
        <span className="mb-1 block">Choose photos</span>
        <input
          type="file"
          accept={TYPES.join(',')}
          multiple
          disabled={busy}
          onChange={(event) => {
            void upload(event.target.files)
            event.target.value = ''
          }}
          className="block w-full text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-solid file:border-line file:bg-card file:px-6 file:text-[13px] file:font-semibold file:tracking-[0.08em] file:text-ink file:uppercase hover:file:bg-surface-alt disabled:opacity-50"
        />
      </label>
      {busy && <p role="status">Uploading…</p>}
      {error && (
        <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3">
          {error}
        </p>
      )}
      {imageKeys.length > 0 && (
        <ul className="grid gap-2">
          {imageKeys.map((key) => (
            <li key={key} className="flex items-center justify-between gap-2 rounded-2xl bg-surface-alt px-4 py-2 text-sm">
              <span className="min-w-0 truncate">Uploaded: {key.split('/').pop()}</span>
              <button
                type="button"
                className="min-h-11 cursor-pointer px-2 font-semibold text-ink underline"
                onClick={() => onChange(imageKeys.filter((item) => item !== key))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
