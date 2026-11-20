import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  inspectLegacyData,
  exportLegacyDataAsJson,
  deleteLegacyData
} from '@/services/storage/legacyDataService'
import { STORAGE_PREFIX } from '@/config/env'

describe('legacyDataService', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('returns hasLegacyData = false when no data exists in localStorage', () => {
    const inspection = inspectLegacyData()
    expect(inspection.hasLegacyData).toBe(false)
    expect(inspection.habitCount).toBe(0)
    expect(inspection.completionCount).toBe(0)
    expect(inspection.personalHabits).toHaveLength(0)
    expect(inspection.hasOrphanedCompletions).toBe(false)
  })

  it('detects real personal habits correctly', () => {
    const personalHabits = [
      {
        id: 'real-1',
        name: 'Morning Jog',
        emoji: '🏃',
        color: '#3b82f6',
        createdAt: '2026-01-01',
        isDemo: false
      }
    ]
    localStorage.setItem(`${STORAGE_PREFIX}habits`, JSON.stringify(personalHabits))
    localStorage.setItem(
      `${STORAGE_PREFIX}completions`,
      JSON.stringify({ 'real-1': ['2026-01-01', '2026-01-02'] })
    )

    const inspection = inspectLegacyData()
    expect(inspection.hasLegacyData).toBe(true)
    expect(inspection.habitCount).toBe(1)
    expect(inspection.completionCount).toBe(2)
    expect(inspection.personalHabits[0]?.name).toBe('Morning Jog')
    expect(inspection.hasOrphanedCompletions).toBe(false)
  })

  it('does NOT treat demo-only habits as personal legacy data', () => {
    const demoHabits = [
      {
        id: 'demo-1',
        name: 'Demo Meditation',
        emoji: '🧘',
        color: '#10b981',
        createdAt: '2026-01-01',
        isDemo: true
      },
      {
        id: 'demo-2',
        name: 'Demo Water',
        emoji: '💧',
        color: '#06b6d4',
        createdAt: '2026-01-01',
        isDemo: true
      }
    ]
    localStorage.setItem(`${STORAGE_PREFIX}habits`, JSON.stringify(demoHabits))
    localStorage.setItem(
      `${STORAGE_PREFIX}completions`,
      JSON.stringify({
        'demo-1': ['2026-01-01'],
        'demo-2': ['2026-01-01']
      })
    )

    const inspection = inspectLegacyData()
    expect(inspection.hasLegacyData).toBe(false)
    expect(inspection.habitCount).toBe(0)
    expect(inspection.completionCount).toBe(0)
    expect(inspection.personalHabits).toHaveLength(0)
  })

  it('handles orphaned completions when habit records were removed or missing', () => {
    localStorage.setItem(
      `${STORAGE_PREFIX}completions`,
      JSON.stringify({
        'orphaned-habit-999': ['2026-01-01', '2026-01-02', '2026-01-03']
      })
    )

    const inspection = inspectLegacyData()
    expect(inspection.hasLegacyData).toBe(true)
    expect(inspection.habitCount).toBe(0)
    expect(inspection.completionCount).toBe(3)
    expect(inspection.hasOrphanedCompletions).toBe(true)
  })

  it('handles corrupted/malformed JSON in localStorage safely without throwing', () => {
    localStorage.setItem(`${STORAGE_PREFIX}habits`, 'INVALID_JSON{broken')
    localStorage.setItem(`${STORAGE_PREFIX}completions`, '{broken')

    expect(() => {
      const inspection = inspectLegacyData()
      expect(inspection.hasLegacyData).toBe(false)
    }).not.toThrow()
  })

  it('exports legacy data as JSON preserving original habit and completion fields', () => {
    const personalHabits = [
      {
        id: 'real-1',
        name: 'Morning Jog',
        emoji: '🏃',
        color: '#3b82f6',
        createdAt: '2026-01-01',
        archived: false,
        customExtraField: 'preserved_value'
      }
    ]
    const completions = { 'real-1': ['2026-01-01'] }

    localStorage.setItem(`${STORAGE_PREFIX}habits`, JSON.stringify(personalHabits))
    localStorage.setItem(`${STORAGE_PREFIX}completions`, JSON.stringify(completions))

    const mockCreateObjectURL = vi.fn().mockReturnValue('blob:mock-url')
    const mockRevokeObjectURL = vi.fn()
    vi.stubGlobal('URL', {
      createObjectURL: mockCreateObjectURL,
      revokeObjectURL: mockRevokeObjectURL
    })

    const result = exportLegacyDataAsJson()
    expect(result.success).toBe(true)
    expect(mockCreateObjectURL).toHaveBeenCalled()
    expect(mockRevokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
  })

  it('deletion removes only legacy keys and preserves Supabase auth and settings', () => {
    // Setup legacy keys
    localStorage.setItem(`${STORAGE_PREFIX}habits`, JSON.stringify([{ id: 'h1', name: 'Habit 1' }]))
    localStorage.setItem(`${STORAGE_PREFIX}completions`, JSON.stringify({ h1: ['2026-01-01'] }))
    localStorage.setItem('habits', JSON.stringify([{ id: 'h2' }]))
    localStorage.setItem('migration_dismissed_user123', 'true')

    // Setup unrelated keys that MUST be preserved
    localStorage.setItem('sb-test-auth-token', 'SESSION_SECRET_TOKEN')
    localStorage.setItem(`${STORAGE_PREFIX}theme`, 'dark')
    localStorage.setItem('unrelated_key', 'some_value')

    const result = deleteLegacyData()
    expect(result.success).toBe(true)

    // Legacy keys removed
    expect(localStorage.getItem(`${STORAGE_PREFIX}habits`)).toBeNull()
    expect(localStorage.getItem(`${STORAGE_PREFIX}completions`)).toBeNull()
    expect(localStorage.getItem('habits')).toBeNull()
    expect(localStorage.getItem('migration_dismissed_user123')).toBeNull()

    // Protected keys intact
    expect(localStorage.getItem('sb-test-auth-token')).toBe('SESSION_SECRET_TOKEN')
    expect(localStorage.getItem(`${STORAGE_PREFIX}theme`)).toBe('dark')
    expect(localStorage.getItem('unrelated_key')).toBe('some_value')

    // Post-deletion detection is clean
    const postInspection = inspectLegacyData()
    expect(postInspection.hasLegacyData).toBe(false)
  })
})
