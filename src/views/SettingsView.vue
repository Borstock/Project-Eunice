<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useHabitStore } from '@/stores/habitStore'
import { useAuthStore } from '@/stores/authStore'
import { localHabitRepository } from '@/services/repository/LocalHabitRepository'

const router = useRouter()
const habitStore = useHabitStore()
const authStore = useAuthStore()

const localHabitsCount = ref(0)

onMounted(async () => {
  if (authStore.isAuthenticated) {
    try {
      const localHabits = await localHabitRepository.getHabits()
      localHabitsCount.value = localHabits.filter((h) => !h.isDemo).length
    } catch {
      localHabitsCount.value = 0
    }
  }
})

// ── confirmation dialog state ──────────────────────────────────────────────
type DialogAction = 'load' | 'remove' | 'deleteCloud' | null
const pendingAction = ref<DialogAction>(null)
const actionError = ref<string | null>(null)

function requestAction(action: DialogAction) {
  actionError.value = null
  pendingAction.value = action
}

function cancelAction() {
  pendingAction.value = null
  actionError.value = null
}

async function confirmAction() {
  actionError.value = null
  if (pendingAction.value === 'load') {
    habitStore.loadDemoData()
  } else if (pendingAction.value === 'remove') {
    habitStore.removeDemoData()
  } else if (pendingAction.value === 'deleteCloud') {
    try {
      await habitStore.deleteCloudData()
    } catch (err) {
      actionError.value = (err as Error).message || 'Failed to delete cloud data.'
      return
    }
  }
  pendingAction.value = null
}

async function handleSignOut() {
  await authStore.signOut()
  await habitStore.initStore()
  router.push('/today')
}

// ── derived state ──────────────────────────────────────────────────────────
const hasDemoData = computed(() => habitStore.hasDemoData())

const dialogTitle = computed(() => {
  if (pendingAction.value === 'load') return 'Load demo data?'
  if (pendingAction.value === 'remove') return 'Remove demo data?'
  if (pendingAction.value === 'deleteCloud') return 'Delete all cloud data?'
  return ''
})

const dialogBody = computed(() => {
  if (pendingAction.value === 'load') {
    return 'This will add 5 demo habits with 90 days of history. Your real habits are never touched.'
  }
  if (pendingAction.value === 'remove') {
    return 'This will permanently delete the 5 demo habits and their history. Your real habits are untouched.'
  }
  if (pendingAction.value === 'deleteCloud') {
    return 'This will permanently delete all your habits and completion records from the cloud. Your account remains active, but all stored habits will be erased. This action cannot be undone.'
  }
  return ''
})

const confirmButtonText = computed(() => {
  if (pendingAction.value === 'load') return 'Load'
  if (pendingAction.value === 'remove') return 'Remove'
  if (pendingAction.value === 'deleteCloud') return 'Delete all data'
  return 'Confirm'
})
</script>

<template>
  <div class="space-y-8">
    <div>
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">Settings</h1>
      <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
        Manage your Habit Tracker preferences.
      </p>
    </div>

    <!-- Account & Cloud Sync Section -->
    <section
      class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 space-y-4"
    >
      <div class="flex items-center justify-between">
        <h2 class="text-base font-semibold text-gray-900 dark:text-white">Account & Cloud Sync</h2>
        <span
          v-if="authStore.isAuthenticated"
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-300"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-green-500"></span>
          Cloud Sync Enabled
        </span>
        <span
          v-else
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
          Using local data only
        </span>
      </div>

      <!-- Authenticated Details -->
      <div v-if="authStore.isAuthenticated" class="space-y-4">
        <div>
          <p class="text-sm text-gray-600 dark:text-gray-300">
            Signed in as
            <strong class="font-semibold text-gray-900 dark:text-white">
              {{ authStore.userEmail }}
            </strong>
          </p>
          <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Your habits and history are stored securely in the cloud under your account.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            :disabled="authStore.loading"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors focus:outline-none focus:ring-2 focus:ring-gray-400 disabled:opacity-50"
            @click="handleSignOut"
          >
            <span>🚪</span>
            Log out
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors focus:outline-none focus:ring-2 focus:ring-red-400"
            @click="requestAction('deleteCloud')"
          >
            <span>🗑️</span>
            Delete all my cloud data
          </button>
        </div>

        <!-- Manual device migration trigger if local habits exist -->
        <div v-if="localHabitsCount > 0" class="pt-3 border-t border-gray-100 dark:border-gray-800">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm font-medium text-gray-900 dark:text-white">Local Device Habits</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Found {{ localHabitsCount }} unmigrated habit(s) on this browser.
              </p>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
              @click="habitStore.openMigrationModalManually"
            >
              <span>📲</span>
              Import device habits
            </button>
          </div>
        </div>
      </div>

      <!-- Guest Details -->
      <div v-else class="space-y-4">
        <p class="text-sm text-gray-600 dark:text-gray-300">
          You are currently tracking habits in guest mode. Your data is stored only in this
          browser's local storage.
        </p>

        <div class="flex flex-col sm:flex-row gap-3">
          <RouterLink
            to="/signup"
            class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 transition-colors shadow-sm"
          >
            <span>✨</span>
            Create free account
          </RouterLink>
          <RouterLink
            to="/login"
            class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 transition-colors"
          >
            Sign in
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- Demo Data Section -->
    <section
      class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 space-y-4"
    >
      <div>
        <h2 class="text-base font-semibold text-gray-900 dark:text-white">Demo data</h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Populate the app with 5 sample habits and 90 days of realistic history so you can explore
          the statistics without having to track habits for weeks.
        </p>
      </div>

      <div class="flex flex-col sm:flex-row gap-3">
        <!-- Load button — disabled when demo data already present -->
        <button
          :disabled="hasDemoData"
          class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
          :class="
            hasDemoData
              ? 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-600 cursor-not-allowed'
              : 'bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
          "
          @click="requestAction('load')"
        >
          <span>🗂️</span>
          Load demo data
        </button>

        <!-- Remove button — only shown when demo data exists -->
        <button
          v-if="hasDemoData"
          class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-red-500 bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/70"
          @click="requestAction('remove')"
        >
          <span>🗑️</span>
          Remove demo data
        </button>
      </div>

      <!-- Status indicator -->
      <p
        v-if="hasDemoData"
        class="text-xs text-indigo-600 dark:text-indigo-400 font-medium flex items-center gap-1"
      >
        <span>✅</span> Demo data is currently loaded.
      </p>
    </section>

    <!-- Confirmation Dialog -->
    <Teleport to="body">
      <div
        v-if="pendingAction !== null"
        class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="'dialog-title'"
      >
        <div
          class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xl max-w-md w-full p-6 space-y-4"
        >
          <h3 id="dialog-title" class="text-lg font-semibold text-gray-900 dark:text-white">
            {{ dialogTitle }}
          </h3>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            {{ dialogBody }}
          </p>

          <div
            v-if="actionError"
            role="alert"
            class="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300"
          >
            {{ actionError }}
          </div>

          <div class="flex justify-end gap-3 pt-2">
            <button
              class="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors focus:outline-none focus:ring-2 focus:ring-gray-400"
              @click="cancelAction"
            >
              Cancel
            </button>
            <button
              class="px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2"
              :class="
                pendingAction === 'load'
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700 focus:ring-indigo-500'
                  : 'bg-red-600 text-white hover:bg-red-700 focus:ring-red-500'
              "
              @click="confirmAction"
            >
              {{ confirmButtonText }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
