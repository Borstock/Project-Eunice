import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import type { User } from '@supabase/supabase-js'
import WeeklyView from '@/views/WeeklyView.vue'
import { useHabitStore } from '@/stores/habitStore'
import { useAuthStore } from '@/stores/authStore'
import { InMemoryStorageService } from '@/services/storage/InMemoryStorageService'

describe('WeeklyView.vue', () => {
  let storage: InMemoryStorageService

  beforeEach(() => {
    setActivePinia(createPinia())
    storage = new InMemoryStorageService()
  })

  it('renders visitor empty state when unauthenticated and no habits', () => {
    const wrapper = mount(WeeklyView, {
      global: {
        stubs: {
          RouterLink: {
            template: '<a><slot /></a>'
          }
        }
      }
    })
    expect(wrapper.text()).toContain('No habits to display')
    expect(wrapper.text()).toContain('Sign in to create habits')
    expect(wrapper.text()).toContain('Visitor Demo Mode')
  })

  it('renders authenticated empty state when authenticated and no habits', () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'user-1' } as unknown as User

    const wrapper = mount(WeeklyView, {
      global: {
        stubs: {
          RouterLink: {
            template: '<a><slot /></a>'
          }
        }
      }
    })
    expect(wrapper.text()).toContain('No habits to display')
    expect(wrapper.text()).toContain('Create Habits')
  })

  it('renders WeeklyMatrix component when habits exist', () => {
    const store = useHabitStore()
    store.createHabit({ name: 'Hydrate', emoji: '💧', color: '#06b6d4' }, storage)

    const wrapper = mount(WeeklyView, {
      global: {
        stubs: {
          RouterLink: {
            template: '<a><slot /></a>'
          },
          WeeklyMatrix: true
        }
      }
    })
    expect(wrapper.findComponent({ name: 'WeeklyMatrix' }).exists()).toBe(true)
  })
})
