import { dueDate, type Office, type Person } from './municipal-office'

export type TeamMember = { id: string; name: string }
export type Transfer = { code: string; ownerId: string | null }
export type TeamContext = { members: TeamMember[]; userId: string; supervisor: boolean }

const unassigned = { id: 'unassigned', name: 'Sin responsable' }
const batchLimit = 500

export function ownerOf(person: Person, members: TeamMember[]): string | undefined {
  return members.find(m => m.id === person.ownerId)?.id
}

export function teamLoads(office: Office, members: TeamMember[], today: string) {
  const rows = [...members, unassigned].map(({ id, name }) => ({ id, name, open: 0, overdue: 0, due: 0, upcoming: 0 }))
  const byId = new Map(rows.map(row => [row.id, row]))
  for (const person of office.people) {
    const date = dueDate(person)
    if (!date) continue
    const row = byId.get(person.ownerId ?? '') ?? rows[rows.length - 1]
    row.open++
    if (date < today) row.overdue++
    else if (date === today) row.due++
    else row.upcoming++
  }
  return rows
}

// Both open and urgent (overdue or due today) counts must differ by at most one.
// Allocate the remainders to preserve as many existing assignments as possible.
function targets(office: Office, members: TeamMember[], today: string) {
  const rows = teamLoads(office, members, today)
  const total = rows.reduce((n, r) => n + r.open, 0)
  const urgent = rows.reduce((n, r) => n + r.overdue + r.due, 0)
  const base = Math.floor(total / members.length)
  const urgentBase = Math.floor(urgent / members.length)
  const futureBase = base - urgentBase
  const extra = total % members.length
  const team = rows.slice(0, -1).map(row => ({
    id: row.id, urgent: row.overdue + row.due, future: row.upcoming,
    urgentTarget: urgentBase, totalTarget: base, gain: 0,
  }))
  // An extra total slot first saves a move for anyone above the future baseline.
  // At the baseline, an extra urgent case displaces a future case unless both
  // extra slots can go to the same person. Below the baseline it always fits.
  let paired = Math.max(0, extra - team.filter(r => r.future > futureBase).length)
  team.sort((a, b) => b.urgent - a.urgent || a.id.localeCompare(b.id))
  for (const row of team) {
    const pairedSlot = row.future === futureBase && paired > 0
    if (pairedSlot) paired--
    const displacesFuture = row.future >= futureBase && !pairedSlot
    row.gain = Number(row.urgent > urgentBase) - Number(displacesFuture)
  }
  team.sort((a, b) => b.gain - a.gain || b.urgent - a.urgent || a.id.localeCompare(b.id))
  for (const row of team.slice(0, urgent % members.length)) row.urgentTarget++
  const need = (row: typeof team[number]) => row.future + row.urgentTarget - base
  team.sort((a, b) => need(b) - need(a) || a.id.localeCompare(b.id))
  for (const row of team.slice(0, extra)) row.totalTarget++
  return team
}

export function proposeTransfers(office: Office, members: TeamMember[], today: string): Transfer[] {
  if (!members.length) return []
  const team = targets(office, members, today)
  const open = office.people.filter(p => dueDate(p))
    .sort((a, b) => dueDate(a).localeCompare(dueDate(b)) || a.code.localeCompare(b.code))
  const claims: Transfer[] = []
  const moves: Transfer[] = []
  for (const urgent of [true, false]) {
    const slots = new Map(team.map(row => [row.id, urgent ? row.urgentTarget : row.totalTarget - row.urgentTarget]))
    const free: Person[] = []
    const overflow: Person[] = []
    // Preserve the earliest follow-ups with the people who already handle them.
    for (const person of open) {
      if ((dueDate(person) <= today) !== urgent) continue
      const owner = person.ownerId ?? ''
      const left = slots.get(owner)
      if (left === undefined) free.push(person)
      else if (left > 0) slots.set(owner, left - 1)
      else overflow.push(person)
    }
    const queue = team.map(row => row.id).filter(id => slots.get(id)! > 0)
      .sort((a, b) => slots.get(b)! - slots.get(a)! || a.localeCompare(b))
    let cursor = 0
    for (const group of [free, overflow]) {
      for (const person of group) {
        const ownerId = queue[cursor++]
        const remaining = slots.get(ownerId)! - 1
        slots.set(ownerId, remaining)
        if (remaining) queue.push(ownerId)
        const destination = group === free ? claims : moves
        destination.push({ code: person.code, ownerId })
      }
    }
  }
  return [...claims, ...moves].slice(0, batchLimit)
}

export function assignCases(office: Office, transfers: Transfer[], context: TeamContext, today: string): Office | string {
  if (!Array.isArray(transfers) || !transfers.length || transfers.length > batchLimit) {
    return 'Selecciona entre 1 y 500 fichas.'
  }
  const ids = new Set(context.members.map(m => m.id))
  if (!ids.has(context.userId)) return 'No perteneces al equipo de esta oficina.'
  const people = new Map(office.people.map(p => [p.code, p]))
  const changed = new Map<string, Person>()
  for (const transfer of transfers) {
    if (!transfer || typeof transfer.code !== 'string') return 'Revisa la ficha seleccionada.'
    const { code, ownerId } = transfer
    const person = people.get(code)
    if (!person || !dueDate(person)) return 'Selecciona una ficha abierta de esta oficina.'
    if (changed.has(code)) return 'Hay una ficha repetida en la selección.'
    if (ownerId !== null && !ids.has(ownerId)) return 'Selecciona un integrante del equipo de esta oficina.'
    const current = person.ownerId && ids.has(person.ownerId) ? person.ownerId : null
    if (current === ownerId) return 'La ficha ya tiene esa asignación.'
    if (!context.supervisor && (current || ownerId !== context.userId)) {
      return 'Solo puedes tomar fichas sin responsable para ti.'
    }
    const { ownerId: from, ...rest } = person
    const entry = { day: today, by: context.userId, ...(from && { from }), ...(ownerId && { to: ownerId }) }
    changed.set(code, {
      ...rest, ...(ownerId && { ownerId }), assignments: [...(person.assignments ?? []), entry],
    })
  }
  return { ...office, people: office.people.map(p => changed.get(p.code) ?? p) }
}
