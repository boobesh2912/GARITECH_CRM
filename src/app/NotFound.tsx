import { ButtonLink } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/display'

export function NotFound() {
  return <EmptyState title="Page not found" description="The page you’re looking for doesn’t exist or has moved." action={<ButtonLink to="/" variant="secondary">Go to overview</ButtonLink>} />
}
