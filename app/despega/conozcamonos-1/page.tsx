'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { CONOZCAMONOS_1_QUESTIONS } from '@/lib/canon-conozcamonos-1-questions'
import { AIAssistant } from '@/components/conozcamonos/ai-assistant'
import { VoiceInput } from '@/components/conozcamonos/voice-input'
import { useV1Analytics } from '@/lib/v1-analytics/use-v1-analytics'
import { useAssessmentDraft } from '@/lib/use-assessment-draft'
import { C1_START, isOther, OTHER_LIMIT, OTHER_PREFIX } from '@/lib/reports/c1-starting-point'

type ResponseValue = string | string[]

export default function Conozcamonos1Page() {
  const [currentQuestion, setCurrentQuestion] = useState(0)
  const [responses, setResponses] = useState<Record<number, ResponseValue>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [authChecked, setAuthChecked] = useState(false)
  const [validating, setValidating] = useState(false)
  const [validationError, setValidationError] = useState('')
  const [validationSuggestions, setValidationSuggestions] = useState('')
  const router = useRouter()
  const supabase = createClient()
  const { trackEvent, trackPageView } = useV1Analytics()
  const { loadDraft, saveDraft, completeDraft, draftError, savingDraft } = useAssessmentDraft('c1')

  // Track C1 page entry
  useEffect(() => {
    trackPageView()
    trackEvent('c1_started', { questionIndex: 0 })
  }, [trackEvent, trackPageView])

  useEffect(() => {
    const checkAuth = async () => {
      try {
        // Check for demo user first
        const demoUserStr = typeof window !== 'undefined' ? localStorage.getItem('demo_user') : null
        const demoUser = demoUserStr ? JSON.parse(demoUserStr) : null
        
        if (demoUser) {
          console.log('[v0] Demo user detected in conozcamonos-1:', demoUser.email)
          setAuthChecked(true)
          return
        }

        // Check Supabase auth for real users
        const { data: { user }, error } = await supabase.auth.getUser()
        console.log('[v0] conozcamonos-1 auth check - user:', user?.email, 'error:', error?.message)
        
        if (error) {
          console.log('[v0] Auth error in conozcamonos-1:', error.message)
          router.push('/auth/signin')
          return
        }
        
        if (!user) {
          console.log('[v0] No user found in conozcamonos-1, redirecting to signin')
          router.push('/auth/signin')
          return
        }
        
        try {
          const draft = await loadDraft()
          if (draft) {
            setResponses(draft.answers as Record<number, ResponseValue>)
            setCurrentQuestion(draft.currentQuestion)
          }
        } catch {
          setError('No pudimos recuperar tu avance. Recarga para intentarlo nuevamente.')
          return
        }
        setAuthChecked(true)
      } catch (err) {
        console.error('[v0] Auth check exception:', err)
        router.push('/auth/signin')
      }
    }
    checkAuth()
  }, [supabase, router, loadDraft])

  if (!authChecked) {
    if (error) {
      return <div className="min-h-screen flex flex-col gap-4 items-center justify-center px-6 text-center"><p>{error}</p><Button onClick={() => window.location.reload()}>Reintentar</Button></div>
    }
    return <div className="min-h-screen flex items-center justify-center"><p>Verificando...</p></div>
  }

  const question = CONOZCAMONOS_1_QUESTIONS[currentQuestion]
  const isLastQuestion = currentQuestion === CONOZCAMONOS_1_QUESTIONS.length - 1

  const handleAnswer = (value: string) => {
    if (question.type === 'select') {
      // For select: allow multiple selections
      const current = Array.isArray(responses[question.id]) 
        ? responses[question.id] as string[]
        : []
      
      const matches = (v: string) => value === 'Otro' ? isOther(v) : v === value
      if (current.some(matches)) {
        // Remove if already selected
        setResponses(prev => ({ 
          ...prev, 
          [question.id]: current.filter(v => !matches(v))
        }))
      } else {
        // Add to selection
        setResponses(prev => ({ 
          ...prev, 
          [question.id]: [...current, value]
        }))
      }
    } else {
      // For text: single value
      setResponses(prev => ({ ...prev, [question.id]: value }))
    }
    setError('')
  }

  const selectedOptions = responses[question.id]
  const customText = Array.isArray(selectedOptions)
    ? selectedOptions.find(v => v.startsWith(OTHER_PREFIX))?.slice(OTHER_PREFIX.length) ?? '' : ''
  const handleCustomText = (value: string) => setResponses(prev => {
    const options = prev[question.id]
    if (!Array.isArray(options)) return prev
    return { ...prev, [question.id]: options.map(v => isOther(v)
      ? value ? OTHER_PREFIX + value.slice(0, OTHER_LIMIT) : 'Otro' : v) }
  })

  const isAnswered = () => {
    const response = responses[question.id]
    if (question.type === 'select') {
      return Array.isArray(response) && response.length > 0
    }
    return Boolean(response && String(response).trim())
  }

  const shouldShowError = () => {
    // Only show validation errors for text fields, not for select
    return question.type === 'text' && error
  }

  const handleNext = async () => {
    if (!isAnswered()) { 
      setError('Necesito entender mejor tu contexto. Amplía un poco más tu respuesta.')
      trackEvent('c1_error_empty', { questionIndex: currentQuestion })
      return 
    }
    trackEvent('c1_response_submitted', { questionIndex: currentQuestion })

    // Only validate text fields
    if (question.type === 'text') {
      setValidating(true)
      setError('')
      
      try {
        const validationResponse = await fetch('/api/conozcamonos/validate-response', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questionId: question.id,
            question: question.question,
            response: responses[question.id],
            questionType: question.type
          })
        })

        const validation = await validationResponse.json()

        if (!validation.valid) {
          setError(validation.suggestions || 'Respuesta muy corta. Desarrolla más.')
          setValidating(false)
          return
        }
      } catch (err) {
        console.error('[v0] Validation error:', err)
      } finally {
        setValidating(false)
      }
    }

    try {
      await saveDraft({ schemaVersion: 1, currentQuestion: isLastQuestion ? currentQuestion : currentQuestion + 1, answers: responses, timings: [] })
    } catch {
      return
    }

    // Move to next or submit
    if (isLastQuestion) { 
      submitResponses() 
    } else { 
      setCurrentQuestion(prev => prev + 1)
      setError('')
    }
  }

  const handleBack = async () => {
    if (currentQuestion <= 0) return
    try {
      await saveDraft({ schemaVersion: 1, currentQuestion: currentQuestion - 1, answers: responses, timings: [] })
      setCurrentQuestion(prev => prev - 1)
    } catch {
      return
    }
  }

  const submitResponses = async () => {
    setLoading(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/auth/signin'); return }

      const { error: dbError } = await supabase
        .from('canon_conozcamonos_1_responses')
        .insert({ user_id: user.id, responses, completed_at: new Date().toISOString() })

      if (dbError) throw dbError
      // The canonical submission is already durable. A secondary marker must not
      // send someone back to submit a second copy of their answers.
      await completeDraft().catch(() => { /* the form guard also checks the saved submission */ })
      
      // Mark Conozcámonos-1 as completed in despega_user_profiles (CANONICAL FLAG)
      const { error: profileError } = await supabase
        .from('despega_user_profiles')
        .upsert({
          user_id: user.id,
          onboarding_conozcamonos_1_completed: true,
          onboarding_conozcamonos_1_completed_at: new Date().toISOString()
        }, { onConflict: 'user_id' })
      
      if (profileError) {
        console.error('[v0] Error updating profile completion:', profileError)
        // Continue anyway - the assessment was saved
      }
      trackEvent('c1_completed')
      router.replace(C1_START)
      router.refresh()
    } catch (err) {
      console.error('[v0] Error:', err)
      trackEvent('c1_error_save', { errorType: 'save_failed' })
      setError('No pudimos guardar tus respuestas. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-12 max-w-2xl">
        <div className="mb-8">
          <div 
            className="inline-flex items-center gap-2 px-4 py-3 mb-4"
            style={{ 
              backgroundColor: 'rgba(80, 160, 170, 0.2)',
              borderRadius: '20px'
            }}
          >
            <span style={{ color: 'rgb(80, 160, 170)' }}>●</span>
            <p className="text-base" style={{ color: 'rgb(80, 160, 170)', fontWeight: 400 }}>El Ritual: Quién Eres Ahora</p>
          </div>
          <h1 
            className="text-5xl md:text-6xl text-white mb-4 leading-tight"
            style={{ fontWeight: 300 }}
          >
            Antes de Empezar, Cuéntame Tu Historia
          </h1>
          <p className="text-xl font-medium leading-relaxed" style={{ color: 'rgba(255, 255, 255, 0.6)' }}>Entiendo tu contexto para que lo que viene después tenga sentido para ti</p>
        </div>

        <div 
          className="bg-white dark:bg-background p-8 mb-8 shadow-lg"
          style={{ 
            border: '2px solid rgba(80, 160, 170, 0.4)',
            borderRadius: '2px'
          }}
        >
          <h2 id={`c1-question-${question.id}`} className="text-2xl text-muted/90 dark:text-white mb-6" style={{ fontWeight: 500 }}>{question.question}</h2>

          {question.type === 'select' && (
            <div className="space-y-3">
              {question.options?.map((option) => {
                const isSelected = Array.isArray(responses[question.id]) 
                  ? (responses[question.id] as string[]).some(v => option === 'Otro' ? isOther(v) : v === option)
                  : false
                  
                return (
                  <div key={option} className="space-y-2">
                    <button
                      onClick={() => handleAnswer(option)}
                      className="w-full text-left p-4 border-2 transition-all"
                      style={{
                        borderRadius: '28px',
                        borderColor: isSelected ? 'rgba(80, 160, 170, 0.6)' : 'var(--border)',
                        backgroundColor: isSelected ? 'rgba(80, 160, 170, 0.1)' : 'transparent'
                      }}
                    >
                      {option}
                    </button>
                    
                    {/* Show text input for "Otro" option */}
                    {option === 'Otro' && isSelected && (
                      <div className="space-y-3 p-3 bg-muted/5 dark:bg-background rounded-[28px] border border-muted/20 dark:border-card">
                        <textarea
                          value={customText}
                          maxLength={OTHER_LIMIT}
                          aria-label="Aclara tu selección Otro"
                          onChange={(e) => handleCustomText(e.target.value)}
                          placeholder="Especifica tu respuesta..."
                          className="w-full p-3 bg-background border border-border rounded-lg text-foreground text-sm"
                          rows={3}
                        />
                        
                        <div className="flex gap-2 items-center flex-wrap">
                          <VoiceInput
                            onTranscript={(text) => {
                              const current = customText
                              handleCustomText(current + (current ? ' ' : '') + text)
                            }}
                            isDisabled={loading || validating}
                          />
                          <span className="text-xs text-muted-foreground dark:text-muted-foreground">
                            O habla para dictar
                          </span>
                        </div>
                        
                        <AIAssistant
                          question={question.question}
                          currentResponse={customText}
                          onUseSuggestion={(suggestion) => {
                            handleCustomText(suggestion)
                          }}
                          buttonLabel="Asistencia Tu Coach"
                          title="Tu Coach IA"
                        />
                      </div>
                    )}
                  </div>
                )
              })}
              <p className="text-xs text-muted-foreground mt-2">Puedes seleccionar múltiples opciones</p>
            </div>
          )}

          {question.type === 'text' && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <textarea
                  key={question.id}
                  aria-labelledby={`c1-question-${question.id}`}
                  disabled={validating || savingDraft || loading}
                  value={responses[question.id] || ''}
                  onChange={(e) => handleAnswer(e.target.value)}
                  className="flex-1 p-4 bg-background border border-border text-foreground"
                  style={{ borderRadius: '2px' }}
                  rows={4}
                  placeholder="Escribe tu respuesta aquí o usa el micrófono..."
                />
              </div>
              <div className="flex gap-2 items-center">
                <VoiceInput
                  onTranscript={(text) => {
                    handleAnswer((responses[question.id] || '') + (responses[question.id] ? ' ' : '') + text)
                  }}
                  isDisabled={loading || validating}
                />
                <span className="text-xs text-muted-foreground dark:text-muted-foreground">
                  O habla para dictar tu respuesta
                </span>
              </div>
              <AIAssistant
                question={question.question}
                currentResponse={(typeof responses[question.id] === 'string' ? (responses[question.id] as string) : '') || ''}
                onUseSuggestion={(suggestion) => {
                  handleAnswer(suggestion)
                }}
                buttonLabel="Asistencia Tu Coach"
                title="Tu Coach IA"
              />
            </div>
          )}

          {(error || draftError) && (
            <div className="mt-4 p-4 bg-red/15 dark:bg-red/20 border border-red/40 dark:border-red/50 rounded-lg">
              <p className="text-sm font-semibold text-red dark:text-red">{error || draftError}</p>
            </div>
          )}
        </div>

        <div className="flex gap-4">
          <Button onClick={handleBack} variant="outline" disabled={currentQuestion === 0 || savingDraft} className="flex-1" style={{ borderRadius: '20px' }}>Atrás</Button>
          <Button 
            onClick={handleNext} 
            disabled={!isAnswered() || loading || validating || savingDraft}
            className="flex-1"
            style={{
              backgroundColor: 'rgba(80, 160, 170, 0.6)',
              borderRadius: '20px'
            }}
          >
            {validating ? 'Validando...' : loading || savingDraft ? 'Guardando...' : isLastQuestion ? 'Guardar y ver mi punto de partida' : 'Siguiente'}
          </Button>
        </div>
      </div>
    </div>
  )
}
