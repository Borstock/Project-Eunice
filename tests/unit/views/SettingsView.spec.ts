import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import type { User } from '@supabase/supabase-js'
import SettingsView from '@/views/SettingsView.vue'
import { useHabitStore } from '@/stores/habitStore'
import { useAuthStore } from '@/stores/authStore'
import { STORAGE_PREFIX } from '@/config/env'
import * as legacyDataService from '@/services/storage/legacyDataService'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: { template: '<div />' } },
    { path: '/settings', component: { template: '<div />' } },
    { path: '/signup', component: { template: '<div />' } },
    { path: '/login', component: { template: '<div />' } },
    { path: '/today', component: { template: '<div />' } }
  ]
})

function mountSettings() {
  const div = document.createElement('div')
  document.body.appendChild(div)
  return mount(SettingsView, {
    attachTo: div,
    global: { plugins: [router] }
  })
}

describe('SettingsView.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('renders the Settings heading and account section in visitor mode', () => {
    const wrapper = mountSettings()
    expect(wrapper.text()).toContain('Settings')
    expect(wrapper.text()).toContain('Account & Cloud Sync')
    expect(wrapper.text()).toContain('Visitor Demo Mode')
    expect(wrapper.text()).toContain('Create free account')
    expect(wrapper.text()).toContain('Sign in')
    wrapper.unmount()
  })

  it('renders authenticated account details and log out button', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'u-1', email: 'user@example.com' } as unknown as User
    const signOutSpy = vi.spyOn(authStore, 'signOut').mockResolvedValueOnce({ success: true })

    const wrapper = mountSettings()
    expect(wrapper.text()).toContain('Cloud Sync Enabled')
    expect(wrapper.text()).toContain('user@example.com')

    const logoutBtn = wrapper.findAll('button').find((b) => b.text().includes('Log out'))
    expect(logoutBtn).toBeDefined()
    await logoutBtn?.trigger('click')

    expect(signOutSpy).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('confirms and deletes all cloud data when authenticated', async () => {
    const authStore = useAuthStore()
    authStore.user = { id: 'u-1', email: 'user@example.com' } as unknown as User
    const habitStore = useHabitStore()
    const deleteSpy = vi.spyOn(habitStore, 'deleteCloudData').mockResolvedValueOnce()

    const wrapper = mountSettings()
    const deleteBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Delete all my cloud data'))
    expect(deleteBtn).toBeDefined()
    await deleteBtn?.trigger('click')
    await wrapper.vm.$nextTick()

    expect(document.body.textContent).toContain('Delete all cloud data?')

    const confirmBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Delete all data'
    )
    confirmBtn?.click()
    await wrapper.vm.$nextTick()

    expect(deleteSpy).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does NOT render legacy data section when no legacy data exists', () => {
    const wrapper = mountSettings()
    expect(wrapper.find('[data-testid="legacy-data-section"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Legacy Browser Data')
    wrapper.unmount()
  })

  it('renders legacy data section when personal local habits exist', async () => {
    localStorage.setItem(
      `${STORAGE_PREFIX}habits`,
      JSON.stringify([
        { id: 'leg-1', name: 'Legacy Habit', emoji: '⭐', color: '#123456', isDemo: false }
      ])
    )
    localStorage.setItem(
      `${STORAGE_PREFIX}completions`,
      JSON.stringify({ 'leg-1': ['2026-01-01'] })
    )

    const wrapper = mountSettings()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="legacy-data-section"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Legacy Browser Data')
    expect(wrapper.text()).toContain('Found 1 habit(s)')
    expect(wrapper.text()).toContain('1 completion record(s)')
    wrapper.unmount()
  })

  it('triggers exportLegacyDataAsJson when Export JSON backup is clicked', async () => {
    localStorage.setItem(
      `${STORAGE_PREFIX}habits`,
      JSON.stringify([{ id: 'leg-1', name: 'Legacy Habit', isDemo: false }])
    )
    const exportSpy = vi.spyOn(legacyDataService, 'exportLegacyDataAsJson').mockReturnValueOnce({
      success: true
    })

    const wrapper = mountSettings()
    await wrapper.vm.$nextTick()

    const exportBtn = wrapper.findAll('button').find((b) => b.text().includes('Export JSON backup'))
    expect(exportBtn).toBeDefined()

    await exportBtn?.trigger('click')
    expect(exportSpy).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('confirms and deletes legacy data when confirmed', async () => {
    localStorage.setItem(
      `${STORAGE_PREFIX}habits`,
      JSON.stringify([{ id: 'leg-1', name: 'Legacy Habit', isDemo: false }])
    )
    const wrapper = mountSettings()
    await wrapper.vm.$nextTick()

    const deleteBtn = wrapper
      .findAll('button')
      .find((b) => b.text().includes('Delete legacy local data'))
    expect(deleteBtn).toBeDefined()

    await deleteBtn?.trigger('click')
    await wrapper.vm.$nextTick()

    expect(document.body.textContent).toContain('Delete legacy local data?')

    const confirmBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Delete local data'
    )
    confirmBtn?.click()
    await wrapper.vm.$nextTick()

    expect(localStorage.getItem(`${STORAGE_PREFIX}habits`)).toBeNull()
    expect(wrapper.find('[data-testid="legacy-data-section"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
