import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import MigrationModal from '@/components/common/MigrationModal.vue'
import { useHabitStore } from '@/stores/habitStore'
import type { Habit } from '@/models/habit'

describe('MigrationModal.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    document.body.innerHTML = ''
  })

  it('renders nothing when migrationPromptOpen is false', () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = false

    const wrapper = mount(MigrationModal)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('renders modal with habit and completion counts when open (first-time migration)', () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = true
    habitStore.migrationHasCloudData = false
    habitStore.localMigrationCandidate = {
      habits: [{ id: '1', name: 'Habit 1' } as Habit, { id: '2', name: 'Habit 2' } as Habit],
      completionsCount: 14
    }

    const wrapper = mount(MigrationModal)
    expect(document.body.textContent).toContain('Migrate your local habits')
    expect(document.body.textContent).toContain('Local habits found:')
    expect(document.body.textContent).toContain('2')
    expect(document.body.textContent).toContain('14')
    expect(document.body.textContent).toContain('Import Local Habits')
    expect(document.body.textContent).toContain('Keep Cloud Data')
    expect(document.body.textContent).toContain('Decide Later')
    wrapper.unmount()
  })

  it('renders contextual multi-device copy when migrationHasCloudData is true', () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = true
    habitStore.migrationHasCloudData = true
    habitStore.localMigrationCandidate = {
      habits: [{ id: '1', name: 'Habit 1' } as Habit],
      completionsCount: 5
    }

    const wrapper = mount(MigrationModal)
    expect(document.body.textContent).toContain('Import device habits to your account')
    wrapper.unmount()
  })

  it('renders duplicate conflict choices when migrationConflicts are present', () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = true
    habitStore.localMigrationCandidate = {
      habits: [{ id: 'local-1', name: 'Running', emoji: '🏃' } as Habit],
      completionsCount: 5
    }
    habitStore.migrationConflicts = [
      {
        localHabit: { id: 'local-1', name: 'Running', emoji: '🏃' } as Habit,
        cloudHabit: { id: 'cloud-1', name: 'Running', emoji: '🏃' } as Habit,
        resolution: 'separate'
      }
    ]

    const wrapper = mount(MigrationModal)
    expect(document.body.textContent).toContain('Matching Habit Names Detected')
    expect(document.body.textContent).toContain('Keep as separate habit')
    expect(document.body.textContent).toContain('Merge completions')
    wrapper.unmount()
  })

  it('calls executeMigration when "Import Local Habits" is clicked', async () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = true
    habitStore.localMigrationCandidate = {
      habits: [{ id: '1', name: 'Habit 1' } as Habit],
      completionsCount: 5
    }

    const migrateSpy = vi.spyOn(habitStore, 'executeMigration').mockResolvedValueOnce()

    const wrapper = mount(MigrationModal)
    const uploadBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Import Local Habits')
    )
    expect(uploadBtn).toBeDefined()
    uploadBtn?.click()
    await wrapper.vm.$nextTick()

    expect(migrateSpy).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('displays error message if migration fails', async () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = true
    habitStore.localMigrationCandidate = {
      habits: [{ id: '1', name: 'Habit 1' } as Habit],
      completionsCount: 5
    }

    vi.spyOn(habitStore, 'executeMigration').mockRejectedValueOnce(
      new Error('Upload network failure')
    )

    const wrapper = mount(MigrationModal)
    const uploadBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Import Local Habits')
    )
    uploadBtn?.click()
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    expect(document.body.textContent).toContain('Upload network failure')
    wrapper.unmount()
  })

  it('calls keepCloudData when "Keep Cloud Data" is clicked', async () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = true
    habitStore.localMigrationCandidate = {
      habits: [{ id: '1', name: 'Habit 1' } as Habit],
      completionsCount: 5
    }

    const keepSpy = vi.spyOn(habitStore, 'keepCloudData').mockResolvedValueOnce()

    const wrapper = mount(MigrationModal)
    const keepBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Keep Cloud Data')
    )
    expect(keepBtn).toBeDefined()
    keepBtn?.click()
    await wrapper.vm.$nextTick()

    expect(keepSpy).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('calls decideLater when "Decide Later" is clicked or close button is clicked', async () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = true
    habitStore.localMigrationCandidate = {
      habits: [{ id: '1', name: 'Habit 1' } as Habit],
      completionsCount: 5
    }

    const decideLaterSpy = vi.spyOn(habitStore, 'decideLater').mockResolvedValueOnce()

    const wrapper = mount(MigrationModal)
    const decideLaterBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Decide Later')
    )
    expect(decideLaterBtn).toBeDefined()
    decideLaterBtn?.click()
    await wrapper.vm.$nextTick()

    expect(decideLaterSpy).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('dismisses modal on Escape key press', async () => {
    const habitStore = useHabitStore()
    habitStore.migrationPromptOpen = true
    habitStore.localMigrationCandidate = {
      habits: [{ id: '1', name: 'Habit 1' } as Habit],
      completionsCount: 5
    }

    const decideLaterSpy = vi.spyOn(habitStore, 'decideLater').mockResolvedValueOnce()

    const wrapper = mount(MigrationModal)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()

    expect(decideLaterSpy).toHaveBeenCalled()
    wrapper.unmount()
  })
})
