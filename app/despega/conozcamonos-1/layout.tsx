import { Metadata } from 'next'
import { phaseMetadata } from '@/lib/phase-metadata'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCanonicalNextPath, getJourneyForCurrentUser } from '@/lib/journey/service'

export const metadata: Metadata = {
  title: phaseMetadata.c1.title,
  description: phaseMetadata.c1.description,
  openGraph: {
    title: phaseMetadata.c1.title,
    description: phaseMetadata.c1.description,
  },
}

export default async function Conozcamonos1Layout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const { data: draft } = await supabase.from('assessment_drafts')
      .select('completed_at').eq('user_id', user.id).eq('assessment_type', 'c1').maybeSingle()
    if (draft?.completed_at) {
      const journey = await getJourneyForCurrentUser()
      if (!journey) redirect('/auth/signin')
      const next = await getCanonicalNextPath(journey.profile)
      redirect(next === '/despega/conozcamonos-1' ? '/despega/a1-cerebral-intro' : next)
    }
  }
  return children
}
