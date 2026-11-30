import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { errorMessage } from '@/lib/errors'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormError, Textarea } from '@/components/ui/form'
import { useToast } from '@/components/ui/Toast'
import type { Permission } from '@/types/db'
import { usePermissionCatalog, useRequestAccess } from './api'
import { PermissionPicker } from './PermissionPicker'

/** "I need to do something I can't" → ask the founder. Only offers things the person doesn't already have. */
export function RequestAccessDialog({ open, onClose, preselect }: { open: boolean; onClose: () => void; preselect?: Permission[] }) {
  const { permissions } = useAuth()
  const toast = useToast()
  const { data: catalog } = usePermissionCatalog()
  const request = useRequestAccess()
  const [picked, setPicked] = useState<Permission[]>(preselect ?? [])
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const options = (catalog ?? []).filter((p) => !permissions.has(p.key))

  async function submit() {
    if (!picked.length) return setError('Tick what you need access to.')
    if (reason.trim().length < 3) return setError('Tell the founder why you need it.')
    try {
      await request.mutateAsync({ keys: picked, reason: reason.trim() })
      toast.success('Request sent. You’ll get a notification when it’s decided.')
      setPicked([]); setReason(''); setError(null); onClose()
    } catch (e) { setError(errorMessage(e)) }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Ask for extra access" description="The founder gets a notification and can approve it for a day, a week, or longer."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="dark" loading={request.isPending} onClick={() => void submit()}>Send request</Button></>}>
      <div className="space-y-5">
        <FormError message={error} />
        <PermissionPicker options={options} selected={picked} onChange={setPicked} />
        <Field label="Why do you need it?" required>{(id) => <Textarea id={id} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. I’m covering Divakar’s leads this week" />}</Field>
      </div>
    </Dialog>
  )
}
