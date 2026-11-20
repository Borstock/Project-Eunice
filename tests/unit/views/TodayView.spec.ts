import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import type { User } from '@supabase/supabase-js'
import TodayView from '@/views/TodayView.vue'
import { useHabitStore } from '@/stores/habitStore'
import { useAuthStore } from '@/stores/authStore'
import { InMemoryStorageService } from '@/services/storage/InMemoryStorageService'
import { getTodayDateString } from '@/utils/date'

describe('TodayView.vue', () => {
  let storage: InMemoryStorageService

  beforeEach(() => {
    setActivePinia(createPinia())
    storage = new InMemoryStorageService()
  })

  it('renders visitor empty state when unauthenticated and no habits', () => {
    const wrapper = mount(TodayView, {
      global: {
        stubs: {
          RouterLink: {
            template: '<a><slot /></a>'
          }
        }
      }
    })
    expect(wrapper.text()).toContain('Start Your First Habit')
    expect(wrapper.text()).toContain('Sign in to add habits')
    expect(wrapper.text()).toContain('Visitor Demo Mode')
  })

  it('renders empty state with add button when authenticated', () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-1' } as unknown as User

    const wrapper = mount(TodayView, {
      global: {
        stubs: {
          RouterLink: {
            template: '<a><slot /></a>'
          }
        }
      }
    })
    expect(wrapper.text()).toContain('Start Your First Habit')
    expect(wrapper.text()).toContain('+ Add First Habit')
  })

  it('renders habits list with progress when habits exist', () => {
    const store = useHabitStore()
    store.createHabit({ name: 'Workout', emoji: '🏋️', color: '#ef4444' }, storage)

    const wrapper = mount(TodayView, {
      global: {
        stubs: {
          RouterLink: {
            template: '<a><slot /></a>'
          }
        }
      }
    })
    expect(wrapper.text()).toContain('Workout')
    expect(wrapper.text()).toContain('0 of 1 habits completed')
    expect(wrapper.text()).toContain('0%')
  })

  it('shows celebration message when all habits are completed', () => {
    const store = useHabitStore()
    const habit = store.createHabit({ name: 'Meditation', emoji: '🧘', color: '#10b981' }, storage)
    store.toggleCompletion(habit.id, getTodayDateString(), storage)

    const wrapper = mount(TodayView, {
      global: {
        stubs: {
          RouterLink: {
            template: '<a><slot /></a>'
          }
        }
      }
    })
    expect(wrapper.text()).toContain('All habits completed today!')
    expect(wrapper.text()).toContain('100%')
  })
})
