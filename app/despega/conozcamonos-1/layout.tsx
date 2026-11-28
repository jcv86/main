import { Metadata } from 'next'
import { phaseMetadata } from '@/lib/phase-metadata'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCanonicalNextPath, getJourneyForCurrentUser } from '@/lib/journey/service'
import { C1_START } from '@/lib/reports/c1-starting-point'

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
    const [draftResult, submitted] = await Promise.all([
      supabase.from('assessment_drafts').select('completed_at').eq('user_id', user.id).eq('assessment_type', 'c1').maybeSingle(),
      supabase.from('canon_conozcamonos_1_responses').select('id').eq('user_id', user.id)
        .not('completed_at', 'is', null).limit(1).maybeSingle(),
    ])
    if (submitted.error || draftResult.error) throw new Error('No pudimos comprobar el estado de C1.')
    const draft = draftResult.data
    // A submitted row predates drafts on some accounts, or draft close may have failed.
    if (submitted.data && !draft?.completed_at) redirect(C1_START)
    if (draft?.completed_at) {
      const journey = await getJourneyForCurrentUser()
      if (!journey) redirect('/auth/signin')
      const next = await getCanonicalNextPath(journey.profile)
      redirect(next === '/despega/conozcamonos-1' ? '/despega/a1-cerebral-intro' : next)
    }
  }
  return children
}
