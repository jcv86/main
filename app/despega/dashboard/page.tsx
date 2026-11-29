import { redirect } from 'next/navigation'
import { PageContainer } from '@/components/layout/page-foundation'
import { JourneyFlowPanel } from '@/components/journey/journey-flow-panel'
import { getJourneyForCurrentUser } from '@/lib/journey/service'
import { loadJourneyFlow } from '@/lib/journey/flow-service'

export default async function DashboardPage() {
  const journey = await getJourneyForCurrentUser()
  if (!journey) redirect('/auth/signin?next=/despega/dashboard')

  const flow = await loadJourneyFlow(journey)
  const { user } = journey
  const name = [user.user_metadata?.full_name, user.user_metadata?.name, user.email?.split('@')[0]]
    .find(value => typeof value === 'string' && value.trim())?.trim() || 'Profesional'
  return (
    <PageContainer>
      <JourneyFlowPanel flow={flow} ownerId={journey.user.id} name={name} />
    </PageContainer>
  )
}
