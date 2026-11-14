import { defineStore } from 'pinia'
import type { Habit, HabitWithStatus } from '@/models/habit'
import type { IStorageService } from '@/services/storage/IStorageService'
import type { IHabitRepository } from '@/services/repository/IHabitRepository'
import {
  LocalHabitRepository,
  localHabitRepository
} from '@/services/repository/LocalHabitRepository'
import {
  SupabaseHabitRepository,
  supabaseHabitRepository
} from '@/services/repository/SupabaseHabitRepository'
import { useAuthStore } from '@/stores/authStore'
import { getTodayDateString } from '@/utils/date'
import { calculateCurrentStreak } from '@/utils/streak'
import { generateDemoData } from '@/utils/demoGenerator'
import { generateUUID } from '@/utils/uuid'

export type SyncStatus = 'synced' | 'syncing' | 'error'

export interface MigrationConflict {
  localHabit: Habit
  cloudHabit: Habit
  resolution: 'merge' | 'separate'
}

export interface HabitStoreState {
  habits: Habit[]
  completions: Record<string, string[]> // habitId -> string[] of YYYY-MM-DD
  selectedDate: string
  syncStatus: SyncStatus
  syncError: string | null
  migrationPromptOpen: boolean
  localMigrationCandidate: {
    habits: Habit[]
    completionsCount: number
  } | null
  migrationHasCloudData: boolean
  migrationConflicts: MigrationConflict[]
  migrationLoading: boolean
  hasLocalDeviceHabits: boolean
}

function resolveRepository(
  repoOrStorage?: IHabitRepository | IStorageService,
  authStore?: ReturnType<typeof useAuthStore>
): IHabitRepository {
  if (repoOrStorage) {
    if ('getHabits' in repoOrStorage) {
      return repoOrStorage
    }
    return new LocalHabitRepository(repoOrStorage)
  }

  const auth = authStore ?? useAuthStore()
  return auth.isAuthenticated ? supabaseHabitRepository : localHabitRepository
}

export const useHabitStore = defineStore('habit', {
  state: (): HabitStoreState => ({
    habits: [],
    completions: {},
    selectedDate: getTodayDateString(),
    syncStatus: 'synced',
    syncError: null,
    migrationPromptOpen: false,
    localMigrationCandidate: null,
    migrationHasCloudData: false,
    migrationConflicts: [],
    migrationLoading: false,
    hasLocalDeviceHabits: false
  }),

  getters: {
    activeHabits: (state): Habit[] => {
      return state.habits.filter((h) => !h.archived)
    },

    habitsWithStatus(): HabitWithStatus[] {
      const today = getTodayDateString()
      return this.activeHabits.map((habit) => {
        const habitCompletions = this.completions[habit.id] || []
        const isCompletedToday = habitCompletions.includes(today)
        const currentStreak = calculateCurrentStreak(habitCompletions, today)
        return {
          ...habit,
          isCompletedToday,
          currentStreak
        }
      })
    },

    todayCompletedCount(): number {
      const today = getTodayDateString()
      return this.activeHabits.filter((habit) => {
        const habitCompletions = this.completions[habit.id] || []
        return habitCompletions.includes(today)
      }).length
    },

    todayCompletionRate(): number {
      if (this.activeHabits.length === 0) return 0
      return Math.round((this.todayCompletedCount / this.activeHabits.length) * 100)
    }
  },

  actions: {
    async initStore(repoOrStorage?: IHabitRepository | IStorageService): Promise<void> {
      const authStore = useAuthStore()
      const repo = resolveRepository(repoOrStorage, authStore)

      if (authStore.isAuthenticated && repo instanceof SupabaseHabitRepository) {
        this.syncStatus = 'syncing'
        this.syncError = null

        // Fast instant render from cache if available
        const cachedHabits = await repo.getCachedHabits()
        if (cachedHabits && Array.isArray(cachedHabits) && cachedHabits.length > 0) {
          this.habits = cachedHabits
        }
        const cachedCompletions = await repo.getCachedCompletions()
        if (cachedCompletions && Object.keys(cachedCompletions).length > 0) {
          this.completions = cachedCompletions
        }

        // Check if first-login migration from local storage is needed
        await this.checkMigrationNeeded()

        // Background network sync
        await this.syncFromCloud(repo)
      } else {
        // Guest mode: load strictly from local repository
        this.syncStatus = 'synced'
        this.syncError = null
        try {
          this.habits = await repo.getHabits()
          this.completions = await repo.getCompletions()
        } catch (err) {
          this.syncStatus = 'error'
          this.syncError = (err as Error).message
        }
      }
    },

    async syncFromCloud(repo: SupabaseHabitRepository): Promise<void> {
      this.syncStatus = 'syncing'
      this.syncError = null
      try {
        const [cloudHabits, cloudCompletions] = await Promise.all([
          repo.getHabits(),
          repo.getCompletions()
        ])

        if (this.migrationPromptOpen && cloudHabits.length === 0 && this.localMigrationCandidate) {
          // If first-login migration is currently prompted and cloud is empty,
          // display the candidate habits so the UI isn't jarringly blank,
          // but do NOT claim 'synced' until user actually completes or declines migration.
          this.habits = this.localMigrationCandidate.habits
          this.syncStatus = 'syncing'
        } else {
          this.habits = cloudHabits
          this.completions = cloudCompletions
          this.syncStatus = 'synced'
        }
      } catch (err) {
        this.syncStatus = 'error'
        this.syncError = (err as Error).message
      }
    },

    async retrySync(): Promise<void> {
      await this.initStore()
    },

    createHabit(
      payload: { name: string; emoji: string; color: string },
      repoOrStorage?: IHabitRepository | IStorageService
    ): Habit {
      const repo = resolveRepository(repoOrStorage)
      const newHabit: Habit = {
        id: generateUUID(),
        name: payload.name.trim(),
        emoji: payload.emoji || '🎯',
        color: payload.color || '#4f46e5',
        createdAt: new Date().toISOString()
      }

      // Optimistic update
      this.habits.push(newHabit)
      if (!this.completions[newHabit.id]) {
        this.completions[newHabit.id] = []
      }

      // Background persist
      this.syncStatus = 'syncing'
      repo
        .saveHabit(newHabit)
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          this.syncStatus = 'error'
          this.syncError = err.message
        })

      return newHabit
    },

    updateHabit(
      id: string,
      updates: Partial<Pick<Habit, 'name' | 'emoji' | 'color' | 'archived'>>,
      repoOrStorage?: IHabitRepository | IStorageService
    ): void {
      const repo = resolveRepository(repoOrStorage)
      const index = this.habits.findIndex((h) => h.id === id)
      if (index === -1) return

      const current = this.habits[index]
      if (!current) return

      // Optimistic update
      this.habits[index] = {
        ...current,
        ...updates,
        name: updates.name !== undefined ? updates.name.trim() : current.name
      }

      this.syncStatus = 'syncing'
      repo
        .updateHabit(id, updates)
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          this.syncStatus = 'error'
          this.syncError = err.message
        })
    },

    deleteHabit(id: string, repoOrStorage?: IHabitRepository | IStorageService): void {
      const repo = resolveRepository(repoOrStorage)

      // Optimistic update
      this.habits = this.habits.filter((h) => h.id !== id)
      delete this.completions[id]

      this.syncStatus = 'syncing'
      repo
        .deleteHabit(id)
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          this.syncStatus = 'error'
          this.syncError = err.message
        })
    },

    toggleCompletion(
      habitId: string,
      date: string = getTodayDateString(),
      repoOrStorage?: IHabitRepository | IStorageService
    ): boolean {
      const repo = resolveRepository(repoOrStorage)

      if (!this.completions[habitId]) {
        this.completions[habitId] = []
      }

      const list = this.completions[habitId] || []
      const index = list.indexOf(date)
      let isNowCompleted = false

      // Optimistic update
      if (index > -1) {
        list.splice(index, 1)
        isNowCompleted = false
      } else {
        list.push(date)
        isNowCompleted = true
      }

      this.syncStatus = 'syncing'
      repo
        .toggleCompletion(habitId, date, isNowCompleted)
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          this.syncStatus = 'error'
          this.syncError = err.message
        })

      return isNowCompleted
    },

    isCompletedOnDate(habitId: string, date: string): boolean {
      const list = this.completions[habitId] || []
      return list.includes(date)
    },

    getStreak(habitId: string, referenceDate: string = getTodayDateString()): number {
      const list = this.completions[habitId] || []
      return calculateCurrentStreak(list, referenceDate)
    },

    // -----------------------------------------------------------------------
    // Demo data
    // -----------------------------------------------------------------------

    hasDemoData(): boolean {
      return this.habits.some((h) => h.isDemo)
    },

    loadDemoData(repoOrStorage?: IHabitRepository | IStorageService): void {
      const repo = resolveRepository(repoOrStorage)
      const { habits: demoHabits, completions: demoCompletions } = generateDemoData()

      for (const demoHabit of demoHabits) {
        if (!this.habits.find((h) => h.id === demoHabit.id)) {
          this.habits.push(demoHabit)
        }
        if (!this.completions[demoHabit.id]) {
          this.completions[demoHabit.id] = demoCompletions[demoHabit.id] ?? []
        }
      }

      this.syncStatus = 'syncing'
      Promise.all(
        demoHabits.map((h) =>
          repo.saveHabit(h).then(() => repo.setCompletions(h.id, demoCompletions[h.id] ?? []))
        )
      )
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          this.syncStatus = 'error'
          this.syncError = err.message
        })
    },

    removeDemoData(repoOrStorage?: IHabitRepository | IStorageService): void {
      const repo = resolveRepository(repoOrStorage)
      const demoIds = this.habits.filter((h) => h.isDemo).map((h) => h.id)

      this.habits = this.habits.filter((h) => !h.isDemo)
      for (const id of demoIds) {
        delete this.completions[id]
      }

      this.syncStatus = 'syncing'
      repo
        .deleteDemoData()
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          this.syncStatus = 'error'
          this.syncError = err.message
        })
    },

    // -----------------------------------------------------------------------
    // Account Cloud Data Deletion
    // -----------------------------------------------------------------------

    async deleteCloudData(): Promise<void> {
      this.syncStatus = 'syncing'
      try {
        await supabaseHabitRepository.clearAll()
        this.habits = []
        this.completions = {}
        this.syncStatus = 'synced'
        this.syncError = null
      } catch (err) {
        this.syncStatus = 'error'
        this.syncError = (err as Error).message
        throw err
      }
    },

    // -----------------------------------------------------------------------
    // First-Login Migration
    // -----------------------------------------------------------------------

    async checkMigrationNeeded(force = false): Promise<void> {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated || !authStore.user) return

      const userId = authStore.user.id
      const dismissedKey = `migration_dismissed_${userId}`
      const postponedKey = `migration_postponed_${userId}`

      if (!force && typeof window !== 'undefined') {
        if (localStorage.getItem(dismissedKey)) return
        if (sessionStorage.getItem(postponedKey)) return
      }

      try {
        const localHabits = await localHabitRepository.getHabits()
        const realHabits = localHabits.filter((h) => !h.isDemo)
        this.hasLocalDeviceHabits = realHabits.length > 0

        if (realHabits.length > 0) {
          const localCompletions = await localHabitRepository.getCompletions()
          const realIds = new Set(realHabits.map((h) => h.id))
          let completionsCount = 0
          for (const [habitId, dates] of Object.entries(localCompletions)) {
            if (realIds.has(habitId) && Array.isArray(dates)) {
              completionsCount += dates.length
            }
          }

          this.localMigrationCandidate = {
            habits: realHabits,
            completionsCount
          }

          // Check if user already has cloud habits
          let cloudHabits: Habit[] = []
          try {
            cloudHabits = await supabaseHabitRepository.getHabits()
          } catch {
            // In unmocked tests, offline, or fallback scenario, check cache
            cloudHabits = (await supabaseHabitRepository.getCachedHabits()) || []
          }
          this.migrationHasCloudData = cloudHabits.length > 0

          // Detect matching habit names between local and cloud (where IDs differ)
          const conflicts: MigrationConflict[] = []
          for (const local of realHabits) {
            const matchingCloud = cloudHabits.find(
              (c) =>
                c.name.trim().toLowerCase() === local.name.trim().toLowerCase() && c.id !== local.id
            )
            if (matchingCloud) {
              conflicts.push({
                localHabit: local,
                cloudHabit: matchingCloud,
                resolution: 'separate' // Safe default: do not auto-merge
              })
            }
          }
          this.migrationConflicts = conflicts
          this.migrationPromptOpen = true
        } else {
          this.migrationPromptOpen = false
          this.localMigrationCandidate = null
          this.migrationConflicts = []
        }
      } catch {
        // Non-blocking if reading local fails
      }
    },

    async openMigrationModalManually(): Promise<void> {
      await this.checkMigrationNeeded(true)
    },

    async executeMigration(resolutions?: Record<string, 'merge' | 'separate'>): Promise<void> {
      if (!this.localMigrationCandidate) return

      this.migrationLoading = true
      try {
        const localCompletions = await localHabitRepository.getCompletions()

        // Build effective resolutions map
        const effectiveResolutions: Record<string, 'merge' | 'separate'> = {
          ...resolutions
        }
        for (const conflict of this.migrationConflicts) {
          if (!effectiveResolutions[conflict.localHabit.id]) {
            effectiveResolutions[conflict.localHabit.id] = conflict.resolution
          }
        }

        await supabaseHabitRepository.uploadMigrationData(
          this.localMigrationCandidate.habits,
          localCompletions,
          effectiveResolutions
        )

        // Clear local storage habits only after upload confirms successful
        await localHabitRepository.clearAll()
        this.hasLocalDeviceHabits = false

        const authStore = useAuthStore()
        if (authStore.user && typeof window !== 'undefined') {
          localStorage.setItem(`migration_dismissed_${authStore.user.id}`, 'true')
          sessionStorage.removeItem(`migration_postponed_${authStore.user.id}`)
        }

        this.migrationPromptOpen = false
        this.localMigrationCandidate = null
        this.migrationConflicts = []

        // Sync with newly migrated cloud data
        await this.syncFromCloud(supabaseHabitRepository)
      } catch (err) {
        this.syncStatus = 'error'
        this.syncError = (err as Error).message
        throw err
      } finally {
        this.migrationLoading = false
      }
    },

    async keepCloudData(): Promise<void> {
      const authStore = useAuthStore()
      if (authStore.user && typeof window !== 'undefined') {
        localStorage.setItem(`migration_dismissed_${authStore.user.id}`, 'true')
      }
      this.migrationPromptOpen = false
      this.localMigrationCandidate = null
      this.migrationConflicts = []

      // Immediately load existing cloud data
      await this.syncFromCloud(supabaseHabitRepository)
    },

    async decideLater(): Promise<void> {
      const authStore = useAuthStore()
      if (authStore.user && typeof window !== 'undefined') {
        sessionStorage.setItem(`migration_postponed_${authStore.user.id}`, 'true')
      }
      this.migrationPromptOpen = false
      this.localMigrationCandidate = null
      this.migrationConflicts = []

      // Immediately load existing cloud data for current session
      await this.syncFromCloud(supabaseHabitRepository)
    },

    async dismissMigration(startEmpty: boolean): Promise<void> {
      if (startEmpty) {
        await this.keepCloudData()
      } else {
        await this.decideLater()
      }
    },

    // Legacy compatibility method
    async persist(storage?: IStorageService): Promise<void> {
      const repo = resolveRepository(storage)
      if (repo instanceof LocalHabitRepository) {
        for (const habit of this.habits) {
          await repo.saveHabit(habit)
        }
        for (const [habitId, dates] of Object.entries(this.completions)) {
          await repo.setCompletions(habitId, dates)
        }
      }
    }
  }
})
