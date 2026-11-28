'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useAuthRedirect } from '@/hooks/use-auth-redirect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  FileText,
  Brain,
  TestTube,
  Trophy,
  Search,
  X,
  Play,
  Calendar,
  Loader,
  Mail,
  Mic,
  Map,
  MessageCircle,
  Users,
} from 'lucide-react'
import { 
  DOCUMENT_TYPE_MAP, 
  SPECIALTY_MAP, 
  ACTIVITY_NAMES,
  getDocumentLabel,
  getDocumentCategory 
} from '@/lib/constants/dtc-document-types'
import { PILLAR_COLORS } from '@/lib/constants/pillar-colors'

interface DTCTestResult {
  id: string
  test_type: string
  test_name: string
  score: number
  interpretation: string
  tags: string[]
  completed_at: string
  results: Record<string, any>
}

interface DTCActivityArtifact {
  id: string
  activity_type: string
  title: string
  description: string
  artifact_type: string
  tags: string[]
  coach_feedback: string
  ai_summary: string
  completed_at: string
  content: Record<string, any>
}

interface DTCProgressMilestone {
  id: string
  phase: string
  milestone_type: string
  title: string
  description: string
  xp_earned: number
  points_earned: number
  badges_earned: string[]
  streak_count: number
  achieved_at: string
}

interface Stats {
  totalTests: number
  totalArtifacts: number
  totalMilestones: number
  totalXP: number
  totalPoints: number
}

export default function A4DocumentsPage() {
  const { user, loading: authLoading } = useAuthRedirect()
  if (authLoading || !user) return <p role="status" className="p-6">Verificando tu sesión…</p>
  return <OwnerDocuments key={user.id} ownerId={user.id} />
}

function OwnerDocuments({ ownerId }: { ownerId: string }) {
  
  const [allTests, setTestResults] = useState<DTCTestResult[]>([])
  const [allArtifacts, setArtifacts] = useState<DTCActivityArtifact[]>([])
  const [allMilestones, setMilestones] = useState<DTCProgressMilestone[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState('timeline')
  const [searchQuery, setSearchQuery] = useState('')
  const [filterType, setFilterType] = useState<string | null>(null)
  const canFilterType = activeTab === 'timeline' || activeTab === 'artifacts'
  const kind = canFilterType ? filterType : null
  const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const query = fold(searchQuery.trim())
  const matches = (...fields: (string | undefined)[]) => !query || fields.some(field => field && fold(field).includes(query))
  const testResults = kind ? [] : allTests.filter(t => matches(t.test_name, t.test_type, t.interpretation, ...(t.tags || [])))
  const artifacts = allArtifacts.filter(a => (!kind || a.artifact_type === kind) && matches(a.title, a.description, a.artifact_type, ...(a.tags || [])))
  const milestones = kind ? [] : allMilestones.filter(m => matches(m.title, m.description, m.phase, m.milestone_type))
  const shown = activeTab === 'tests' ? testResults.length : activeTab === 'artifacts' ? artifacts.length :
    activeTab === 'progress' ? milestones.length : testResults.length + artifacts.length + milestones.length

  // Fetch all documents data
  const fetchDocuments = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      
      const supabase = createClient()
      

      // Fetch test results
      const { data: testsData, error: testsError } = await supabase
        .from('dtc_test_results')
        .select('*')
        .eq('user_id', ownerId)
        .order('completed_at', { ascending: false })


      if (testsError) throw testsError

      // Fetch activity artifacts
      const { data: artifactsData, error: artifactsError } = await supabase
        .from('dtc_activity_artifacts')
        .select('*')
        .eq('user_id', ownerId)
        .order('completed_at', { ascending: false })


      if (artifactsError) throw artifactsError

      // Fetch progress milestones
      const { data: milestonesData, error: milestonesError } = await supabase
        .from('dtc_progress_milestones')
        .select('*')
        .eq('user_id', ownerId)
        .order('achieved_at', { ascending: false })


      if (milestonesError) throw milestonesError

      setTestResults(testsData || [])
      setArtifacts(artifactsData || [])
      setMilestones(milestonesData || [])

      // Calculate stats
      const totalXP = (milestonesData || []).reduce((sum, m) => sum + (m.xp_earned || 0), 0)
      const totalPoints = (milestonesData || []).reduce((sum, m) => sum + (m.points_earned || 0), 0)

      const newStats = {
        totalTests: testsData?.length || 0,
        totalArtifacts: artifactsData?.length || 0,
        totalMilestones: milestonesData?.length || 0,
        totalXP,
        totalPoints,
      }

      setStats(newStats)
    } catch {
      setError('No pudimos cargar tus documentos.')
    } finally {
      setLoading(false)
    }
  }, [ownerId])

  useEffect(() => {
    void fetchDocuments()
  }, [fetchDocuments])

  const getTypeIcon = (type: string) => {
    switch (type?.toLowerCase()) {
      case 'cv':
        return <FileText className="w-5 h-5" />
      case 'cover_letter':
        return <Mail className="w-5 h-5" />
      case 'elevator_pitch':
        return <Mic className="w-5 h-5" />
      case 'linkedin_summary':
        return <Users className="w-5 h-5" />
      case 'career_roadmap':
        return <Map className="w-5 h-5" />
      case 'interview_prep':
        return <MessageCircle className="w-5 h-5" />
      case 'video':
        return <Play className="w-5 h-5" />
      case 'document':
        return <FileText className="w-5 h-5" />
      default:
        return <FileText className="w-5 h-5" />
    }
  }

  const getActivityColor = (phase: string) => {
    const colors: Record<string, string> = {
      'A1': 'bg-blue-100 text-blue-800',
      'A2': 'bg-purple-100 text-purple-800',
      'A3': 'bg-green-100 text-green-800',
      'A4': 'bg-orange-100 text-orange-800',
      'A5': 'bg-red-100 text-red-800',
      'A6': 'bg-pink-100 text-pink-800',
    }
    return colors[phase] || 'bg-gray-100 text-gray-800'
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-6">
        <div className="flex items-center justify-center h-96">
          <span role="status" className="flex items-center gap-2"><Loader aria-hidden="true" className="size-5 animate-spin text-primary" />Cargando tus documentos…</span>
        </div>
      </div>
    )
  }

  if (error) return (
    <section className="space-y-4 p-6">
      <h1 className="text-2xl font-bold">Documentos</h1>
      <p role="alert">{error} Esto no significa que no tengas registros.</p>
      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={() => void fetchDocuments()}>Reintentar</Button>
        <Link href="/despega/recorrido" className="inline-flex min-h-11 items-center underline">Volver a mi recorrido</Link>
      </div>
    </section>
  )

  return (
    <div className="min-h-screen bg-background">
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-foreground">Mis documentos</h1>
          <p className="text-muted-foreground">
            Gestiona todos tus documentos, resultados de pruebas, actividades y logros en un solo lugar.
          </p>
        </div>

        {/* Stats Grid */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="border-0 rounded-lg p-4 shadow-lg" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderColor: PILLAR_COLORS.A4.primary }}>
              <div className="text-sm text-white/75">Pruebas</div>
              <div className="text-2xl font-bold text-white">{stats.totalTests}</div>
            </div>
            <div className="border-0 rounded-lg p-4 shadow-lg" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderColor: PILLAR_COLORS.A4.primary }}>
              <div className="text-sm text-white/75">Artefactos</div>
              <div className="text-2xl font-bold text-white">{stats.totalArtifacts}</div>
            </div>
            <div className="border-0 rounded-lg p-4 shadow-lg" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderColor: PILLAR_COLORS.A4.primary }}>
              <div className="text-sm text-white/75">Logros</div>
              <div className="text-2xl font-bold text-white">{stats.totalMilestones}</div>
            </div>
            <div className="border-0 rounded-lg p-4 shadow-lg" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderColor: PILLAR_COLORS.A4.primary }}>
              <div className="text-sm text-white/75">XP Ganados</div>
              <div className="text-2xl font-bold" style={{ color: PILLAR_COLORS.A4.primary }}>{stats.totalXP}</div>
            </div>
            <div className="border-0 rounded-lg p-4 shadow-lg" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderColor: PILLAR_COLORS.A4.primary }}>
              <div className="text-sm text-white/75">Puntos</div>
              <div className="text-2xl font-bold" style={{ color: PILLAR_COLORS.A4.primary }}>{stats.totalPoints}</div>
            </div>
          </div>
        )}

        {/* Search and Filters */}
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
            <Input
              aria-label="Buscar documentos, pruebas o logros"
              placeholder="Buscar documentos, pruebas o logros..."
              className="pl-10"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          {canFilterType && <Select value={filterType || 'all'} onValueChange={(val) => setFilterType(val === 'all' ? null : val)}>
            <SelectTrigger aria-label="Filtrar por tipo" className="w-full md:w-48">
              <SelectValue placeholder="Filtrar por tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los tipos</SelectItem>
              <SelectItem value="cv">CV</SelectItem>
              <SelectItem value="cover_letter">Carta de Presentación</SelectItem>
              <SelectItem value="elevator_pitch">Elevator Pitch</SelectItem>
              <SelectItem value="linkedin_summary">LinkedIn Summary</SelectItem>
              <SelectItem value="career_roadmap">Ruta de Carrera</SelectItem>
              <SelectItem value="interview_prep">Prep. Entrevista</SelectItem>
            </SelectContent>
          </Select>}
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList aria-label="Categorías de documentos" className="grid h-auto w-full grid-cols-2 gap-1 border-0 sm:grid-cols-4 [&>button]:min-h-11" style={{ backgroundColor: `rgba(225, 120, 130, 0.15)`, borderBottom: `1px solid rgba(225, 120, 130, 0.4)` }}>
            <TabsTrigger value="timeline" className="flex items-center gap-2 text-slate-300 data-[state=active]:text-white" style={{ color: 'inherit' }}>
              <Calendar className="w-4 h-4" />
              <span>Historial</span>
            </TabsTrigger>
            <TabsTrigger value="tests" className="flex items-center gap-2 text-slate-300 data-[state=active]:text-white" style={{ color: 'inherit' }}>
              <TestTube className="w-4 h-4" />
              <span>Pruebas</span>
            </TabsTrigger>
            <TabsTrigger value="artifacts" className="flex items-center gap-2 text-slate-300 data-[state=active]:text-white" style={{ color: 'inherit' }}>
              <FileText className="w-4 h-4" />
              <span>Entregables</span>
            </TabsTrigger>
            <TabsTrigger value="progress" className="flex items-center gap-2 text-slate-300 data-[state=active]:text-white" style={{ color: 'inherit' }}>
              <Trophy className="w-4 h-4" />
              <span>Logros</span>
            </TabsTrigger>
          </TabsList>
          {shown === 0 && <div className="space-y-2 py-4">
            <p role="status">{query || kind ? 'No hay coincidencias con estos filtros.' : 'Todavía no tienes registros en esta vista.'}</p>
            {(query || kind) && <Button variant="outline" onClick={() => { setSearchQuery(''); setFilterType(null) }}>Limpiar filtros</Button>}
          </div>}

          {/* Timeline Tab */}
          <TabsContent value="timeline" className="space-y-4">
            <div className="space-y-3">
              {/* Merge and sort all items */}
              {[
                ...testResults.map(t => ({ ...t, type: 'test', date: t.completed_at })),
                ...artifacts.map(a => ({ ...a, type: 'artifact', date: a.completed_at })),
                ...milestones.map(m => ({ ...m, type: 'milestone', date: m.achieved_at })),
              ]
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                .map((item) => (
                  <div key={item.id} className="rounded-lg p-4 shadow-lg transition-all hover:shadow-xl" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderWidth: '1px', borderColor: PILLAR_COLORS.A4.primary }}>
                    <div className="flex items-start gap-4">
                      <div className="mt-1" style={{ color: PILLAR_COLORS.A4.primary }}>
                        {item.type === 'test' && <TestTube className="w-5 h-5" />}
                        {item.type === 'artifact' && <FileText className="w-5 h-5" />}
                        {item.type === 'milestone' && <Trophy className="w-5 h-5" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-foreground truncate">
                          {item.type === 'test' ? (item as any).test_name : (item as any).title}
                        </h3>
                        <p className="text-sm text-muted-foreground mt-1">
                          {item.type === 'test' ? (item as any).interpretation : (item as any).description}
                        </p>
                        <div className="flex flex-wrap gap-2 mt-3">
                          {item.type === 'test' || item.type === 'artifact' ? (
                            ((item as any).tags || []).slice(0, 3).map(tag => (
                              <Badge key={tag} variant="secondary" className="text-xs">
                                {tag}
                              </Badge>
                            ))
                          ) : null}
                          {(item as any).activity_type && (
                            <Badge className={`text-xs ${getActivityColor((item as any).activity_type)}`}>
                              {(item as any).activity_type}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="text-right whitespace-nowrap">
                        <div className="text-xs text-muted-foreground">
                          {new Date(item.date).toLocaleDateString('es-ES')}
                        </div>
                        {(item as any).score && (
                          <div className="text-lg font-bold mt-1" style={{ color: PILLAR_COLORS.A4.primary }}>
                            {(item as any).score}%
                          </div>
                        )}
                        {(item as any).xp_earned && (
                          <div className="text-sm font-semibold" style={{ color: PILLAR_COLORS.A4.primary }}>
                            +{(item as any).xp_earned} XP
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </TabsContent>

          {/* Tests Tab */}
          <TabsContent value="tests" className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {testResults.map((test) => (
                <div key={test.id} className="border-0 rounded-lg p-5 shadow-lg" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderWidth: '1px', borderColor: PILLAR_COLORS.A4.primary }}>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <Brain className="w-6 h-6" style={{ color: PILLAR_COLORS.A4.primary }} />
                      <div>
                        <h3 className="font-semibold text-white">{test.test_name}</h3>
                        <p className="text-xs text-white/65">{test.test_type}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold" style={{ color: PILLAR_COLORS.A4.primary }}>{test.score}%</div>
                      <p className="text-xs text-white/65">Puntuación</p>
                    </div>
                  </div>
                  <p className="text-sm text-white/75 mb-3 line-clamp-2">
                    {test.interpretation}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {test.tags.map(tag => (
                      <Badge key={tag} variant="outline" className="text-xs bg-white/20 text-white border-0">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <div className="text-xs text-white/65 mt-3 pt-3" style={{ borderTopColor: 'rgba(255,255,255,0.2)', borderTopWidth: '1px' }}>
                    {new Date(test.completed_at).toLocaleDateString('es-ES')}
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* Artifacts Tab */}
          <TabsContent value="artifacts" className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {artifacts.map((artifact) => {
                const docType = DOCUMENT_TYPE_MAP[artifact.artifact_type]
                const category = getDocumentCategory(artifact.artifact_type)
                const specialty = artifact.tags?.find(tag => SPECIALTY_MAP[tag])
                
                return (
                  <div key={artifact.id} className="border-0 rounded-lg p-5 shadow-lg" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderWidth: '1px', borderColor: PILLAR_COLORS.A4.primary }}>
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg" style={{ backgroundColor: PILLAR_COLORS.A4.accentRgba }}>
                          {getTypeIcon(artifact.artifact_type)}
                        </div>
                        <div>
                          <h3 className="font-semibold text-white">{artifact.title}</h3>
                          <p className="text-xs text-white/65">
                            {category}
                          </p>
                        </div>
                      </div>
                    </div>
                    <p className="text-sm text-white/75 mb-3 line-clamp-2">
                      {artifact.description}
                    </p>
                    {artifact.ai_summary && (
                      <p className="text-xs p-2 rounded mb-3 line-clamp-2" style={{ backgroundColor: PILLAR_COLORS.A4.accentRgba, color: '#fff' }}>
                        {artifact.ai_summary}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1 mb-3">
                      {specialty && (
                        <Badge className="text-xs bg-white/20 text-white border-0">
                          {SPECIALTY_MAP[specialty].label}
                        </Badge>
                      )}
                      {artifact.tags?.slice(0, 2).map(tag => {
                        if (!SPECIALTY_MAP[tag]) {
                          return (
                            <Badge key={tag} variant="outline" className="text-xs bg-white/20 text-white border-0">
                              {tag}
                            </Badge>
                          )
                        }
                        return null
                      })}
                    </div>
                    <div className="text-xs text-white/65 pt-3" style={{ borderTopColor: 'rgba(255,255,255,0.2)', borderTopWidth: '1px' }}>
                      {new Date(artifact.completed_at).toLocaleDateString('es-ES')}
                    </div>
                  </div>
                )
              })}
            </div>
          </TabsContent>

          {/* Progress Tab */}
          <TabsContent value="progress" className="space-y-4">
            <div className="space-y-3">
              {milestones.map((milestone) => (
                <div key={milestone.id} className="border-0 rounded-lg p-4 shadow-lg" style={{ backgroundColor: PILLAR_COLORS.A4.primaryRgba, borderWidth: '1px', borderColor: PILLAR_COLORS.A4.primary }}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-4 flex-1">
                      <Trophy className="w-5 h-5 mt-1 flex-shrink-0" style={{ color: PILLAR_COLORS.A4.primary }} />
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-white">{milestone.title}</h3>
                        <p className="text-sm text-white/75 mt-1">
                          {milestone.description}
                        </p>
                        {milestone.badges_earned && milestone.badges_earned.length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-3">
                            {milestone.badges_earned.map(badge => (
                              <Badge key={badge} className="bg-white/20 text-white border-0 text-xs">
                                {badge}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-right whitespace-nowrap ml-4">
                      <div className="space-y-1">
                        {milestone.xp_earned > 0 && (
                          <div className="text-sm font-bold" style={{ color: PILLAR_COLORS.A4.primary }}>+{milestone.xp_earned} XP</div>
                        )}
                        {milestone.points_earned > 0 && (
                          <div className="text-sm font-bold" style={{ color: PILLAR_COLORS.A4.primary }}>+{milestone.points_earned} pts</div>
                        )}
                        {milestone.streak_count > 1 && (
                          <div className="text-xs text-white/65">Racha: {milestone.streak_count}</div>
                        )}
                      </div>
                      <div className="text-xs text-white/65 mt-3">
                        {new Date(milestone.achieved_at).toLocaleDateString('es-ES')}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
