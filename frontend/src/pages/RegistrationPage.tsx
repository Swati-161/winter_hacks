import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  confirmSignUp,
  getRegistrationStatus,
  refreshSession,
  registerDonor,
  resendCode,
  saveSession,
  signIn,
  signUp,
  submitRegistrationRequest,
  type RegistrationStatus,
  type StorageCondition,
} from '../api'
import { useApp } from '../app/AppContext'
import { homeByRole } from '../app/roles'
import { LocationFields } from '../components/LocationFields'
import { Page } from '../components/Page'
import { Arrow } from '../components/ui/arrow'
import { Button } from '../components/ui/button'
import { buttonClass } from '../components/ui/buttonClass'
import { Card } from '../components/ui/card'
import { Choice, Field, Input } from '../components/ui/field'
import { formatDateTime, humanize } from '../lib/format'
import { errorMessage } from '../lib/useApi'

type RegisterRole = 'donor' | 'ngo' | 'volunteer'
type Step = 'choose' | 'account' | 'confirm' | 'signin'

const PASSWORD_HINT = 'At least 8 characters, with uppercase, lowercase, a number and a symbol.'

const roleOptions: { value: RegisterRole; title: string; text: string }[] = [
  { value: 'donor', title: 'Donor', text: 'Offer surplus food from events. You can start as soon as you confirm your email.' },
  { value: 'ngo', title: 'NGO', text: 'Receive surplus food. FeastForward reviews your request before you can start.' },
  { value: 'volunteer', title: 'Volunteer', text: 'Pick up food and take it to NGOs. FeastForward reviews your request before you can start.' },
]

function Message({ error, notice }: { error: string; notice: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-2xl bg-tag px-4 py-3">
          {notice}
        </p>
      )}
    </>
  )
}

function NgoQuestions({
  values,
  onChange,
  storage,
}: {
  values: Record<string, string>
  onChange: (change: Record<string, string>) => void
  storage: StorageCondition[]
}) {
  const selected = values.storageCapabilities ? values.storageCapabilities.split(',') : []
  return (
    <>
      <Field label="Organisation name">
        <Input required value={values.organisationName ?? ''} onChange={(event) => onChange({ organisationName: event.target.value })} />
      </Field>
      <Field label="Contact person">
        <Input required value={values.contactPerson ?? ''} onChange={(event) => onChange({ contactPerson: event.target.value })} />
      </Field>
      <Choice
        label="Does the NGO accept non-vegetarian food?"
        name="acceptsNonVeg"
        required
        value={values.acceptsNonVeg === '' || values.acceptsNonVeg === undefined ? null : values.acceptsNonVeg === 'true'}
        options={[
          { value: true, label: 'Yes' },
          { value: false, label: 'No' },
        ]}
        onChange={(value) => onChange({ acceptsNonVeg: String(value) })}
      />
      <fieldset>
        <legend className="font-medium">Storage capabilities</legend>
        <p className="text-sm text-muted">Choose every way the NGO can store food.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {storage.map((item) => (
            <label key={item} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-control bg-card px-4 has-checked:border-green-strong has-checked:bg-tag">
              <input
                type="checkbox"
                className="size-5 accent-green-strong"
                checked={selected.includes(item)}
                onChange={(event) => {
                  const next = event.target.checked ? [...selected, item] : selected.filter((value) => value !== item)
                  onChange({ storageCapabilities: next.join(',') })
                }}
              />
              {humanize(item)}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  )
}

/** Shared contact questions for NGO and volunteer requests. */
function ContactQuestions({
  values,
  onChange,
  check,
}: {
  values: Record<string, string>
  onChange: (change: Record<string, string>) => void
  check: ReadonlySet<string>
}) {
  const { config } = useApp()
  return (
    <>
      <Field label="Phone">
        <Input required type="tel" value={values.phone ?? ''} onChange={(event) => onChange({ phone: event.target.value })} />
      </Field>
      <LocationFields
        value={{ addressText: values.addressText ?? '', lat: values.lat ?? '', lng: values.lng ?? '' }}
        check={check}
        onChange={(change) => onChange(change as Record<string, string>)}
        addressLabel="Address"
        hint={`Enter the address and coordinates of your location. They start at the centre of ${config.seedCity.name}.`}
      />
    </>
  )
}

export function RegistrationPage({ mode }: { mode: 'register' | 'signin' }) {
  const { config, session, needsRole, reload } = useApp()
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>(mode === 'signin' ? 'signin' : 'choose')
  const [role, setRole] = useState<RegisterRole>('donor')
  const [name, setName] = useState('')
  const [email, setEmail] = useState(session?.email ?? '')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [details, setDetails] = useState<Record<string, string>>({
    addressText: config.seedCity.name,
    lat: String(config.seedCity.lat),
    lng: String(config.seedCity.lng),
    storageCapabilities: '',
  })
  const [status, setStatus] = useState<RegistrationStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const changeDetails = (change: Record<string, string>) => setDetails((previous) => ({ ...previous, ...change }))

  const loadStatus = useCallback(async () => {
    if (!session) return
    try {
      setStatus(await getRegistrationStatus(session.idToken))
    } catch (problem) {
      setError(errorMessage(problem))
    }
  }, [session])

  useEffect(() => {
    const token = session?.idToken
    if (!token) return
    let current = true
    getRegistrationStatus(token).then(
      (result) => {
        if (current) setStatus(result)
      },
      (problem: unknown) => {
        if (current) setError(errorMessage(problem))
      },
    )
    return () => {
      current = false
    }
  }, [session])

  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (problem) {
      setError(errorMessage(problem))
    }
    setBusy(false)
  }

  /** Refresh the token so it includes a newly assigned role, then open that role's page. */
  const enterApp = async (current = session) => {
    if (current) saveSession(await refreshSession(current))
    reload()
  }

  const finishRole = async (token: string) => {
    if (role === 'donor') {
      await registerDonor(token, name.trim())
      await enterApp()
      if (session) void navigate(homeByRole.donor)
      return
    }
    if (role === 'ngo') {
      if (!details.storageCapabilities) throw new Error('Choose at least one storage capability.')
      await submitRegistrationRequest(token, {
        requestedRole: 'ngo',
        organisationName: details.organisationName?.trim() ?? '',
        contactPerson: details.contactPerson?.trim() ?? '',
        phone: details.phone?.trim() ?? '',
        addressText: details.addressText?.trim() ?? '',
        lat: Number(details.lat),
        lng: Number(details.lng),
        acceptsNonVeg: details.acceptsNonVeg === 'true',
        storageCapabilities: details.storageCapabilities.split(',') as StorageCondition[],
      })
    } else {
      await submitRegistrationRequest(token, {
        requestedRole: 'volunteer',
        name: name.trim(),
        phone: details.phone?.trim() ?? '',
        addressText: details.addressText?.trim() ?? '',
        lat: Number(details.lat),
        lng: Number(details.lng),
      })
    }
    await loadStatus()
    setNotice('Your request was sent to FeastForward. You can use the app after it is approved.')
  }

  const createAccount = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      await signUp(email.trim(), password, role === 'ngo' ? details.contactPerson?.trim() ?? '' : name.trim())
      setStep('confirm')
      setNotice(`We sent a confirmation code to ${email.trim()}.`)
    })
  }

  const confirm = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      await confirmSignUp(email.trim(), code)
      const next = await signIn(email.trim(), password)
      saveSession(next)
      if (role === 'donor') {
        await registerDonor(next.idToken, name.trim())
        saveSession(await refreshSession(next))
        reload()
        return
      }
      await finishRole(next.idToken)
      reload()
    })
  }

  const logIn = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const next = await signIn(email.trim(), password)
      saveSession(next)
      const current = await getRegistrationStatus(next.idToken)
      if (current.role) saveSession(await refreshSession(next))
      reload()
    })
  }

  const submitPendingRole = (event: FormEvent) => {
    event.preventDefault()
    if (!session) return
    void run(() => finishRole(session.idToken))
  }

  if (session && !needsRole && status?.role) {
    return (
      <Page eyebrow="Account" title="Your account" intro={`Signed in as ${session.email}.`}>
        <Card className="grid gap-3">
          <p>
            Your role is <strong>{humanize(status.role)}</strong>.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link to={homeByRole[status.role]} className={buttonClass()}>
              Go to my page
              <Arrow />
            </Link>
          </div>
        </Card>
      </Page>
    )
  }

  if (session && needsRole) {
    const request = status?.request
    const pending = request?.status === 'pending'
    return (
      <Page eyebrow="Account" title="Registration" intro={`Signed in as ${session.email}. This account does not have a role yet.`}>
        <div className="grid max-w-2xl gap-4">
          <Message error={error} notice={notice} />
          {pending && request && (
            <Card className="grid gap-2 bg-surface-alt">
              <h2 className="text-xl font-bold">Request waiting for approval</h2>
              <p>
                Your {request.requestedRole === 'ngo' ? 'NGO' : 'volunteer'} request was sent on {formatDateTime(request.createdAt)}.
                FeastForward will review it.
              </p>
              <Button variant="outline" className="justify-self-start" onClick={() => void loadStatus()}>
                Check status
              </Button>
            </Card>
          )}
          {request?.status === 'approved' && (
            <Card className="grid gap-2 bg-tag">
              <p>Your request was approved.</p>
              <Button className="justify-self-start" onClick={() => void run(() => enterApp())}>
                Continue
              </Button>
            </Card>
          )}
          {request?.status === 'rejected' && (
            <Card className="grid gap-2 bg-danger-soft">
              <p>Your {request.requestedRole === 'ngo' ? 'NGO' : 'volunteer'} request was not approved.</p>
              {request.rejectionReason && <p>Reason: {request.rejectionReason}</p>}
              <p>You can send a new request or register as a donor.</p>
            </Card>
          )}
          {!pending && request?.status !== 'approved' && (
            <form onSubmit={submitPendingRole} className="grid gap-4">
              <Card className="grid gap-3">
                <h2 className="text-xl font-bold">Choose how to register</h2>
                <Choice
                  label="Register as"
                  name="role"
                  value={role}
                  options={roleOptions.map((item) => ({ value: item.value, label: item.title }))}
                  onChange={setRole}
                />
                {role !== 'ngo' && (
                  <Field label="Name">
                    <Input required value={name} onChange={(event) => setName(event.target.value)} />
                  </Field>
                )}
                {role === 'ngo' && (
                  <NgoQuestions values={details} onChange={changeDetails} storage={config.storageConditions} />
                )}
                {role !== 'donor' && <ContactQuestions values={details} onChange={changeDetails} check={new Set()} />}
              </Card>
              <Button type="submit" disabled={busy}>
                {busy ? 'Sending…' : role === 'donor' ? 'Register as donor' : 'Send request for approval'}
              </Button>
            </form>
          )}
        </div>
      </Page>
    )
  }

  return (
    <Page
      eyebrow="Account"
      title={step === 'signin' ? 'Sign in' : 'Register'}
      intro={
        step === 'signin'
          ? 'Sign in with the email and password for your FeastForward account.'
          : 'Create an account as a donor, an NGO, or a volunteer.'
      }
    >
      <div className="grid max-w-2xl gap-4">
        <Message error={error} notice={notice} />

        {step === 'choose' && (
          <div className="grid gap-3">
            {roleOptions.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setRole(item.value)
                  setStep('account')
                }}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-[28px] border border-line bg-card p-6 text-left shadow-soft transition-colors hover:border-green-strong"
              >
                <span>
                  <span className="block font-heading text-xl font-bold tracking-[-0.02em]">{item.title}</span>
                  <span className="mt-1 block text-muted">{item.text}</span>
                </span>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line">
                  <Arrow />
                </span>
              </button>
            ))}
            <p>
              Already have an account?{' '}
              <Link to="/signin" className="font-semibold underline">
                Sign in
              </Link>
            </p>
          </div>
        )}

        {step === 'account' && (
          <form onSubmit={createAccount} className="grid gap-4">
            <Card className="grid gap-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-bold">
                  Register as {role === 'ngo' ? 'an NGO' : role === 'volunteer' ? 'a volunteer' : 'a donor'}
                </h2>
                <Button variant="outline" onClick={() => setStep('choose')}>
                  Change
                </Button>
              </div>
              {role !== 'ngo' && (
                <Field label="Name">
                  <Input required value={name} onChange={(event) => setName(event.target.value)} />
                </Field>
              )}
              {role === 'ngo' && <NgoQuestions values={details} onChange={changeDetails} storage={config.storageConditions} />}
              {role !== 'donor' && <ContactQuestions values={details} onChange={changeDetails} check={new Set()} />}
              <Field label="Email">
                <Input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              </Field>
              <Field label="Password" hint={PASSWORD_HINT}>
                <Input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              {role !== 'donor' && (
                <p className="text-sm text-muted">
                  {role === 'ngo'
                    ? 'Capacity and demand are set on the NGO profile after approval.'
                    : 'Availability and vehicle capacity are set on the volunteer profile after approval.'}
                </p>
              )}
            </Card>
            <Button type="submit" disabled={busy}>
              {busy ? 'Creating account…' : role === 'donor' ? 'Register as donor' : 'Create account and send request'}
            </Button>
          </form>
        )}

        {step === 'confirm' && (
          <form onSubmit={confirm} className="grid gap-4">
            <Card className="grid gap-4">
              <h2 className="text-xl font-bold">Confirm your email</h2>
              <Field label="Confirmation code">
                <Input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} />
              </Field>
              <Button
                variant="outline"
                className="justify-self-start"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await resendCode(email.trim())
                    setNotice(`We sent a new code to ${email.trim()}.`)
                  })
                }
              >
                Send a new code
              </Button>
            </Card>
            <Button type="submit" disabled={busy}>
              {busy ? 'Confirming…' : 'Confirm email'}
            </Button>
          </form>
        )}

        {step === 'signin' && (
          <form onSubmit={logIn} className="grid gap-4">
            <Card className="grid gap-4">
              <Field label="Email">
                <Input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              </Field>
              <Field label="Password">
                <Input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              </Field>
            </Card>
            <Button type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
            <p>
              New to FeastForward?{' '}
              <Link to="/register" className="font-semibold underline">
                Register
              </Link>
            </p>
          </form>
        )}
      </div>
    </Page>
  )
}
