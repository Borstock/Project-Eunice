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
import { getDemoData } from '@/services/demo/demoDataProvider'
import { generateUUID } from '@/utils/uuid'

export type SyncStatus = 'synced' | 'syncing' | 'error'

export interface HabitStoreState {
  habits: Habit[]
  completions: Record<string, string[]> // habitId -> string[] of YYYY-MM-DD
  selectedDate: string
  syncStatus: SyncStatus
  syncError: string | null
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
    syncError: null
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

      if (!authStore.isAuthenticated && !repoOrStorage) {
        // Visitor mode: in-memory demo data only, zero persistence
        this.habits = []
        this.completions = {}
        const demo = getDemoData()
        this.habits = demo.habits
        this.completions = demo.completions
        this.syncStatus = 'synced'
        this.syncError = null
        return
      }

      // Authenticated mode (or test environment with explicit repoOrStorage)
      this.habits = []
      this.completions = {}
      this.syncStatus = 'syncing'
      this.syncError = null

      const repo = resolveRepository(repoOrStorage, authStore)
      if (repo instanceof SupabaseHabitRepository) {
        await this.syncFromCloud(repo)
      } else {
        try {
          this.habits = await repo.getHabits()
          this.completions = await repo.getCompletions()
          this.syncStatus = 'synced'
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

        this.habits = cloudHabits
        this.completions = cloudCompletions
        this.syncStatus = 'synced'
      } catch (err) {
        this.syncStatus = 'error'
        this.syncError = (err as Error).message
      }
    },

    async retrySync(): Promise<void> {
      await this.initStore()
    },

    createHabit(
      habitData: { name: string; emoji: string; color: string },
      repoOrStorage?: IHabitRepository | IStorageService
    ): Habit {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated && !repoOrStorage) {
        this.syncStatus = 'error'
        this.syncError = 'Authentication required to create habits.'
        throw new Error('Authentication required to create habits.')
      }

      const repo = resolveRepository(repoOrStorage)
      const newHabit: Habit = {
        id: generateUUID(),
        name: habitData.name.trim(),
        emoji: habitData.emoji,
        color: habitData.color,
        createdAt: new Date().toISOString()
      }

      // Optimistic in-memory update
      this.habits.push(newHabit)
      this.syncStatus = 'syncing'

      repo
        .saveHabit(newHabit)
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          // Revert optimistic addition on failure
          this.habits = this.habits.filter((h) => h.id !== newHabit.id)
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
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated && !repoOrStorage) {
        this.syncStatus = 'error'
        this.syncError = 'Authentication required to update habits.'
        throw new Error('Authentication required to update habits.')
      }

      const repo = resolveRepository(repoOrStorage)
      const index = this.habits.findIndex((h) => h.id === id)
      if (index === -1) return

      const previousHabit = { ...this.habits[index]! }

      // Optimistic in-memory update
      this.habits[index] = {
        ...previousHabit,
        ...updates,
        name: updates.name !== undefined ? updates.name.trim() : previousHabit.name
      }
      this.syncStatus = 'syncing'

      repo
        .updateHabit(id, updates)
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          // Revert optimistic change on failure
          if (this.habits[index]) {
            this.habits[index] = previousHabit
          }
          this.syncStatus = 'error'
          this.syncError = err.message
        })
    },

    deleteHabit(id: string, repoOrStorage?: IHabitRepository | IStorageService): void {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated && !repoOrStorage) {
        this.syncStatus = 'error'
        this.syncError = 'Authentication required to delete habits.'
        throw new Error('Authentication required to delete habits.')
      }

      const repo = resolveRepository(repoOrStorage)
      const previousHabits = [...this.habits]
      const previousCompletions = this.completions[id] ? [...this.completions[id]!] : undefined

      // Optimistic in-memory deletion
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
          // Revert optimistic deletion on failure
          this.habits = previousHabits
          if (previousCompletions) {
            this.completions[id] = previousCompletions
          }
          this.syncStatus = 'error'
          this.syncError = err.message
        })
    },

    toggleCompletion(
      habitId: string,
      date: string,
      repoOrStorage?: IHabitRepository | IStorageService
    ): boolean {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated && !repoOrStorage) {
        this.syncStatus = 'error'
        this.syncError = 'Authentication required to complete habits.'
        throw new Error('Authentication required to complete habits.')
      }

      const repo = resolveRepository(repoOrStorage)
      const habitCompletions = this.completions[habitId] || []
      const index = habitCompletions.indexOf(date)
      const isCurrentlyCompleted = index >= 0
      const newStatus = !isCurrentlyCompleted

      // Optimistic in-memory toggle
      if (newStatus) {
        this.completions[habitId] = [...habitCompletions, date]
      } else {
        this.completions[habitId] = habitCompletions.filter((d) => d !== date)
      }
      this.syncStatus = 'syncing'

      repo
        .toggleCompletion(habitId, date, newStatus)
        .then(() => {
          this.syncStatus = 'synced'
          this.syncError = null
        })
        .catch((err: Error) => {
          // Revert optimistic toggle on failure
          this.completions[habitId] = habitCompletions
          this.syncStatus = 'error'
          this.syncError = err.message
        })

      return newStatus
    },

    isCompletedOnDate(habitId: string, date: string): boolean {
      const list = this.completions[habitId] || []
      return list.includes(date)
    },

    setSelectedDate(date: string): void {
      this.selectedDate = date
    },

    getStreak(habitId: string, referenceDate: string = getTodayDateString()): number {
      const list = this.completions[habitId] || []
      return calculateCurrentStreak(list, referenceDate)
    },

    // -----------------------------------------------------------------------
    // Account Cloud Data Deletion
    // -----------------------------------------------------------------------

    async deleteCloudData(): Promise<void> {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated) {
        this.syncStatus = 'error'
        this.syncError = 'Authentication required to delete cloud data.'
        throw new Error('Authentication required to delete cloud data.')
      }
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
    }
  }
})
