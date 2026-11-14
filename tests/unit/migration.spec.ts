import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { User } from '@supabase/supabase-js'
import { useHabitStore } from '@/stores/habitStore'
import { useAuthStore } from '@/stores/authStore'
import { localHabitRepository } from '@/services/repository/LocalHabitRepository'
import { supabaseHabitRepository } from '@/services/repository/SupabaseHabitRepository'
import type { Habit } from '@/models/habit'

describe('Data Migration', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    localStorage.clear()
    sessionStorage.clear()
    await localHabitRepository.clearAll()
    await supabaseHabitRepository.clearCache()
    vi.clearAllMocks()
  })

  it('detects real local habits and opens migration prompt', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User

    const realHabit: Habit = {
      id: 'h-real',
      name: 'Drink Water',
      emoji: '💧',
      color: '#3b82f6',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(realHabit)
    await localHabitRepository.toggleCompletion('h-real', '2026-01-01', true)

    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([])

    const habitStore = useHabitStore()
    await habitStore.checkMigrationNeeded()

    expect(habitStore.migrationPromptOpen).toBe(true)
    expect(habitStore.localMigrationCandidate?.habits).toHaveLength(1)
    expect(habitStore.localMigrationCandidate?.completionsCount).toBe(1)
  })

  it('does NOT open migration prompt when only demo habits exist', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User

    const demoHabit: Habit = {
      id: 'h-demo',
      name: 'Demo Habit',
      emoji: '🎯',
      color: '#3b82f6',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: true
    }
    await localHabitRepository.saveHabit(demoHabit)

    const habitStore = useHabitStore()
    await habitStore.checkMigrationNeeded()

    expect(habitStore.migrationPromptOpen).toBe(false)
    expect(habitStore.localMigrationCandidate).toBeNull()
  })

  it('uploads real habits on confirmation and only clears local storage after success', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User

    const realHabit: Habit = {
      id: 'h-real',
      name: 'Drink Water',
      emoji: '💧',
      color: '#3b82f6',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(realHabit)
    await localHabitRepository.toggleCompletion('h-real', '2026-01-01', true)

    const uploadSpy = vi
      .spyOn(supabaseHabitRepository, 'uploadMigrationData')
      .mockResolvedValueOnce({ uploadedHabits: 1, uploadedCompletions: 1, mergedHabits: 0 })
    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([realHabit])
    vi.spyOn(supabaseHabitRepository, 'getCompletions').mockResolvedValue({
      'h-real': ['2026-01-01']
    })

    const habitStore = useHabitStore()
    await habitStore.checkMigrationNeeded()
    await habitStore.executeMigration()

    expect(uploadSpy).toHaveBeenCalled()
    expect(habitStore.migrationPromptOpen).toBe(false)

    // Local storage is cleared now that migration succeeded
    const localRemaining = await localHabitRepository.getHabits()
    expect(localRemaining).toHaveLength(0)
  })

  it('preserves local storage if upload fails', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User

    const realHabit: Habit = {
      id: 'h-real',
      name: 'Drink Water',
      emoji: '💧',
      color: '#3b82f6',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(realHabit)

    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([])
    vi.spyOn(supabaseHabitRepository, 'uploadMigrationData').mockRejectedValueOnce(
      new Error('Network error during migration')
    )

    const habitStore = useHabitStore()
    await habitStore.checkMigrationNeeded()

    await expect(habitStore.executeMigration()).rejects.toThrow('Network error')

    // Local habits MUST still exist
    const localRemaining = await localHabitRepository.getHabits()
    expect(localRemaining).toHaveLength(1)
    expect(localRemaining[0]?.id).toBe('h-real')
  })

  it('allows safe retry without duplicates', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User

    const realHabit: Habit = {
      id: 'h-real',
      name: 'Drink Water',
      emoji: '💧',
      color: '#3b82f6',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(realHabit)

    const uploadSpy = vi.spyOn(supabaseHabitRepository, 'uploadMigrationData')
    // First attempt fails
    uploadSpy.mockRejectedValueOnce(new Error('Temporary drop'))
    // Second attempt succeeds
    uploadSpy.mockResolvedValueOnce({
      uploadedHabits: 1,
      uploadedCompletions: 0,
      mergedHabits: 0
    })
    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([realHabit])
    vi.spyOn(supabaseHabitRepository, 'getCompletions').mockResolvedValue({})

    const habitStore = useHabitStore()
    await habitStore.checkMigrationNeeded()

    // 1st attempt fails
    await expect(habitStore.executeMigration()).rejects.toThrow('Temporary drop')
    expect(await localHabitRepository.getHabits()).toHaveLength(1)

    // 2nd attempt succeeds
    await habitStore.executeMigration()
    expect(uploadSpy).toHaveBeenCalledTimes(2)
    expect(await localHabitRepository.getHabits()).toHaveLength(0)
  })

  it('keeps cloud data and permanently dismisses migration on current browser', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User

    const localHabit: Habit = {
      id: 'h-local',
      name: 'Local Habit',
      emoji: '💧',
      color: '#3b82f6',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(localHabit)

    const cloudHabit: Habit = {
      id: 'h-cloud',
      name: 'Existing Cloud Habit',
      emoji: '🧘',
      color: '#10b981',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([cloudHabit])
    vi.spyOn(supabaseHabitRepository, 'getCompletions').mockResolvedValue({})

    const habitStore = useHabitStore()
    await habitStore.checkMigrationNeeded()
    expect(habitStore.migrationPromptOpen).toBe(true)

    await habitStore.keepCloudData()

    expect(habitStore.migrationPromptOpen).toBe(false)
    expect(habitStore.localMigrationCandidate).toBeNull()

    // Marked as dismissed in localStorage for this user
    expect(localStorage.getItem('migration_dismissed_user-abc')).toBe('true')

    // Local storage is strictly preserved
    const remainingLocal = await localHabitRepository.getHabits()
    expect(remainingLocal).toHaveLength(1)
    expect(remainingLocal[0]?.name).toBe('Local Habit')

    // UI immediately shows existing cloud data, NOT an empty screen
    expect(habitStore.habits).toHaveLength(1)
    expect(habitStore.habits[0]?.name).toBe('Existing Cloud Habit')
    expect(habitStore.syncStatus).toBe('synced')
  })

  it('postpones migration for current session when user chooses Decide Later', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User

    const localHabit: Habit = {
      id: 'h-local',
      name: 'Drink Water',
      emoji: '💧',
      color: '#3b82f6',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(localHabit)

    const cloudHabit: Habit = {
      id: 'h-cloud',
      name: 'Existing Cloud Habit',
      emoji: '🧘',
      color: '#10b981',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([cloudHabit])
    vi.spyOn(supabaseHabitRepository, 'getCompletions').mockResolvedValue({})

    const habitStore = useHabitStore()
    await habitStore.checkMigrationNeeded()
    expect(habitStore.migrationPromptOpen).toBe(true)

    await habitStore.decideLater()

    expect(habitStore.migrationPromptOpen).toBe(false)
    // NOT permanently dismissed in localStorage
    expect(localStorage.getItem('migration_dismissed_user-abc')).toBeNull()
    // Postponed in sessionStorage
    expect(sessionStorage.getItem('migration_postponed_user-abc')).toBe('true')

    // Local storage preserved
    expect(await localHabitRepository.getHabits()).toHaveLength(1)

    // UI loads existing cloud data
    expect(habitStore.habits).toHaveLength(1)
    expect(habitStore.habits[0]?.name).toBe('Existing Cloud Habit')

    // Subsequent check in the same session does not reopen modal
    await habitStore.checkMigrationNeeded()
    expect(habitStore.migrationPromptOpen).toBe(false)
  })

  it('detects duplicate name conflicts when user has habits in cloud and locally', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User

    const localHabit: Habit = {
      id: 'local-1',
      name: 'Running',
      emoji: '🏃',
      color: '#ef4444',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(localHabit)

    const cloudHabit: Habit = {
      id: 'cloud-1',
      name: 'Running',
      emoji: '👟',
      color: '#3b82f6',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([cloudHabit])
    vi.spyOn(supabaseHabitRepository, 'getCompletions').mockResolvedValue({})

    const habitStore = useHabitStore()
    await habitStore.checkMigrationNeeded()

    expect(habitStore.migrationPromptOpen).toBe(true)
    expect(habitStore.migrationHasCloudData).toBe(true)
    expect(habitStore.migrationConflicts).toHaveLength(1)
    expect(habitStore.migrationConflicts[0]?.localHabit.name).toBe('Running')
    expect(habitStore.migrationConflicts[0]?.cloudHabit.id).toBe('cloud-1')
    expect(habitStore.migrationConflicts[0]?.resolution).toBe('separate')
  })

  it('allows manual trigger from settings to reopen migration prompt even if previously dismissed', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User
    localStorage.setItem('migration_dismissed_user-abc', 'true')

    const localHabit: Habit = {
      id: 'local-1',
      name: 'Yoga',
      emoji: '🧘',
      color: '#10b981',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(localHabit)

    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([])

    const habitStore = useHabitStore()
    // Normal check returns without opening because dismissed
    await habitStore.checkMigrationNeeded()
    expect(habitStore.migrationPromptOpen).toBe(false)

    // Manual opening forces migration check
    await habitStore.openMigrationModalManually()
    expect(habitStore.migrationPromptOpen).toBe(true)
    expect(habitStore.localMigrationCandidate?.habits).toHaveLength(1)
  })

  it('triggers migration flow on initStore when authenticated and local habits exist with empty cloud', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-abc', email: 'test@example.com' } as unknown as User
    authStore.session = {
      access_token: 'token'
    } as unknown as import('@supabase/supabase-js').Session

    const realHabit: Habit = {
      id: 'h-local',
      name: 'Running',
      emoji: '🏃',
      color: '#ef4444',
      createdAt: '2026-01-01T00:00:00Z',
      isDemo: false
    }
    await localHabitRepository.saveHabit(realHabit)

    vi.spyOn(supabaseHabitRepository, 'getHabits').mockResolvedValue([])
    vi.spyOn(supabaseHabitRepository, 'getCompletions').mockResolvedValue({})

    const habitStore = useHabitStore()
    await habitStore.initStore()

    // Migration prompt must be open
    expect(habitStore.migrationPromptOpen).toBe(true)
    expect(habitStore.localMigrationCandidate?.habits).toHaveLength(1)
    // Habits in UI must still show local habits while deciding
    expect(habitStore.habits).toHaveLength(1)
    expect(habitStore.habits[0]?.name).toBe('Running')
    // Navbar sync status must NOT falsely report 'synced'
    expect(habitStore.syncStatus).toBe('syncing')
  })
})
