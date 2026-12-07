import { MunicipalPanel } from '@/components/dtc/municipal-panel'
import { demoPanel } from '@/lib/dtc/municipal-demo'
import { chileDay } from '@/lib/dtc/municipal-office'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Demostración del panel municipal', robots: { index: false } }

export default async function OfficeExample({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const { vista } = await searchParams
  return <MunicipalPanel showCasebook={vista === 'expediente'} showPlans={vista === 'planes'}
    showInterventions={vista === 'intervenciones'} showPrevention={vista === 'prevencion'} showPortal={vista === 'portal'}
    showImpact={vista === 'impacto'} showTeam={vista === 'equipo'} showCopilot={vista === 'copiloto'}
    showCompanies={vista === 'vacantes'} initial={demoPanel(vista, chileDay())} />
}
