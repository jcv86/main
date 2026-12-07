import { MunicipalPanel } from '@/components/dtc/municipal-panel'
import { chileDay, summarize, type Office, type Person } from '@/lib/dtc/municipal-office'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Demostración del panel municipal', robots: { index: false } }

export default async function OfficeExample({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const { vista } = await searchParams
  const today = chileDay()
  const day = (offset: number) => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10)
  const people: Person[] = [
    { code: 'OM-101', role: 'Auxiliar de bodega', skills: ['Inventario', 'Preparación de pedidos'], situation: 'apply', setting: 'fair', created: day(-12), date: day(-5),
      history: [{ day: day(-5), outcome: 'applied', next: day(-2) }] },
    { code: 'OM-102', role: 'Asistente de ventas', skills: ['Atención al cliente', 'Caja'], situation: 'interview', setting: 'individual', created: day(-8), date: today,
      history: [{ day: day(-2), outcome: 'referred', next: today, vacancy: 'Comercio Litoral · Asistente de ventas', vacancyId: 'ventas' }] },
    { code: 'OM-103', role: 'Administración', skills: ['Excel', 'Facturación'], situation: 'training', setting: 'workshop', created: day(-9), date: day(-3),
      history: [{ day: day(-3), outcome: 'support', next: today }] },
    { code: 'OM-104', role: 'Ayudante de cocina', situation: 'followup', setting: 'fair', created: day(-16), date: day(-14),
      history: [{ day: day(-14), outcome: 'applied', next: day(-8) }, { day: day(-8), outcome: 'interview', next: day(-1) }, { day: day(-1), outcome: 'hired', next: '' }] },
    { code: 'OM-105', role: 'Recepción', skills: ['Atención al cliente'], situation: 'cv', setting: 'workshop', created: day(-9), date: day(-4),
      history: [{ day: day(-4), outcome: 'completed', next: day(3) }] },
    { code: 'OM-106', role: 'Operación de maquinaria', situation: 'apply', setting: 'individual', created: day(-6), date: day(-2),
      history: [{ day: day(-2), outcome: 'missed', next: day(1) }] },
  ]
  const office: Office = { people, companies: [
    { id: 'logistica', name: 'Bodegas Horizonte', sector: 'Logística' },
    { id: 'comercio', name: 'Comercio Litoral', sector: 'Comercio minorista' },
  ], vacancies: [
    { id: 'bodega', companyId: 'logistica', title: 'Auxiliar de bodega', location: 'Santiago · Presencial',
      duties: ['Preparar pedidos y registrar movimientos de stock.'], desirable: ['Manejo de transpaleta'],
      deadline: day(10), capacity: 2, skills: ['Inventario', 'Preparación de pedidos', 'Excel'], status: 'open', referrals: [] },
    { id: 'ventas', companyId: 'comercio', title: 'Asistente de ventas', location: 'Santiago · Presencial',
      deadline: day(6), capacity: 1, skills: ['Atención al cliente', 'Caja'], status: 'open',
      referrals: [{ code: 'OM-102', day: day(-2), stage: 'referred' }] },
  ], workshops: [
    { id: 'excel', title: 'Excel para inventario', date: day(2), capacity: 8, status: 'open', enrolled: [], present: [] },
    { id: 'cv', title: 'CV para atención al público', date: day(-4), capacity: 8, status: 'finished',
      enrolled: ['OM-102', 'OM-103', 'OM-105'], present: ['OM-102', 'OM-105'] },
    { id: 'interview', title: 'Práctica de entrevistas', date: today, capacity: 4, status: 'open',
      enrolled: ['OM-101', 'OM-102'], present: [] },
  ] }
  return <MunicipalPanel showCopilot={vista === 'copiloto'} showCompanies={vista === 'vacantes'} initial={{ role: 'staff', name: 'Oficina de ejemplo', office, today,
    report: summarize(office, today), revision: 0, officeId: 'example', userId: 'example' }} />
}
