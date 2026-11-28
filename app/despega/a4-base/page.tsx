import { redirect } from 'next/navigation'

// Preserve existing bookmarks and notification links. The destination applies
// the canonical access check and reads signals from the authenticated journey.
export default function LegacyRadarEntry() {
  redirect('/despega/a4')
}
