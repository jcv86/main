import { z } from 'zod'
export const CONTACT_INBOX = 'soporte@despegatucarrera.com'
const header = (limit: number) => z.string().trim().min(1).max(limit).regex(/^[^\r\n]+$/)
const contact = z.object({
  name: header(100), email: z.string().trim().max(254).email(),
  subject: header(200).default('Consulta desde DespegaTuCarrera'),
  message: z.string().trim().min(1).max(5000), whatsapp: z.string().trim().max(40).optional(),
})
type Form = z.infer<typeof contact>
export async function processContact(payload: unknown, ports: {allow: () => Promise<boolean>; send: (form: Form) => Promise<boolean>}) {
  const parsed = contact.safeParse(payload)
  if (!parsed.success) return { status: 400, message: 'Revisa el nombre, correo, asunto y mensaje.' }
  try {
    if (!await ports.allow()) return { status: 429, message: 'Has enviado varias consultas. Intenta más tarde.' }
    if (await ports.send(parsed.data)) return { status: 200, message: 'Consulta enviada a soporte.' }
  } catch { /* A transport failure is not evidence that the message was accepted. */ }
  return { status: 503, message: 'No pudimos confirmar el envío a soporte. Tu consulta sigue en el formulario.' }
}
