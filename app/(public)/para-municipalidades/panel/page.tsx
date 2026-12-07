import { MunicipalPanel } from '@/components/dtc/municipal-panel'
import { chileDay, summarize, type Office, type Person } from '@/lib/dtc/municipal-office'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Demostración del panel municipal', robots: { index: false } }

export default function OfficeExample() {
  const today = chileDay()
  const day = (offset: number) => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10)
  const people: Person[] = [
    { code: 'OM-101', role: 'Auxiliar de bodega', situation: 'apply', setting: 'fair', created: day(-12), date: day(-5),
      history: [{ day: day(-5), outcome: 'applied', next: day(-2) }] },
    { code: 'OM-102', role: 'Asistente de ventas', situation: 'interview', setting: 'individual', created: day(-8), date: today, history: [] },
    { code: 'OM-103', role: 'Administración', situation: 'training', setting: 'workshop', created: day(-9), date: day(-3),
      history: [{ day: day(-3), outcome: 'support', next: today }] },
    { code: 'OM-104', role: 'Ayudante de cocina', situation: 'followup', setting: 'fair', created: day(-16), date: day(-14),
      history: [{ day: day(-14), outcome: 'applied', next: day(-8) }, { day: day(-8), outcome: 'interview', next: day(-1) }, { day: day(-1), outcome: 'hired', next: '' }] },
    { code: 'OM-105', role: 'Recepción', situation: 'cv', setting: 'workshop', created: day(-9), date: day(-4),
      history: [{ day: day(-4), outcome: 'completed', next: day(3) }] },
    { code: 'OM-106', role: 'Operación de maquinaria', situation: 'apply', setting: 'individual', created: day(-6), date: day(-2),
      history: [{ day: day(-2), outcome: 'missed', next: day(1) }] },
  ]
  const office: Office = { people, workshops: [
    { id: 'cv', title: 'CV para atención al público', date: day(-4), capacity: 8, status: 'finished',
      enrolled: ['OM-102', 'OM-103', 'OM-105'], present: ['OM-102', 'OM-105'] },
    { id: 'interview', title: 'Práctica de entrevistas', date: today, capacity: 4, status: 'open',
      enrolled: ['OM-101', 'OM-102'], present: [] },
  ] }
  return <MunicipalPanel initial={{ role: 'staff', name: 'Oficina de ejemplo', office, today,
    report: summarize(office, today), revision: 0, officeId: 'example', userId: 'example' }} />
}
