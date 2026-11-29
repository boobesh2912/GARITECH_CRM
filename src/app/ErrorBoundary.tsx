import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State { error: Error | null }

/** Last line of defence: show a readable message instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error): State { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('UI crashed:', error, info.componentStack) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="flex min-h-dvh items-center justify-center bg-canvas p-4">
        <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h1 className="text-lg font-semibold text-navy-950">Oops — this page hit a snag 😬</h1>
          <p className="mt-2 text-sm text-slate-600">
            Nothing was lost. Try reloading. If it keeps happening right after an update, the database may be missing the latest SQL update —
            run the newest file from the setup guide in Supabase, then reload.
          </p>
          <pre className="mt-3 max-h-32 overflow-auto rounded-lg bg-slate-100 p-2 text-xs break-words whitespace-pre-wrap text-slate-700">{this.state.error.message}</pre>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => window.location.reload()} className="h-10 rounded-lg bg-navy-900 px-4 text-sm font-medium text-white hover:bg-navy-800">Reload</button>
            <a href="/" className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium text-navy-800 ring-1 ring-slate-300 hover:bg-slate-50">Go home</a>
          </div>
        </div>
      </div>
    )
  }
}
