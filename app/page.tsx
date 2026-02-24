'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { listSchedules, getSchedule, pauseSchedule, resumeSchedule, updateScheduleMessage, cronToHuman } from '@/lib/scheduler'
import parseLLMJson from '@/lib/jsonParser'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  FiMail,
  FiPlay,
  FiPause,
  FiSend,
  FiClock,
  FiActivity,
  FiEdit2,
  FiCheck,
  FiX,
  FiRefreshCw,
  FiAlertCircle,
  FiChevronDown,
  FiChevronUp,
  FiZap,
  FiBarChart2,
  FiArrowUp,
  FiArrowDown,
  FiInfo,
} from 'react-icons/fi'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AGENT_ID = '699d8877e072a8ecab79ad87'
const INITIAL_SCHEDULE_ID = '699d887e399dfadeac39045a'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TeslaSnapshot {
  id: string
  current_price: string
  price_change: string
  price_change_percent: string
  day_high: string
  day_low: string
  volume: string
  summary: string
  email_sent: boolean
  timestamp: string
}

interface ScheduleInfo {
  id: string
  is_active: boolean
  cron_expression: string
  next_run_time: string | null
  last_run_at: string | null
  timezone: string
  message: string
}

// ---------------------------------------------------------------------------
// Sample Data
// ---------------------------------------------------------------------------

const SAMPLE_SNAPSHOTS: TeslaSnapshot[] = [
  {
    id: 'sample-1',
    current_price: '$248.42',
    price_change: '+$5.67',
    price_change_percent: '+2.34%',
    day_high: '$251.30',
    day_low: '$242.18',
    volume: '78.4M',
    summary: 'TSLA surged on strong delivery numbers, breaking above key resistance at $245 with heavy institutional buying.',
    email_sent: true,
    timestamp: new Date(Date.now() - 600000).toISOString(),
  },
  {
    id: 'sample-2',
    current_price: '$242.75',
    price_change: '-$3.12',
    price_change_percent: '-1.27%',
    day_high: '$246.90',
    day_low: '$240.55',
    volume: '62.1M',
    summary: 'TSLA pulled back slightly amid broader market weakness. Support holding at the $240 level with moderate volume.',
    email_sent: true,
    timestamp: new Date(Date.now() - 1200000).toISOString(),
  },
  {
    id: 'sample-3',
    current_price: '$245.87',
    price_change: '+$1.23',
    price_change_percent: '+0.50%',
    day_high: '$247.10',
    day_low: '$243.60',
    volume: '55.8M',
    summary: 'TSLA traded in a narrow range. Consolidation pattern suggests a breakout may be imminent. Watch $248 resistance.',
    email_sent: true,
    timestamp: new Date(Date.now() - 1800000).toISOString(),
  },
  {
    id: 'sample-4',
    current_price: '$244.64',
    price_change: '-$0.89',
    price_change_percent: '-0.36%',
    day_high: '$246.20',
    day_low: '$243.10',
    volume: '48.3M',
    summary: 'Quiet session for TSLA. Low volatility with declining volume indicates market indecision ahead of earnings.',
    email_sent: false,
    timestamp: new Date(Date.now() - 2400000).toISOString(),
  },
]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-medium text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-medium text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-medium text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-medium">{part}</strong> : part
  )
}

function isPricePositive(change: string): boolean {
  if (!change) return false
  return change.includes('+') || (!change.includes('-') && parseFloat(change.replace(/[^0-9.-]/g, '')) > 0)
}

function isPriceNegative(change: string): boolean {
  if (!change) return false
  return change.includes('-')
}

function formatTimestamp(ts: string): string {
  if (!ts) return '--'
  try {
    const date = new Date(ts)
    if (isNaN(date.getTime())) return ts
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return ts
  }
}

function formatFullTimestamp(ts: string): string {
  if (!ts) return '--'
  try {
    const date = new Date(ts)
    if (isNaN(date.getTime())) return ts
    return date.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
  } catch {
    return ts
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

// ---------------------------------------------------------------------------
// ErrorBoundary
// ---------------------------------------------------------------------------

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-medium mb-2 font-serif tracking-wider">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground text-sm tracking-wider"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------------------------------------------------------------------------
// Sub-components (defined as functions, NOT exported)
// ---------------------------------------------------------------------------

function StatusPulse({ active }: { active: boolean }) {
  return (
    <span className="relative inline-flex items-center gap-2">
      <span
        className={cn(
          'inline-block w-2 h-2',
          active ? 'bg-green-500' : 'bg-muted-foreground'
        )}
      />
      {active && (
        <span className="absolute left-0 top-0 inline-block w-2 h-2 bg-green-500 animate-ping" />
      )}
    </span>
  )
}

function InlineMessage({ type, message, onDismiss }: { type: 'success' | 'error' | 'info'; message: string; onDismiss?: () => void }) {
  const bgClass = type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : type === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-blue-50 border-blue-200 text-blue-800'
  return (
    <div className={cn('flex items-center gap-2 px-3 py-2 border text-xs tracking-wide', bgClass)}>
      {type === 'success' && <FiCheck className="w-3.5 h-3.5 flex-shrink-0" />}
      {type === 'error' && <FiAlertCircle className="w-3.5 h-3.5 flex-shrink-0" />}
      {type === 'info' && <FiInfo className="w-3.5 h-3.5 flex-shrink-0" />}
      <span className="flex-1">{message}</span>
      {onDismiss && (
        <button onClick={onDismiss} className="ml-1 opacity-60 hover:opacity-100">
          <FiX className="w-3 h-3" />
        </button>
      )}
    </div>
  )
}

function SnapshotCard({
  snapshot,
  expanded,
  onToggle,
}: {
  snapshot: TeslaSnapshot
  expanded: boolean
  onToggle: () => void
}) {
  const positive = isPricePositive(snapshot.price_change)
  const negative = isPriceNegative(snapshot.price_change)

  return (
    <Card className="border border-border shadow-sm transition-all duration-300 hover:shadow-md">
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground tracking-wider">
            <FiClock className="w-3 h-3" />
            <span>{formatTimestamp(snapshot.timestamp)}</span>
          </div>
          <div className="flex items-center gap-2">
            {snapshot.email_sent && (
              <Badge variant="secondary" className="text-xs font-normal tracking-wider px-2 py-0.5">
                <FiMail className="w-3 h-3 mr-1" />
                Sent
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-baseline gap-3 mb-4">
          <span className="text-2xl font-light font-serif tracking-wider">
            {snapshot.current_price || '--'}
          </span>
          <span
            className={cn(
              'text-sm font-light tracking-wider flex items-center gap-1',
              positive ? 'text-green-600' : negative ? 'text-red-600' : 'text-muted-foreground'
            )}
          >
            {positive ? <FiArrowUp className="w-3.5 h-3.5" /> : negative ? <FiArrowDown className="w-3.5 h-3.5" /> : null}
            {snapshot.price_change || '--'}
            <span className="text-xs">({snapshot.price_change_percent || '--'})</span>
          </span>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-4">
          <div>
            <p className="text-xs text-muted-foreground tracking-wider uppercase mb-1">High</p>
            <p className="text-sm font-light tracking-wider">{snapshot.day_high || '--'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground tracking-wider uppercase mb-1">Low</p>
            <p className="text-sm font-light tracking-wider">{snapshot.day_low || '--'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground tracking-wider uppercase mb-1">Volume</p>
            <p className="text-sm font-light tracking-wider">{snapshot.volume || '--'}</p>
          </div>
        </div>

        <button
          onClick={onToggle}
          className="w-full flex items-center justify-between pt-3 border-t border-border group"
        >
          <span className="text-xs text-muted-foreground tracking-wider uppercase">AI Summary</span>
          {expanded ? (
            <FiChevronUp className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
          ) : (
            <FiChevronDown className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
          )}
        </button>

        {expanded && (
          <div className="mt-3 text-sm text-foreground leading-relaxed font-light">
            {renderMarkdown(snapshot.summary || 'No summary available.')}
            <div className="mt-3 pt-2 border-t border-border">
              <p className="text-xs text-muted-foreground tracking-wider">
                {formatFullTimestamp(snapshot.timestamp)}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function SnapshotSkeleton() {
  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="p-5">
        <div className="flex items-center justify-between mb-4">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-5 w-16" />
        </div>
        <Skeleton className="h-8 w-40 mb-4" />
        <div className="grid grid-cols-3 gap-4 mb-4">
          <div><Skeleton className="h-3 w-10 mb-1" /><Skeleton className="h-4 w-16" /></div>
          <div><Skeleton className="h-3 w-10 mb-1" /><Skeleton className="h-4 w-16" /></div>
          <div><Skeleton className="h-3 w-10 mb-1" /><Skeleton className="h-4 w-16" /></div>
        </div>
        <Skeleton className="h-3 w-full mt-3" />
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function Page() {
  // Schedule state
  const [currentScheduleId, setCurrentScheduleId] = useState(INITIAL_SCHEDULE_ID)
  const [scheduleInfo, setScheduleInfo] = useState<ScheduleInfo | null>(null)
  const [scheduleLoading, setScheduleLoading] = useState(false)

  // Email state
  const [recipientEmail, setRecipientEmail] = useState('')
  const [emailInput, setEmailInput] = useState('')
  const [emailSaved, setEmailSaved] = useState(false)
  const [editingEmail, setEditingEmail] = useState(false)

  // Snapshots
  const [snapshots, setSnapshots] = useState<TeslaSnapshot[]>([])
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())

  // Loading / status
  const [sendingNow, setSendingNow] = useState(false)
  const [togglingSchedule, setTogglingSchedule] = useState(false)
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [initialLoading, setInitialLoading] = useState(true)

  // Sample data toggle
  const [showSample, setShowSample] = useState(false)

  // Active agent tracking
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Countdown
  const [countdown, setCountdown] = useState('')
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Auto-dismiss status messages
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showStatus = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setStatusMessage({ type, text })
    if (statusTimeoutRef.current) clearTimeout(statusTimeoutRef.current)
    if (type === 'success' || type === 'info') {
      statusTimeoutRef.current = setTimeout(() => setStatusMessage(null), 5000)
    }
  }, [])

  // ---------------------------------------------------------------------------
  // Load schedule info on mount
  // ---------------------------------------------------------------------------

  const loadScheduleInfo = useCallback(async () => {
    setScheduleLoading(true)
    try {
      const result = await listSchedules({ agentId: AGENT_ID })
      if (result.success && Array.isArray(result.schedules) && result.schedules.length > 0) {
        const sched = result.schedules[0]
        setCurrentScheduleId(sched.id)
        setScheduleInfo({
          id: sched.id,
          is_active: sched.is_active,
          cron_expression: sched.cron_expression,
          next_run_time: sched.next_run_time,
          last_run_at: sched.last_run_at,
          timezone: sched.timezone,
          message: sched.message || '',
        })
        // Try to extract email from existing message
        const emailMatch = sched.message?.match(/email\s+(?:to\s+)?([^\s,."]+@[^\s,."]+)/i)
        if (emailMatch?.[1]) {
          setRecipientEmail(emailMatch[1])
          setEmailSaved(true)
        }
      } else {
        // fallback: try to get the schedule by initial ID
        const single = await getSchedule(INITIAL_SCHEDULE_ID)
        if (single.success && single.schedule) {
          const sched = single.schedule
          setScheduleInfo({
            id: sched.id,
            is_active: sched.is_active,
            cron_expression: sched.cron_expression,
            next_run_time: sched.next_run_time,
            last_run_at: sched.last_run_at,
            timezone: sched.timezone,
            message: sched.message || '',
          })
          const emailMatch = sched.message?.match(/email\s+(?:to\s+)?([^\s,."]+@[^\s,."]+)/i)
          if (emailMatch?.[1]) {
            setRecipientEmail(emailMatch[1])
            setEmailSaved(true)
          }
        }
      }
    } catch (err) {
      showStatus('error', 'Failed to load schedule information.')
    } finally {
      setScheduleLoading(false)
      setInitialLoading(false)
    }
  }, [showStatus])

  useEffect(() => {
    loadScheduleInfo()
  }, [loadScheduleInfo])

  // ---------------------------------------------------------------------------
  // Countdown timer
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (countdownRef.current) clearInterval(countdownRef.current)

    if (!scheduleInfo?.is_active || !scheduleInfo?.next_run_time) {
      setCountdown('')
      return
    }

    const updateCountdown = () => {
      const nextRun = new Date(scheduleInfo.next_run_time as string)
      const now = new Date()
      const diff = nextRun.getTime() - now.getTime()
      if (diff <= 0) {
        setCountdown('Running now...')
        return
      }
      const mins = Math.floor(diff / 60000)
      const secs = Math.floor((diff % 60000) / 1000)
      setCountdown(`${mins}m ${secs}s`)
    }

    updateCountdown()
    countdownRef.current = setInterval(updateCountdown, 1000)

    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current)
    }
  }, [scheduleInfo?.is_active, scheduleInfo?.next_run_time])

  // ---------------------------------------------------------------------------
  // Email management
  // ---------------------------------------------------------------------------

  const handleSaveEmail = useCallback(async () => {
    if (!isValidEmail(emailInput)) {
      showStatus('error', 'Please enter a valid email address.')
      return
    }
    setRecipientEmail(emailInput)
    setEmailSaved(true)
    setEditingEmail(false)
    showStatus('success', `Recipient email saved: ${emailInput}`)
  }, [emailInput, showStatus])

  const handleEditEmail = useCallback(() => {
    setEditingEmail(true)
    setEmailInput(recipientEmail)
  }, [recipientEmail])

  const handleCancelEdit = useCallback(() => {
    setEditingEmail(false)
    setEmailInput('')
  }, [])

  // ---------------------------------------------------------------------------
  // Schedule toggle (Start / Pause monitoring)
  // ---------------------------------------------------------------------------

  const handleToggleSchedule = useCallback(async () => {
    if (!currentScheduleId) {
      showStatus('error', 'No schedule found.')
      return
    }

    const currentlyActive = scheduleInfo?.is_active ?? false

    if (!currentlyActive && !emailSaved) {
      showStatus('error', 'Please configure a recipient email before starting monitoring.')
      return
    }

    setTogglingSchedule(true)

    try {
      if (!currentlyActive) {
        // Starting: update the message with the recipient email, then resume
        const baseMessage = `Fetch the latest TESLA (TSLA) stock price data and send an analysis snapshot email to ${recipientEmail}. Include current price, price change ($ and %), day high, day low, volume, and a one-line summary.`
        const updateResult = await updateScheduleMessage(currentScheduleId, baseMessage)
        if (updateResult.success) {
          const newId = updateResult.newScheduleId || currentScheduleId
          setCurrentScheduleId(newId)
          const resumeResult = await resumeSchedule(newId)
          if (resumeResult.success) {
            showStatus('success', 'Monitoring activated. TSLA snapshots will be sent every 10 minutes.')
          } else {
            showStatus('error', 'Failed to resume schedule. Please try again.')
          }
        } else {
          showStatus('error', updateResult.error || 'Failed to update schedule message.')
        }
      } else {
        // Pausing
        const result = await pauseSchedule(currentScheduleId)
        if (result.success) {
          showStatus('info', 'Monitoring paused. No further snapshots will be sent.')
        } else {
          showStatus('error', 'Failed to pause schedule.')
        }
      }

      // Refresh schedule data
      await loadScheduleInfo()
    } catch (err) {
      showStatus('error', 'An error occurred while toggling the schedule.')
    } finally {
      setTogglingSchedule(false)
    }
  }, [currentScheduleId, scheduleInfo?.is_active, emailSaved, recipientEmail, showStatus, loadScheduleInfo])

  // ---------------------------------------------------------------------------
  // Send Now (immediate agent call)
  // ---------------------------------------------------------------------------

  const handleSendNow = useCallback(async () => {
    if (!emailSaved) {
      showStatus('error', 'Please configure a recipient email first.')
      return
    }

    setSendingNow(true)
    setActiveAgentId(AGENT_ID)

    try {
      const message = `Fetch the latest TESLA (TSLA) stock price data and send an analysis snapshot email to ${recipientEmail}. Include current price, price change ($ and %), day high, day low, volume, and a one-line summary.`
      const result = await callAIAgent(message, AGENT_ID)

      if (result.success) {
        const parsed = parseLLMJson(result.response?.result || result.response)
        const data: TeslaSnapshot = {
          id: `snap-${Date.now()}`,
          current_price: parsed?.current_price || parsed?.result?.current_price || '',
          price_change: parsed?.price_change || parsed?.result?.price_change || '',
          price_change_percent: parsed?.price_change_percent || parsed?.result?.price_change_percent || '',
          day_high: parsed?.day_high || parsed?.result?.day_high || '',
          day_low: parsed?.day_low || parsed?.result?.day_low || '',
          volume: parsed?.volume || parsed?.result?.volume || '',
          summary: parsed?.summary || parsed?.result?.summary || '',
          email_sent: parsed?.email_sent ?? parsed?.result?.email_sent ?? false,
          timestamp: parsed?.timestamp || parsed?.result?.timestamp || new Date().toISOString(),
        }

        setSnapshots((prev) => [data, ...prev])
        showStatus('success', 'Analysis complete. Snapshot added to history.')
      } else {
        showStatus('error', result.error || 'Agent call failed. Please try again.')
      }
    } catch (err) {
      showStatus('error', 'Network error while sending analysis request.')
    } finally {
      setSendingNow(false)
      setActiveAgentId(null)
    }
  }, [emailSaved, recipientEmail, showStatus])

  // ---------------------------------------------------------------------------
  // Toggle expanded snapshot
  // ---------------------------------------------------------------------------

  const toggleExpanded = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }, [])

  // ---------------------------------------------------------------------------
  // Determine displayed snapshots
  // ---------------------------------------------------------------------------

  const displayedSnapshots = showSample ? SAMPLE_SNAPSHOTS : snapshots

  const isActive = scheduleInfo?.is_active ?? false

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground font-serif">
        {/* Header */}
        <header className="border-b border-border">
          <div className="max-w-7xl mx-auto px-6 py-6 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h1 className="text-2xl font-light tracking-widest uppercase">TSLA Monitor</h1>
              <Separator orientation="vertical" className="h-6" />
              <div className="flex items-center gap-2">
                <StatusPulse active={isActive} />
                <span className="text-xs tracking-widest uppercase text-muted-foreground">
                  {initialLoading ? 'Loading...' : isActive ? 'Active' : 'Paused'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Label htmlFor="sample-toggle" className="text-xs tracking-wider text-muted-foreground cursor-pointer">
                Sample Data
              </Label>
              <Switch
                id="sample-toggle"
                checked={showSample}
                onCheckedChange={setShowSample}
              />
            </div>
          </div>
        </header>

        {/* Status message bar */}
        {statusMessage && (
          <div className="max-w-7xl mx-auto px-6 pt-4">
            <InlineMessage
              type={statusMessage.type}
              message={statusMessage.text}
              onDismiss={() => setStatusMessage(null)}
            />
          </div>
        )}

        {/* Main content */}
        <main className="max-w-7xl mx-auto px-6 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            {/* Left Panel - Control Center (40%) */}
            <div className="lg:col-span-2 space-y-6">
              {/* Email Configuration */}
              <Card className="border border-border shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-light tracking-widest uppercase flex items-center gap-2">
                    <FiMail className="w-4 h-4 text-muted-foreground" />
                    Email Configuration
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {emailSaved && !editingEmail ? (
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-muted-foreground tracking-wider uppercase mb-1">Recipient</p>
                        <p className="text-sm font-light tracking-wider">{recipientEmail}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleEditEmail}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <FiEdit2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <Label htmlFor="email-input" className="text-xs tracking-wider text-muted-foreground uppercase">
                          Recipient Email
                        </Label>
                        <Input
                          id="email-input"
                          type="email"
                          placeholder="analyst@example.com"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          className="mt-1 text-sm font-light tracking-wider"
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          onClick={handleSaveEmail}
                          disabled={!emailInput}
                          size="sm"
                          className="text-xs tracking-widest uppercase"
                        >
                          <FiCheck className="w-3.5 h-3.5 mr-1.5" />
                          Save
                        </Button>
                        {editingEmail && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleCancelEdit}
                            className="text-xs tracking-widest uppercase"
                          >
                            <FiX className="w-3.5 h-3.5 mr-1.5" />
                            Cancel
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Monitoring Controls */}
              <Card className="border border-border shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-light tracking-widest uppercase flex items-center gap-2">
                    <FiActivity className="w-4 h-4 text-muted-foreground" />
                    Monitoring Controls
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Start / Pause button */}
                  <Button
                    onClick={handleToggleSchedule}
                    disabled={togglingSchedule || scheduleLoading || (!emailSaved && !isActive)}
                    className={cn(
                      'w-full text-xs tracking-widest uppercase transition-all duration-300',
                      isActive
                        ? 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
                        : 'bg-primary text-primary-foreground hover:bg-primary/90'
                    )}
                    variant={isActive ? 'secondary' : 'default'}
                  >
                    {togglingSchedule ? (
                      <FiRefreshCw className="w-4 h-4 mr-2 animate-spin" />
                    ) : isActive ? (
                      <FiPause className="w-4 h-4 mr-2" />
                    ) : (
                      <FiPlay className="w-4 h-4 mr-2" />
                    )}
                    {togglingSchedule
                      ? 'Processing...'
                      : isActive
                      ? 'Pause Monitoring'
                      : 'Start Monitoring'}
                  </Button>

                  {!emailSaved && !isActive && (
                    <p className="text-xs text-muted-foreground tracking-wider text-center">
                      Configure email above to enable monitoring
                    </p>
                  )}

                  {/* Send Now button */}
                  <Button
                    variant="outline"
                    onClick={handleSendNow}
                    disabled={sendingNow || !emailSaved}
                    className="w-full text-xs tracking-widest uppercase border-border"
                  >
                    {sendingNow ? (
                      <FiRefreshCw className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <FiSend className="w-4 h-4 mr-2" />
                    )}
                    {sendingNow ? 'Analyzing...' : 'Send Now'}
                  </Button>
                </CardContent>
              </Card>

              {/* Schedule Info */}
              <Card className="border border-border shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-light tracking-widest uppercase flex items-center gap-2">
                    <FiClock className="w-4 h-4 text-muted-foreground" />
                    Schedule
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {initialLoading ? (
                    <div className="space-y-3">
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-4 w-1/2" />
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground tracking-wider uppercase">Frequency</span>
                        <span className="text-sm font-light tracking-wider">
                          {scheduleInfo?.cron_expression ? cronToHuman(scheduleInfo.cron_expression) : 'Every 10 minutes'}
                        </span>
                      </div>

                      <Separator />

                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground tracking-wider uppercase">Status</span>
                        <Badge
                          variant={isActive ? 'default' : 'secondary'}
                          className="text-xs tracking-wider font-normal"
                        >
                          {isActive ? 'Active' : 'Paused'}
                        </Badge>
                      </div>

                      <Separator />

                      {isActive && countdown && (
                        <>
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground tracking-wider uppercase">Next Run</span>
                            <span className="text-sm font-light tracking-wider tabular-nums">{countdown}</span>
                          </div>
                          <Separator />
                        </>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground tracking-wider uppercase">Last Run</span>
                        <span className="text-sm font-light tracking-wider">
                          {scheduleInfo?.last_run_at
                            ? formatTimestamp(scheduleInfo.last_run_at)
                            : 'Never'}
                        </span>
                      </div>

                      <Separator />

                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground tracking-wider uppercase">Timezone</span>
                        <span className="text-sm font-light tracking-wider">
                          {scheduleInfo?.timezone || 'America/New_York'}
                        </span>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Agent Info */}
              <Card className="border border-border shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-light tracking-widest uppercase flex items-center gap-2">
                    <FiZap className="w-4 h-4 text-muted-foreground" />
                    Agent
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-light tracking-wider">TESLA Analysis Agent</p>
                      <p className="text-xs text-muted-foreground tracking-wider mt-1">
                        Real-time TSLA price analysis with email delivery
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeAgentId === AGENT_ID ? (
                        <Badge className="text-xs font-normal tracking-wider px-2 py-0.5 bg-primary text-primary-foreground">
                          <FiRefreshCw className="w-3 h-3 mr-1 animate-spin" />
                          Running
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-xs font-normal tracking-wider px-2 py-0.5">
                          <FiBarChart2 className="w-3 h-3 mr-1" />
                          Ready
                        </Badge>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Right Panel - Analysis History Feed (60%) */}
            <div className="lg:col-span-3">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-sm font-light tracking-widest uppercase text-muted-foreground">
                  Analysis History
                </h2>
                {displayedSnapshots.length > 0 && (
                  <span className="text-xs text-muted-foreground tracking-wider">
                    {displayedSnapshots.length} snapshot{displayedSnapshots.length !== 1 ? 's' : ''}
                  </span>
                )}
              </div>

              {sendingNow ? (
                <div className="space-y-4">
                  <SnapshotSkeleton />
                  {displayedSnapshots.map((snap) => (
                    <SnapshotCard
                      key={snap.id}
                      snapshot={snap}
                      expanded={expandedIds.has(snap.id)}
                      onToggle={() => toggleExpanded(snap.id)}
                    />
                  ))}
                </div>
              ) : displayedSnapshots.length > 0 ? (
                <ScrollArea className="h-[calc(100vh-220px)]">
                  <div className="space-y-4 pr-4">
                    {displayedSnapshots.map((snap) => (
                      <SnapshotCard
                        key={snap.id}
                        snapshot={snap}
                        expanded={expandedIds.has(snap.id)}
                        onToggle={() => toggleExpanded(snap.id)}
                      />
                    ))}
                  </div>
                </ScrollArea>
              ) : (
                <Card className="border border-border shadow-sm">
                  <CardContent className="py-16 flex flex-col items-center justify-center text-center">
                    <div className="w-16 h-16 flex items-center justify-center border border-border mb-6">
                      <FiBarChart2 className="w-8 h-8 text-muted-foreground" />
                    </div>
                    <h3 className="text-lg font-light tracking-widest uppercase mb-3">
                      No Analyses Yet
                    </h3>
                    <p className="text-sm text-muted-foreground tracking-wider max-w-sm leading-relaxed mb-6">
                      Start monitoring to receive your first TESLA snapshot, or use the Send Now button for an immediate analysis.
                    </p>
                    <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground tracking-wider">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 flex items-center justify-center border border-border text-xs">1</span>
                        <span>Configure recipient email</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 flex items-center justify-center border border-border text-xs">2</span>
                        <span>Start monitoring or send now</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 flex items-center justify-center border border-border text-xs">3</span>
                        <span>View snapshots here</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </main>
      </div>
    </ErrorBoundary>
  )
}
