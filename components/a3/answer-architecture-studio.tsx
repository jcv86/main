'use client'

import Link from 'next/link'
import { RehearsalGuide, SourceState, usePracticeSource } from '@/components/journey/practice-rehearsal'
import { ConversationFromStudio } from '@/components/journey/conversation-book'
import { PracticeTimer } from '@/components/journey/practice-timer'
import { REHEARSAL, type PracticeLink } from '@/lib/a2/rehearsal'
import { EvidenceFeedback } from '@/components/a3/evidence-feedback'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  MessageSquare,
  Save,
  Sparkles,
  Target,
  Timer,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { getActiveA3Module } from '@/lib/a3/active-module'
import { useA3DraftStorage } from '@/lib/a3/draft-storage'
import { completeA3Module } from '@/lib/a3/client-completion'
import {
  ANSWER_ARCHITECTURE_DRAFT_KEY,
  EMPTY_ANSWER_ARCHITECTURE_DRAFT,
  SAMPLE_ANSWER_ARCHITECTURE,
  countAnswerWords,
  hasAnswerWork, restoreAnswerDraft,
  type AnswerArchitectureContext,
  type AnswerArchitectureDraft,
} from '@/lib/a3/answer-architecture'
import { validateAnswerArchitectureSubmission } from '@/lib/a3/answer-architecture-validation'

const MODULE = getActiveA3Module('answer-architecture')
if (!MODULE) throw new Error('Answer architecture module not found')

const EMPTY_CONTEXT: AnswerArchitectureContext = {
  jobTitle: '',
  company: '',
  mustHaveRequirements: [],
  likelyQuestions: [],
  priorityKeywords: [],
  cvRole: '',
  cvKeywords: [],
  cvSkills: [],
  cvAchievements: [],
  available: false,
}

interface ContextPayload {
  success?: boolean
  caseId?: string
  savedPractice?: unknown
  context?: AnswerArchitectureContext
  error?: string
}

interface CompletionSummary {
  score: number
  xpAwarded: number
  isFirstCompletion: boolean
  bestScore: number
}

const fieldClass =
  'w-full rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-[rgb(170,70,170)]/60'

function TextAreaField({
  label,
  description,
  value,
  onChange,
  placeholder,
  minHeight = 'min-h-36',
  inputRef,
}: {
  label: string
  description: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  minHeight?: string
  inputRef?: RefObject<HTMLTextAreaElement | null>
}) {
  const fieldId = useId()
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <label htmlFor={fieldId} className="font-medium text-white">{label}</label>
          <p className="mt-1 text-xs text-white/50">{description}</p>
        </div>
        <span className="text-xs text-white/40">{countAnswerWords(value)} palabras</span>
      </div>
      <textarea id={fieldId} ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={`${fieldClass} ${minHeight}`}
      />
    </div>
  )
}

export function AnswerArchitectureStudio({ caseId, practice }: { caseId: string; practice?: PracticeLink | null }) {
  const router = useRouter()
  const [draft, setDraft] = useState<AnswerArchitectureDraft>(
    EMPTY_ANSWER_ARCHITECTURE_DRAFT,
  )
  const [context, setContext] = useState<AnswerArchitectureContext>(EMPTY_CONTEXT)
  const [contextLoading, setContextLoading] = useState(true)
  const [contextError, setContextError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [completion, setCompletion] = useState<CompletionSummary | null>(null)
  const starField = useRef<HTMLTextAreaElement>(null)
  const sourceHeading = useRef<HTMLHeadingElement>(null)
  const practiceQuestion = context.likelyQuestions.includes(draft.selectedQuestion || '') ? draft.selectedQuestion || '' : ''
  const saving = useRef(false)
  const ownerGeneration = useRef(0)

  const { clearDraft, ready: draftReady, ownerId, error: draftError, retry: retryDraft, unassigned } = useA3DraftStorage({
    moduleId: 'answer-architecture',
    caseId,
    legacyKey: ANSWER_ARCHITECTURE_DRAFT_KEY,
    value: draft,
    onRestore: (stored) => setDraft(restoreAnswerDraft(stored)),
    onReset: () => {
      ownerGeneration.current++; saving.current = false
      setDraft(EMPTY_ANSWER_ARCHITECTURE_DRAFT); setCompletion(null); setSubmitting(false); setSubmitError(null)
      setContext(EMPTY_CONTEXT); setContextError(null); setContextLoading(true)
    },
    enabled: !completion && !contextLoading && !contextError,
  })

  const reference = usePracticeSource(ownerId ? practice?.day : undefined, practice?.sourceId, ownerId ?? undefined)
  const linkedQuestion = practice && reference.source ? REHEARSAL[practice.conversation].question : ''
  useEffect(() => {
    if (reference.source && window.location.hash === '#evidencia-de-mi-practica') sourceHeading.current?.focus()
  }, [reference.source])

  useEffect(() => {
    if (!ownerId) return
    const controller = new AbortController()
    setContextLoading(true); setContextError(null)
    void fetch('/api/a3/module-context/answer-architecture' + '?caso=' + encodeURIComponent(caseId), {
      credentials: 'include',
      cache: 'no-store', signal: controller.signal,
    })
      .then(async (response) => {
        const payload = (await response.json().catch(() => ({}))) as ContextPayload
        if (!response.ok) throw new Error(payload.error || 'No pudimos cargar el contexto.')
        if (payload.caseId !== caseId) throw new Error('La oferta cambió. Vuelve a Mi Recorrido para elegirla.')
        if (!controller.signal.aborted) {
          setContext(payload.context || EMPTY_CONTEXT)
          if (payload.savedPractice) setDraft(current => hasAnswerWork(current) ? current : restoreAnswerDraft(payload.savedPractice))
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setContextError(
          error instanceof Error ? error.message : 'No pudimos cargar el contexto.',
        )
      })
      .finally(() => { if (!controller.signal.aborted) setContextLoading(false) })
    return () => controller.abort()
  }, [ownerId, caseId])

  const validation = useMemo(
    () => validateAnswerArchitectureSubmission(MODULE, [], draft, context),
    [draft, context],
  )

  const update = (key: keyof AnswerArchitectureDraft, value: string) => {
    if (saving.current) return
    setDraft((current) => ({ ...current, [key]: value, ...(['factsConfirmed', 'structureReviewed', 'contextReviewed', 'practiceHistory'].includes(key) ? {} : { factsConfirmed: '', structureReviewed: '', contextReviewed: '' }) }))
    setSubmitError(null)
    setCompletion(null)
  }

  const handleSubmit = async () => {
    if (!validation.passed || !draftReady || contextLoading || contextError || saving.current) return
    saving.current = true
    const submittedOwner = ownerGeneration.current
    setSubmitting(true)
    setSubmitError(null)
    try {
      const result = await completeA3Module({
        moduleId: 'answer-architecture',
        moduleNumber: 5,
        responses: [draft.selfIntroduction, draft.motivation, draft.strengthEvidence, draft.challengeStar, draft.whyHire, draft.timing30, draft.timing45, draft.timing60],
        deliverable: { ...draft, applicationCaseId: caseId },
      })
      if (submittedOwner !== ownerGeneration.current) return
      clearDraft(draft)
      setCompletion({
        score: result.score || validation.score,
        xpAwarded: result.xpAwarded || 0,
        isFirstCompletion: Boolean(result.isFirstCompletion),
        bestScore: result.bestScore || result.score || validation.score,
      })
    } catch (error) {
      if (submittedOwner !== ownerGeneration.current) return
      setSubmitError(
        error instanceof Error ? error.message : 'No pudimos completar el entrenamiento.',
      )
    } finally {
      if (submittedOwner === ownerGeneration.current) { saving.current = false; setSubmitting(false) }
    }
  }

  const contextTags = [
    ...context.mustHaveRequirements.slice(0, 4),
    ...context.priorityKeywords.slice(0, 4),
  ].filter(Boolean)
  const completedChecks = validation.criteria.filter((criterion) => criterion.met).length

  return (
    <div className="w-full min-w-0 space-y-5 [container-type:inline-size] sm:space-y-6">
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/despega/a3" className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Volver a Entrenamiento
          </Link>
          <div className="flex items-center gap-2">
            <Badge variant="outline">Checkpoint Día 43</Badge>
            <Badge className="bg-[rgba(170,70,170,0.2)] text-[rgb(210,145,210)]">
              120 XP
            </Badge>
          </div>
        </div>

        <div className="space-y-3 border-b border-white/10 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[rgba(170,70,170,0.15)] sm:h-12 sm:w-12">
              <MessageSquare className="h-6 w-6 text-[rgb(200,130,200)]" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-white/70">Entrenamiento · Módulo 5</p>
              <h1 className="text-2xl font-bold leading-tight text-white sm:text-3xl">Arquitectura de Respuestas</h1>
            </div>
          </div>
          <p className="max-w-3xl text-white/65">
            Convierte tu CV y la oferta analizada en respuestas claras, verificables y adaptables
            a distintos tiempos de entrevista.
          </p>
          <nav aria-label="Secciones de práctica" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <a className="inline-flex min-h-11 items-center text-cyan-200 underline" href="#mensaje-profesional">Mensaje</a>
            <a className="inline-flex min-h-11 items-center text-cyan-200 underline" href="#practica-star">Práctica STAR</a>
            <a className="inline-flex min-h-11 items-center text-cyan-200 underline" href="#versiones-entrevista">Versiones</a>
            <a className="inline-flex min-h-11 items-center text-cyan-200 underline" href="#revision-entrevista">Revisión · {completedChecks}/{validation.criteria.length}</a>
          </nav>
        </div>

        <Card className="rounded-xl border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <Target className="mt-0.5 h-5 w-5 text-[rgb(80,160,170)]" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-white">Tu punto de partida</p>
                  <p className="text-sm text-white/70">
                    {caseId === 'general' ? 'Práctica sin oferta vinculada. Tus respuestas no se atribuirán a una vacante.' : 'Recuperamos tu CV y el análisis de esta oferta. No necesitas volver a ingresarlos.'}
                  </p>
                </div>
                {contextLoading && <Badge variant="outline">Cargando</Badge>}
                {!contextLoading && context.available && (
                  <Badge className="bg-emerald-500/15 text-emerald-300">Disponible</Badge>
                )}
              </div>

              {contextError && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {contextError} <Link href="/despega/recorrido" className="underline">Volver a Mi Recorrido</Link>
                </div>
              )}

              {!contextLoading && !contextError && (
                <div className="mt-4 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg bg-black/20 p-3">
                      <p className="text-xs uppercase tracking-wide text-white/40">Oferta</p>
                      <p className="mt-1 text-sm font-medium text-white">
                        {context.jobTitle || 'Cargo no disponible'}
                      </p>
                      <p className="text-xs text-white/50">{context.company || 'Empresa no disponible'}</p>
                    </div>
                    <div className="rounded-lg bg-black/20 p-3">
                      <p className="text-xs uppercase tracking-wide text-white/40">CV aprobado</p>
                      <p className="mt-1 text-sm font-medium text-white">
                        {context.cvRole || 'Rol objetivo no disponible'}
                      </p>
                      <p className="text-xs text-white/50">
                        {context.cvSkills.slice(0, 3).join(' · ') || 'Sin competencias recuperadas'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {contextTags.map((tag) => (
                      <Badge key={tag} variant="outline" className="max-w-full whitespace-normal break-words">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <section aria-labelledby="questions-from-decoder" className="space-y-3 rounded-xl border border-cyan-400/25 bg-cyan-400/5 p-4">
                    <h2 id="questions-from-decoder" className="text-base font-semibold leading-snug text-white">Preguntas del Decodificador · {context.likelyQuestions.length}</h2>
                    {context.likelyQuestions.length ? (
                      <>
                        <p className="text-sm text-white/70">Elige una pregunta para revisar tu historia STAR. Conservamos el texto de tus respuestas.</p>
                        <ol className="space-y-2">
                          {context.likelyQuestions.map((question, index) => (
                            <li key={index}>
                              <Button type="button" variant="outline" aria-pressed={practiceQuestion === question}
                                disabled={!draftReady || submitting}
                                className="h-auto min-h-11 w-full justify-start whitespace-normal gap-3 text-left aria-pressed:border-cyan-300 aria-pressed:bg-cyan-400/15"
                                onClick={() => update('selectedQuestion', question)}>
                                <span className="shrink-0 text-cyan-200">{index + 1}.</span><span className="min-w-0 break-words">{question}</span>
                              </Button>
                            </li>
                          ))}
                        </ol>
                        <a href="#practica-star" className="inline-flex min-h-11 items-center text-sm font-medium text-cyan-200 underline">Ir a la práctica STAR</a>
                      </>
                    ) : <p className="text-sm text-white/70">No encontramos preguntas guardadas. Puedes usar la pregunta de práctica sugerida.</p>}
                  </section>
                </div>
              )}
            </div>
          </div>
        </Card>

        {!draftReady && <div className="space-y-3"><p role="status" className="text-sm text-slate-300">{draftError || 'Recuperando tus respuestas en este dispositivo…'}</p>{draftError && <Button variant="outline" onClick={retryDraft}>Volver a intentar</Button>}</div>}
        {draftReady && draftError && <p role="status" className="text-sm text-amber-200">{draftError}</p>}
        {draftReady && !contextLoading && !contextError && !hasAnswerWork(draft) && hasAnswerWork(restoreAnswerDraft(unassigned)) && <div className="rounded-lg border p-3">
          <p>Tienes un borrador anterior sin oferta identificada. Úsalo aquí solo si corresponde a esta práctica.</p>
          <Button type="button" variant="outline" onClick={() => setDraft({ ...restoreAnswerDraft(unassigned), selectedQuestion: '', practiceHistory: '', factsConfirmed: '', contextReviewed: '', structureReviewed: '' })}>Usar mi borrador anterior aquí</Button>
        </div>}
        <fieldset disabled={submitting || !draftReady || contextLoading || Boolean(contextError)} className="grid min-w-0 gap-5">
          <legend className="sr-only">Editor de respuestas</legend>
          <div className="min-w-0 space-y-5">
            {practice && <Card id="evidencia-de-mi-practica" className="scroll-mt-24 space-y-4 rounded-xl border-border p-4 sm:p-6">
              <h2 ref={sourceHeading} tabIndex={-1} className="text-lg font-semibold">Preparar mi {practice.conversation === 'promotion' ? 'conversación de ascenso' : 'entrevista'} con la práctica del día {practice.day}</h2>
              {reference.source ? <>
                <RehearsalGuide source={reference.source} conversation={practice.conversation} />
                <Button type="button" variant="outline" disabled={draft.challengeStar.includes(reference.source.evidence)} onClick={() => {
                  const source = reference.source
                  if (!source || saving.current || draft.challengeStar.includes(source.evidence)) return
                  const citation = 'Apunte de mi práctica del día ' + source.day + '\n' + source.evidence
                  update('challengeStar', draft.challengeStar + (draft.challengeStar.trim() ? '\n\n' : '') + citation)
                  starField.current?.focus()
                }}>{draft.challengeStar.includes(reference.source.evidence) ? 'Evidencia incluida en mi historia' : 'Añadir evidencia a mi historia STAR'}</Button>
                {ownerId && <ConversationFromStudio key={JSON.stringify([ownerId, practice.sourceId, practice.conversation])} owner={ownerId}
                  capture={{ dayNumber: practice.day, sourceId: practice.sourceId, kind: practice.conversation, objective: reference.source.objective }} />}
              </> : <SourceState error={reference.error} retry={reference.retry} />}
            </Card>}
            <Card id="mensaje-profesional" className="scroll-mt-24 rounded-xl border-white/10 bg-white/[0.03] p-4 sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <FileText className="h-5 w-5 text-[rgb(200,130,200)]" />
                <div>
                  <h2 className="text-lg font-semibold leading-snug text-white">Mensaje profesional</h2>
                  <p className="text-sm text-white/50">Abre con identidad, foco y motivación específica.</p>
                </div>
              </div>
              <div className="grid min-w-0 gap-5 [@container(min-width:50rem)]:grid-cols-2">
                <TextAreaField
                  label="Autopresentación"
                  description="Quién eres profesionalmente, qué haces bien y qué buscas en esta oportunidad."
                  value={draft.selfIntroduction}
                  onChange={(value) => update('selfIntroduction', value)}
                  placeholder="Soy... Mi experiencia principal está en... Busco..."
                />
                <TextAreaField
                  label="Motivación por la oportunidad"
                  description="Conecta la empresa, el cargo y tu dirección profesional sin frases genéricas."
                  value={draft.motivation}
                  onChange={(value) => update('motivation', value)}
                  placeholder="Me interesa esta oportunidad porque..."
                />
              </div>
            </Card>

            <Card className="rounded-xl border-white/10 bg-white/[0.03] p-4 sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <Sparkles className="h-5 w-5 text-[rgb(80,160,170)]" />
                <div>
                  <h2 className="text-lg font-semibold leading-snug text-white">Evidencia y estructura</h2>
                  <p className="text-sm text-white/50">Respalda fortalezas y desafíos con hechos observables.</p>
                </div>
              </div>
              <div className="grid min-w-0 gap-5 [@container(min-width:50rem)]:grid-cols-2">
                <TextAreaField
                  label="Fortaleza con evidencia"
                  description="Nombra una fortaleza relevante, muestra dónde la aplicaste y qué resultado produjo."
                  value={draft.strengthEvidence}
                  onChange={(value) => update('strengthEvidence', value)}
                  placeholder="Mi principal fortaleza es... Por ejemplo... El resultado fue..."
                />
                <div id="practica-star" className="scroll-mt-24 space-y-2 [@container(min-width:50rem)]:row-span-2">
                {practiceQuestion && <p className="rounded-lg bg-cyan-400/10 p-3 text-sm text-cyan-100"><strong>Pregunta de práctica:</strong> {practiceQuestion}</p>}
                <TextAreaField
                  inputRef={starField}
                  label="Historia de desafío STAR"
                  description="Ordena situación, tu acción y resultado conocido. Puedes señalar un dato pendiente sin inventarlo."
                  value={draft.challengeStar}
                  onChange={(value) => update('challengeStar', value)}
                  placeholder="Situación: ... Tarea: ... Acción: ... Resultado: ..."
                  minHeight="min-h-52"
                />
                <EvidenceFeedback
                  key={linkedQuestion ? JSON.stringify([ownerId, practice?.sourceId, linkedQuestion]) : practiceQuestion ? JSON.stringify([ownerId, practiceQuestion]) : ownerId}
                  disabled={submitting}
                  question={practiceQuestion || linkedQuestion || 'Cuéntame un desafío: ¿qué ocurrió, qué hiciste tú y cuál fue el resultado?'}
                  answer={draft.challengeStar}
                  context={[context.jobTitle, context.company].filter(Boolean).join(' · ')}
                  onApplyAttempt={(answer) => update('challengeStar', answer)}
                  onRecordReview={(review) => setDraft((current) => {
                    if (saving.current) return current
                    let history: unknown[] = []
                    try { const saved = JSON.parse(current.practiceHistory || '[]'); if (Array.isArray(saved)) history = saved } catch { /* Keep a new record if a local draft was damaged. */ }
                    return { ...current, practiceHistory: JSON.stringify([...history, review].slice(-3)) }
                  })}
                />
                </div>
                <TextAreaField
                  label="¿Por qué deberían contratarte?"
                  description="Cierra conectando valor, evidencia y contribución futura al cargo."
                  value={draft.whyHire}
                  onChange={(value) => update('whyHire', value)}
                  placeholder="Puedo aportar... Ya he demostrado... En este cargo puedo..."
                />
              </div>
            </Card>

            <Card id="versiones-entrevista" className="scroll-mt-24 rounded-xl border-white/10 bg-white/[0.03] p-4 sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Timer className="h-5 w-5 text-[rgb(200,130,200)]" />
                  <div>
                    <h2 className="text-lg font-semibold leading-snug text-white">Versiones de 30, 45 y 60 segundos</h2>
                    <p className="text-sm text-white/50">Mantén la misma idea y aumenta progresivamente la profundidad.</p>
                  </div>
                </div>
                <PracticeTimer key={ownerId} />
              </div>

              <div className="grid min-w-0 gap-5 [@container(min-width:60rem)]:grid-cols-3">
                <TextAreaField
                  label="Versión de 30 segundos"
                  description="Titular profesional, fortaleza y objetivo. Debe ser la versión más breve."
                  value={draft.timing30}
                  onChange={(value) => update('timing30', value)}
                  placeholder="Versión breve..."
                />
                <TextAreaField
                  label="Versión de 45 segundos"
                  description="Añade contexto y una evidencia concreta."
                  value={draft.timing45}
                  onChange={(value) => update('timing45', value)}
                  placeholder="Versión intermedia..."
                />
                <TextAreaField
                  label="Versión de 60 segundos"
                  description="Completa el mensaje con resultado y conexión explícita con la oportunidad."
                  value={draft.timing60}
                  onChange={(value) => update('timing60', value)}
                  placeholder="Versión completa..."
                  minHeight="min-h-44"
                />
              </div>
            </Card>
          </div>

          <div className="min-w-0 space-y-4">
            <Card className="rounded-[2px] border-white/10 bg-white/[0.04] p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-white/50">Campos y revisión</p>
                  <p className="text-2xl font-bold text-white">{completedChecks}/{validation.criteria.length}</p>
                </div>
                <Badge
                  className={
                    validation.passed
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-200'
                  }
                >
                  {validation.passed ? 'Listo para enviar' : 'En desarrollo'}
                </Badge>
              </div>
              <Progress value={validation.score} className="mt-4 h-2" />
              <p className="mt-2 text-xs text-white/45">Registro de práctica y autorrevisión; no es una nota de capacidad.</p>

              <div className="mt-5 space-y-3">
                {validation.criteria.map((criterion) => (
                  <div key={criterion.key} className="flex items-start gap-2 text-sm">
                    {criterion.met ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-white/30" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={criterion.met ? 'text-white/80' : 'text-white/50'}>
                        {criterion.label}
                      </p>
                      <p className="text-xs text-white/35">
                        {criterion.met ? 'Registrado' : 'Pendiente'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="rounded-[2px] border-white/10 bg-white/[0.03] p-5">
              <div className="flex items-center gap-2 text-sm text-white/60">
                <Save className="h-4 w-4" />
                El borrador se guarda automáticamente en este dispositivo.
              </div>
              <details className="mt-4 text-sm text-white/60"><summary className="cursor-pointer">Ver ejemplo ficticio de estructura</summary><p className="mt-3 text-amber-200">Ejemplo de lectura: no es tu experiencia y no se carga en tus respuestas.</p><p className="mt-2 whitespace-pre-wrap">{SAMPLE_ANSWER_ARCHITECTURE.challengeStar}</p></details>
            </Card>

            <Card id="revision-entrevista" className="scroll-mt-24 space-y-4 rounded-xl border-cyan-500/25 bg-cyan-500/5 p-5">
              <h3 className="text-base font-semibold leading-snug text-white">Revisión antes de guardar</h3>
              {([
                ['structureReviewed', 'Revisé contexto, acción propia y resultado conocido en mi relato.'],
                ['contextReviewed', 'Revisé que mis ejemplos respondan la pregunta sin atribuir requisitos nuevos.'],
                ['factsConfirmed', 'Confirmo que son mis hechos. No añadí experiencia, cifras ni competencias; lo desconocido queda pendiente.'],
              ] as const).map(([key, label]) => (
                <label key={key} className="grid min-h-11 min-w-0 cursor-pointer grid-cols-[1.125rem_minmax(0,1fr)] items-start gap-3 rounded-lg border border-white/10 px-3 py-2.5 text-sm font-normal normal-case leading-relaxed tracking-normal text-white/85 hover:border-cyan-400/40">
                  <input type="checkbox" className="mt-0.5 h-[1.125rem] w-[1.125rem] !min-h-0 !min-w-0 accent-cyan-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300" checked={draft[key] === 'true'} onChange={(event) => update(key, String(event.target.checked))} />
                  <span className="min-w-0 break-words">{label}</span>
                </label>
              ))}
              <p className="text-xs text-white/45">Es una confirmación propia. No certifica la veracidad ni la calidad de una respuesta.</p>
            </Card>

            {validation.errors.length > 0 && (
              <Card className="rounded-[2px] border-amber-500/25 bg-amber-500/5 p-5">
                <p className="font-medium text-amber-100">Antes de completar</p>
                <ul className="mt-3 space-y-2 text-sm text-amber-100/70">
                  {validation.errors.map((error) => (
                    <li key={error} className="flex gap-2">
                      <span>•</span>
                      <span>{error}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {submitError && (
              <Card className="rounded-[2px] border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                {submitError}
              </Card>
            )}

            {completion ? (
              <Card className="rounded-[2px] border-emerald-500/30 bg-emerald-500/10 p-5">
                <CheckCircle2 className="h-8 w-8 text-emerald-300" />
                <h3 className="mt-3 font-semibold text-white">Entrenamiento completado</h3>
                <p className="mt-1 text-sm text-white/60">
                  Tus respuestas y la revisión quedaron registradas
                </p>
                <p className="mt-1 text-sm text-emerald-200">
                  {completion.isFirstCompletion
                    ? `Obtuviste ${completion.xpAwarded} XP.`
                    : 'Repetición registrada sin duplicar XP.'}
                </p>
                <Button
                  className="mt-4 w-full"
                  onClick={() => router.push(`/despega/a2/dia-${MODULE.checkpointDay}`)}
                >
                  Volver al checkpoint del Día {MODULE.checkpointDay}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Card>
            ) : (
              <Button
                className="w-full"
                size="lg"
                disabled={
                  !validation.passed ||
                  submitting ||
                  contextLoading ||
                  Boolean(contextError)
                }
                onClick={handleSubmit}
              >
                {submitting ? 'Validando y guardando…' : 'Completar Arquitectura de Respuestas'}
                {!submitting && <ArrowRight className="ml-2 h-4 w-4" />}
              </Button>
            )}
          </div>
        </fieldset>
      </div>
    </div>
  )
}
