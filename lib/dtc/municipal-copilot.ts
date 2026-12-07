export const samplePosting = [
  'Cargo: Auxiliar de bodega',
  'Funciones: Preparar pedidos y registrar movimientos de stock.',
  'Requisitos: Inventario, Preparación de pedidos, Excel.',
  'Deseable: Manejo de transpaleta.',
].join('\n')

export type Practice = { practice: string; proof: string; training: string }
export type Agreement = Practice & { skill: string; workshopId?: string }

export function validPractice(value: Practice) {
  return [value.practice, value.proof, value.training].every(text =>
    text.trim().length >= 4 && text.length <= 400 &&
    !/(https?:|www\.|@|\b\d[\d .-]{7,}\d\b|\b(?:inscr[ií]bete|cupos disponibles|curso garantizado|contrataci[oó]n garantizada)\b)/i.test(text))
}
