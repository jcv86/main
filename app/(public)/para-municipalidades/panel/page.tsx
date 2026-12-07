import { adaptivePlans } from '@/lib/dtc/municipal-adaptive'
import { MunicipalPanel } from '@/components/dtc/municipal-panel'
import { monthKey } from '@/lib/dtc/municipal-impact'
import { chileDay, summarize, type Office, type Person } from '@/lib/dtc/municipal-office'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Demostración del panel municipal', robots: { index: false } }

export default async function OfficeExample({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const { vista } = await searchParams
  const casebook = vista === 'expediente'
  const plans = vista === 'planes' || casebook
  const interventions = vista === 'intervenciones'
  const preventive = vista === 'prevencion' || interventions || plans
  const today = chileDay()
  const day = (offset: number) => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10)
  const members = [
    { id: 'example', name: 'Paula Soto' },
    { id: 'example-2', name: 'Diego Lagos' },
    { id: 'example-3', name: 'Ana Vera' },
  ]
  const people: Person[] = [
    { code: 'OM-101', ownerId: 'example', role: 'Auxiliar de bodega', skills: ['Inventario', 'Preparación de pedidos'], situation: 'apply', setting: 'fair', created: day(-12), date: day(-5),
      history: [{ day: day(-5), outcome: 'applied', next: day(-2) }] },
    { code: 'OM-102', ownerId: 'example', role: 'Asistente de ventas', skills: ['Atención al cliente', 'Caja'], situation: 'interview', setting: 'individual', created: day(-8), date: today,
      history: [{ day: day(-2), outcome: 'referred', next: today, vacancy: 'Comercio Litoral · Asistente de ventas', vacancyId: 'ventas' }] },
    { code: 'OM-103', ownerId: 'example', role: 'Administración', skills: ['Excel', 'Facturación'], situation: 'training', setting: 'workshop', created: day(-9), date: day(-3),
      history: [{ day: day(-3), outcome: 'support', next: today }] },
    { code: 'OM-104', ownerId: 'example-2', role: 'Ayudante de cocina', situation: 'followup', setting: 'fair', created: day(-16), date: day(-14),
      history: [{ day: day(-14), outcome: 'applied', next: day(-8) }, { day: day(-8), outcome: 'interview', next: day(-1) }, { day: day(-1), outcome: 'hired', next: '' }] },
    { code: 'OM-105', ownerId: 'example-2', role: 'Recepción', skills: ['Atención al cliente'], situation: 'cv', setting: 'workshop', created: day(-9), date: day(-4),
      history: [{ day: day(-4), outcome: 'completed', next: day(3) }] },
    { code: 'OM-106', role: 'Operación de maquinaria', situation: 'apply', setting: 'individual', created: day(-6), date: day(-2),
      history: [{ day: day(-2), outcome: 'missed', next: day(1) }] },
  ]
  if (vista === 'portal' || preventive) {
    people[0].history.push({
      day: today, outcome: 'planned', next: day(preventive ? 2 : 4), vacancyId: 'bodega', vacancy: 'Bodegas Horizonte · Auxiliar de bodega',
      agreement: {
        skill: 'Excel',
        practice: 'Crea una planilla con cinco productos, sus entradas y salidas. Calcula el stock final de cada uno.',
        proof: 'Muestra la planilla en tu próxima atención y explica cómo calculaste el saldo de un producto.',
        training: 'Practica la suma y la resta de cantidades en Excel con datos de ejemplo.',
      },
    })
  }
  if (preventive) people[5].history.push({ day: today, outcome: 'missed', next: day(1) })
  if (interventions || plans) {
    people[4].history.unshift({ day: day(-9), outcome: 'support', next: day(-8) })
    people[4].interventions = [{ id: 'a0000000-0000-4000-8000-000000000105', by: members[1].id,
      day: day(-8), due: day(-1), signalId: 'example-support', need: 'support', action: 'barrier' }]
  }
  if (interventions) {
    // Separate fictional cases for each alternative, with two unresolved outcomes per group.
    for (let i = 0; i < 70; i++) {
      const past = (delta: number) => day(-190 + Math.floor(i / 2) + delta)
      const by = members[i % members.length].id
      const index = Math.floor(i / 2)
      const outcome = index >= 33 ? 'unknown' : index < (i % 2 ? 28 : 11) ? 'achieved' : 'notAchieved'
      const history: Person['history'] = [
        { day: past(1), outcome: 'missed', next: past(3) },
        { day: past(3), outcome: 'missed', next: past(5) },
      ]
      if (outcome !== 'unknown') history.push({ day: past(5), outcome: outcome === 'achieved' ? 'contacted' : 'missed', next: past(15) })
      history.push({ day: past(15), outcome: 'closed', next: '' })
      people.push({ code: 'DEMO-' + (400 + i), ownerId: by, role: 'Caso histórico ficticio', history,
        situation: 'followup', setting: 'individual', created: past(0), date: past(1),
        interventions: [{ id: 'b0000000-0000-4000-8000-' + String(i).padStart(12, '0'), signalId: 'example-' + i,
          day: past(4), due: past(11), by, need: 'contact', action: i % 2 ? 'channel' : 'timing',
          result: { day: past(12), by, outcome } }] })
    }
  }
  if (vista === 'prevencion') {
    // Only this demo has a historical sample. Closed cases never enter the action list.
    for (let i = 0; i < 36; i++) {
      const past = (delta: number) => day(-250 + i + delta)
      const history: Person['history'] = [
        { day: past(1), outcome: 'missed', next: past(4) },
        { day: past(4), outcome: 'missed', next: past(7) },
      ]
      if (i < 34) history.push({ day: past(7), outcome: i % 3 === 0 ? 'missed' : 'contacted', next: past(23) })
      history.push({ day: past(23), outcome: 'planned', next: past(28), agreement: {
        skill: 'Excel', practice: 'Preparar una tabla de datos', proof: 'Una planilla', training: 'Práctica de fórmulas',
      } }, { day: past(30), outcome: 'contacted', next: past(34),
        ...(i < 33 && { agreementResult: i % 4 === 0 ? 'late' as const : 'onTime' as const }) },
      { day: past(34), outcome: 'closed', next: '' })
      people.push({ code: 'DEMO-' + (300 + i), ownerId: members[i % 3].id, role: 'Caso histórico ficticio',
        situation: 'followup', setting: 'individual', created: past(0), date: past(1), history })
    }
  }
  // A completed observation window lets the demo show outcomes without advancing the clock.
  const cohort = monthKey(today, -4)
  const priorDay = (offset: number) => new Date(Date.parse(cohort + '-01') + offset * 86400000).toISOString().slice(0, 10)
  const roles = ['Apoyo contable', 'Recepcionista', 'Ejecutivo de ventas', 'Soporte técnico', 'Administración']
  const codes = roles.map((_, i) => 'OM-' + (201 + i))
  roles.forEach((role, i) => {
    const start = 10 + i * 3
    const person: Person = {
      code: codes[i], ownerId: members[i % members.length].id, role, situation: 'interview', setting: 'workshop',
      created: priorDay(0), date: priorDay(2), history: [{ day: priorDay(8), outcome: 'interview', next: priorDay(start) }],
    }
    if (i === 4) person.history.push({ day: priorDay(start), outcome: 'closed', next: '' })
    else {
      person.history.push({ day: priorDay(start + 1), outcome: 'hired', hireDate: priorDay(start), next: '' })
      person.retention = [
        { checkpoint: 30, result: 'retained', day: priorDay(start + 30) },
        { checkpoint: 60, result: i === 1 ? 'ended' : 'retained', day: priorDay(start + 60) },
      ]
      if (i === 0 || i === 2) person.retention.push({
        checkpoint: 90, result: i === 0 ? 'retained' : 'unreachable', day: priorDay(start + 90),
      })
    }
    people.push(person)
  })
  people.push({
    code: 'OM-206', role: 'Asistente de tienda', setting: 'individual', situation: 'apply', ownerId: members[1].id,
    created: day(-41), date: day(-35), history: [{ day: day(-30), outcome: 'hired', hireDate: day(-30), next: '' }],
  })
  people.push({
    code: 'OM-207', role: 'Asistente de despacho', setting: 'individual', situation: 'interview', ownerId: members[0].id,
    created: monthKey(today) + '-01', date: today, history: [
      { day: today, outcome: 'interview', next: today }, { day: today, outcome: 'hired', hireDate: today, next: '' },
    ],
  })
  const office: Office = { people, goals: {
    [monthKey(today)]: { hires: 4, interviews: 5, participants: 8 },
    [cohort]: { hires: 4, interviews: 6, participants: 6 },
  }, companies: [
    { id: 'logistica', name: 'Bodegas Horizonte', sector: 'Logística' },
    { id: 'comercio', name: 'Comercio Litoral', sector: 'Comercio minorista' },
  ], vacancies: [
    { id: 'bodega', companyId: 'logistica', title: 'Auxiliar de bodega', location: 'Santiago · Presencial',
      duties: ['Preparar pedidos y registrar movimientos de stock.'], desirable: ['Manejo de transpaleta'],
      deadline: day(10), capacity: 2, skills: ['Inventario', 'Preparación de pedidos', 'Excel'], status: 'open', referrals: [] },
    { id: 'ventas', companyId: 'comercio', title: 'Asistente de ventas', location: 'Santiago · Presencial',
      deadline: day(1), capacity: 1, skills: ['Atención al cliente', 'Caja'], status: 'open',
      referrals: [{ code: 'OM-102', day: day(-2), stage: 'referred' }] },
  ], workshops: [
    { id: 'past-cv', title: 'CV y evidencia laboral', date: priorDay(2), capacity: 8, status: 'finished',
      enrolled: codes, present: [codes[0], codes[1], codes[2], codes[4]] },
    { id: 'past-interview', title: 'Simulación de entrevistas', date: priorDay(5), capacity: 8, status: 'finished',
      enrolled: codes.slice(1), present: codes.slice(1) },
    { id: 'excel', title: 'Excel para inventario', date: day(2), capacity: 8, status: 'open', enrolled: [], present: [] },
    { id: 'cv', title: 'CV para atención al público', date: day(-4), capacity: 8, status: 'finished',
      enrolled: ['OM-102', 'OM-103', 'OM-105'], present: ['OM-102', 'OM-105'] },
    { id: 'interview', title: 'Práctica de entrevistas', date: today, capacity: 4, status: 'open',
      enrolled: ['OM-101', 'OM-102'], present: [] },
  ] }
  if (plans) {
    // Recreate the proposal before the request for help, so the new evidence requires review.
    const before = adaptivePlans(office, today)
    for (const index of [0, 1]) {
      const person = people[index]
      const proposal = before.find(p => p.person.code === person.code)?.proposal
      if (proposal) person.planReviews = [{ id: 'c0000000-0000-4000-8000-00000000010' + (index + 1),
        day: today, by: members[0].id, proposal, decision: 'approve', date: proposal.date, action: proposal.action }]
    }
    people[0].portalUpdates = [{ id: 'd0000000-0000-4000-8000-000000000101', day: today, kind: 'help',
      target: 'agreement-1', label: 'Necesito ayuda con la planilla' }]
    people[2].interventions = [{ id: 'e0000000-0000-4000-8000-000000000103', by: members[0].id,
      day: day(-8), due: day(-1), signalId: 'example-training', need: 'training', action: 'session',
      result: { day: today, by: members[0].id, outcome: 'notAchieved' } }]
  }
  if (casebook) {
    const person = people[0]
    person.created = day(-45)
    person.date = day(-42)
    person.assignments = [
      { day: day(-45), by: members[1].id, to: members[1].id },
      { day: day(-7), by: members[0].id, from: members[1].id, to: members[0].id },
    ]
    person.profileHistory = [{ day: day(-26), by: members[1].id, previousRole: 'Operario', previousSkills: ['Inventario'],
      role: person.role, skills: [...(person.skills ?? [])] }]
    person.history.unshift(
      { day: day(-42), outcome: 'missed', next: day(-40) },
      { day: day(-40), outcome: 'missed', next: day(-38) },
      { day: day(-37), outcome: 'contacted', next: day(-26) },
      { day: day(-17), outcome: 'completed', next: day(-5) },
    )
    person.portalUpdates![0].target = 'agreement-' + (person.history.length - 1)
    person.interventions = [{ id: 'f0000000-0000-4000-8000-000000000101', by: members[1].id,
      day: day(-38), due: day(-31), signalId: 'example-contact', need: 'contact', action: 'channel',
      result: { day: day(-37), by: members[1].id, outcome: 'achieved' } }]
    office.workshops.push({ id: 'past-stock', title: 'Inventario y preparación de pedidos', date: day(-21),
      capacity: 10, status: 'finished', enrolled: [person.code], present: [person.code] })
  }
  return <MunicipalPanel showCasebook={casebook} showPlans={plans} showInterventions={interventions} showPrevention={vista === 'prevencion'} showPortal={vista === 'portal'} showImpact={vista === 'impacto'} showTeam={vista === 'equipo'} showCopilot={vista === 'copiloto'} showCompanies={vista === 'vacantes'} initial={{ role: 'staff', name: 'Oficina de ejemplo', office, today,
    team: { members, userId: 'example', supervisor: true }, report: summarize(office, today), revision: 0, officeId: 'example', userId: 'example' }} />
}
