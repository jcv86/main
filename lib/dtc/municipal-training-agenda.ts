import { workshopLookup } from './municipal-guidance'
import { compareProfile, normalizeTerm, parseSkills } from './municipal-match'
import { dueDate, type Office } from './municipal-office'
import { validDate } from './municipal-plan'
import { vacancyState } from './municipal-vacancies'

type Opportunity = { code: string; vacancyId: string; workshopId: string; skill: string; date: string }

export function trainingOpportunities(office: Office, today: string, through: string): Opportunity[] {
  if (!validDate(through, today) || !office.workshops.length) return []
  const lookup = workshopLookup(office.workshops, today, through)
  // Discard vacancies with no relevant session before comparing individual profiles.
  const openings = (office.vacancies ?? [])
    .filter(v => vacancyState(v, today) === 'Abierta' && validDate(v.deadline, today))
    .map(vacancy => {
      const skills = parseSkills(vacancy.skills.join('\n')).filter(skill => {
        const first = lookup(skill)[0]
        return first && first.workshop.date <= vacancy.deadline
      })
      return { vacancy, keys: skills.map(normalizeTerm), referred: new Set(vacancy.referrals.map(r => r.code)) }
    })
    .filter(opening => opening.keys.length)
  if (!openings.length) return []

  const result: Opportunity[] = []
  for (const person of office.people) {
    if (!dueDate(person) || person.history.at(-1)?.outcome === 'planned') continue
    const { code } = person
    const earliest = new Map<string, Opportunity>()
    for (const { vacancy, keys, referred } of openings) {
      if (referred.has(code) || keys.every(key => earliest.has(key))) continue
      const { goal, shared, pending } = compareProfile(person, vacancy)
      if (!goal && !shared.length) continue
      for (const skill of pending) {
        const key = normalizeTerm(skill)
        if (earliest.has(key)) continue
        // The lookup is chronological. A later deadline cannot produce an earlier session.
        const workshop = lookup(skill).find(w => !w.enrolled.has(code))?.workshop
        if (!workshop || workshop.date > vacancy.deadline) continue
        earliest.set(key, { code, vacancyId: vacancy.id, workshopId: workshop.id, skill, date: workshop.date })
      }
    }
    // Apply the same singular/plural equivalences as the profile comparison.
    const ordered = [...earliest.values()].sort((a, b) => a.date.localeCompare(b.date))
    const unique = new Set(parseSkills(ordered.map(item => item.skill).join('\n')))
    result.push(...ordered.filter(item => unique.has(item.skill)))
  }
  return result.sort((a, b) => a.date.localeCompare(b.date))
}
