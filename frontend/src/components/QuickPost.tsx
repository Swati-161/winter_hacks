import { useState, type FormEvent } from 'react'
import { parseDonation, type ParseDonationResponse } from '../api'
import { useToast } from '../app/ToastContext'
import { errorMessage } from '../lib/useApi'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Field, Textarea } from './ui/field'

/** The API's limit. */
const MAX_LENGTH = 4000

/** Reads pasted text into the form below. The text stays here whatever the API answers. */
export function QuickPost({ onExtracted }: { onExtracted: (response: ParseDonationResponse) => void }) {
  const { showError, clearToasts } = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ParseDonationResponse | null>(null)

  const parse = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    setResult(null)
    clearToasts()
    try {
      const response = await parseDonation({ text: text.trim() })
      setResult(response)
      if (response.source !== 'fallback') onExtracted(response)
    } catch (problem) {
      showError(errorMessage(problem))
    }
    setBusy(false)
  }

  return (
    <Card>
      <form onSubmit={parse} className="grid gap-3">
        <h2 className="text-lg font-bold text-maroon">Quick post with AI</h2>
        <Field label="Describe the surplus food" hint="We fill in the form below. Nothing is posted until you check it and post it.">
          <Textarea
            rows={3}
            maxLength={MAX_LENGTH}
            placeholder="e.g. About 80 plates of dal makhani and jeera rice left from a wedding at Sector 18 Noida, cooked at 8 pm, kept hot"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        <Button type="submit" disabled={busy || !text.trim()} className="justify-self-start">
          {busy ? 'Reading…' : 'Fill the form'}
        </Button>
        <div role="status">
          {result && (
            <div className="rounded-xl bg-marigold-soft px-3 py-2">
              <p>
                {result.source === 'fallback'
                  ? (result.fallbackMessage ?? "Couldn't read that automatically. Please fill in the details.")
                  : 'Form filled in. Check the highlighted fields before you post.'}
              </p>
              {result.warnings.map((warning) => (
                <p key={warning} className="mt-1 text-sm">
                  {warning}
                </p>
              ))}
            </div>
          )}
        </div>
      </form>
    </Card>
  )
}
