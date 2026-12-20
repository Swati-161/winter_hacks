import { Component, type ReactNode } from 'react'
import { Button } from './ui/button'
import { Card } from './ui/card'

/** Shows a message instead of a blank screen when rendering throws. Give it a `key` to reset it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Card role="alert" className="mx-auto my-6 max-w-md bg-rose-soft">
        <h1 className="text-xl font-bold text-maroon">This page stopped working</h1>
        <p className="mt-1">Reload to try again. Donations you already posted are saved.</p>
        <Button className="mt-3" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </Card>
    )
  }
}
