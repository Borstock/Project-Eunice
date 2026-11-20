import type { Habit } from '@/models/habit'
import { STORAGE_PREFIX, LEGACY_STORAGE_PREFIX } from '@/config/env'
import { getTodayDateString } from '@/utils/date'
import { logger } from '@/utils/logger'

export interface LegacyDataInspection {
  hasLegacyData: boolean
  habitCount: number
  completionCount: number
  personalHabits: Habit[]
  completions: Record<string, string[]>
  hasOrphanedCompletions: boolean
  rawHabits: Habit[]
}

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch (err) {
    logger.warn('legacyDataService', 'Failed to parse JSON from localStorage:', err)
    return null
  }
}

/**
 * Inspects browser localStorage for legacy habit and completion records.
 * Distinguishes demo-only records from personal records.
 */
export function inspectLegacyData(): LegacyDataInspection {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      hasLegacyData: false,
      habitCount: 0,
      completionCount: 0,
      personalHabits: [],
      completions: {},
      hasOrphanedCompletions: false,
      rawHabits: []
    }
  }

  // Check active prefix and fallback/legacy prefix
  const habitKeys = [`${STORAGE_PREFIX}habits`, `${LEGACY_STORAGE_PREFIX}habits`, 'habits']
  const completionKeys = [
    `${STORAGE_PREFIX}completions`,
    `${LEGACY_STORAGE_PREFIX}completions`,
    'completions'
  ]

  let rawHabitsList: Habit[] = []
  for (const k of habitKeys) {
    const raw = window.localStorage.getItem(k)
    if (raw) {
      const parsed = safeJsonParse<Habit[]>(raw)
      if (Array.isArray(parsed) && parsed.length > 0) {
        rawHabitsList = parsed
        break
      }
    }
  }

  let rawCompletionsDict: Record<string, string[]> = {}
  for (const k of completionKeys) {
    const raw = window.localStorage.getItem(k)
    if (raw) {
      const parsed = safeJsonParse<Record<string, string[]>>(raw)
      if (parsed && typeof parsed === 'object') {
        rawCompletionsDict = parsed
        break
      }
    }
  }

  const personalHabits = rawHabitsList.filter((h) => !h.isDemo)
  const demoHabitIds = new Set(rawHabitsList.filter((h) => Boolean(h.isDemo)).map((h) => h.id))

  // Identify completions: count dates and detect completions for non-demo or orphaned habits
  let personalCompletionCount = 0
  let hasOrphanedCompletions = false

  for (const [habitId, dates] of Object.entries(rawCompletionsDict)) {
    if (!Array.isArray(dates) || dates.length === 0) continue

    const isDemoHabit = demoHabitIds.has(habitId) || habitId.startsWith('demo-')
    if (!isDemoHabit) {
      personalCompletionCount += dates.length
      const belongsToExistingHabit = personalHabits.some((h) => h.id === habitId)
      if (!belongsToExistingHabit) {
        hasOrphanedCompletions = true
      }
    }
  }

  const hasLegacyData = personalHabits.length > 0 || personalCompletionCount > 0

  return {
    hasLegacyData,
    habitCount: personalHabits.length,
    completionCount: personalCompletionCount,
    personalHabits,
    completions: rawCompletionsDict,
    hasOrphanedCompletions,
    rawHabits: rawHabitsList
  }
}

/**
 * Triggers a browser download of the legacy habits and completions as a JSON file.
 * Preserves all fields without data loss.
 */
export function exportLegacyDataAsJson(): { success: boolean; error?: string } {
  try {
    const inspection = inspectLegacyData()
    if (!inspection.hasLegacyData && inspection.rawHabits.length === 0) {
      return { success: false, error: 'No legacy data found to export.' }
    }

    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      habits:
        inspection.personalHabits.length > 0 ? inspection.personalHabits : inspection.rawHabits,
      completions: inspection.completions
    }

    const jsonString = JSON.stringify(payload, null, 2)
    const blob = new Blob([jsonString], { type: 'application/json' })

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `habit-tracker-legacy-backup-${getTodayDateString()}.json`
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
      URL.revokeObjectURL(url)
    }

    return { success: true }
  } catch (err) {
    logger.error('legacyDataService', 'Failed to export legacy data:', err)
    return { success: false, error: (err as Error).message || 'Failed to export legacy data.' }
  }
}

/**
 * Permanently deletes legacy personal data keys from localStorage.
 * Strictly leaves Supabase Auth (sb-*) and application preferences (theme, settings) untouched.
 */
export function deleteLegacyData(): { success: boolean; error?: string } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { success: true }
    }

    const exactKeysToRemove = [
      `${STORAGE_PREFIX}habits`,
      `${STORAGE_PREFIX}completions`,
      `${LEGACY_STORAGE_PREFIX}habits`,
      `${LEGACY_STORAGE_PREFIX}completions`,
      'habits',
      'completions',
      'cloud_cached_habits',
      'cloud_cached_completions'
    ]

    for (const key of exactKeysToRemove) {
      window.localStorage.removeItem(key)
    }

    // Also remove any obsolete migration session/local flags
    const flagsToRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key && key.startsWith('migration_')) {
        flagsToRemove.push(key)
      }
    }
    flagsToRemove.forEach((k) => window.localStorage.removeItem(k))

    if (typeof window.sessionStorage !== 'undefined') {
      const sessionFlagsToRemove: string[] = []
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i)
        if (key && key.startsWith('migration_')) {
          sessionFlagsToRemove.push(key)
        }
      }
      sessionFlagsToRemove.forEach((k) => window.sessionStorage.removeItem(k))
    }

    return { success: true }
  } catch (err) {
    logger.error('legacyDataService', 'Failed to delete legacy data:', err)
    return { success: false, error: (err as Error).message || 'Failed to delete legacy data.' }
  }
}
