<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useHabitStore } from '@/stores/habitStore'
import { useAuthStore } from '@/stores/authStore'
import {
  inspectLegacyData,
  exportLegacyDataAsJson,
  deleteLegacyData,
  type LegacyDataInspection
} from '@/services/storage/legacyDataService'

const router = useRouter()
const habitStore = useHabitStore()
const authStore = useAuthStore()

// ── legacy data state ──────────────────────────────────────────────────────
const legacyInfo = ref<LegacyDataInspection>({
  hasLegacyData: false,
  habitCount: 0,
  completionCount: 0,
  personalHabits: [],
  completions: {},
  hasOrphanedCompletions: false,
  rawHabits: []
})
const exportError = ref<string | null>(null)
const exportSuccess = ref(false)

function refreshLegacyData() {
  legacyInfo.value = inspectLegacyData()
}

onMounted(() => {
  refreshLegacyData()
})

function handleExportLegacy() {
  exportError.value = null
  exportSuccess.value = false
  const res = exportLegacyDataAsJson()
  if (res.success) {
    exportSuccess.value = true
    setTimeout(() => {
      exportSuccess.value = false
    }, 4000)
  } else {
    exportError.value = res.error || 'Failed to export legacy data.'
  }
}

// ── confirmation dialog state ──────────────────────────────────────────────
type DialogAction = 'deleteCloud' | 'deleteLegacy' | null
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
  if (pendingAction.value === 'deleteCloud') {
    try {
      await habitStore.deleteCloudData()
    } catch (err) {
      actionError.value = (err as Error).message || 'Failed to delete cloud data.'
      return
    }
  } else if (pendingAction.value === 'deleteLegacy') {
    const res = deleteLegacyData()
    if (!res.success) {
      actionError.value = res.error || 'Failed to delete legacy data.'
      return
    }
    refreshLegacyData()
  }
  pendingAction.value = null
}

async function handleSignOut() {
  await authStore.signOut()
  await habitStore.initStore()
  router.push('/today')
}

// ── derived state ──────────────────────────────────────────────────────────
const dialogTitle = computed(() => {
  if (pendingAction.value === 'deleteCloud') return 'Delete all cloud data?'
  if (pendingAction.value === 'deleteLegacy') return 'Delete legacy local data?'
  return ''
})

const dialogBody = computed(() => {
  if (pendingAction.value === 'deleteCloud') {
    return 'This will permanently delete all your habits and completion records from the cloud. Your account remains active, but all stored habits will be erased. This action cannot be undone.'
  }
  if (pendingAction.value === 'deleteLegacy') {
    return 'This will permanently remove the old local habits and completion records from this browser. This action cannot be undone. We recommend exporting a JSON backup before deleting.'
  }
  return ''
})

const confirmButtonText = computed(() => {
  if (pendingAction.value === 'deleteCloud') return 'Delete all data'
  if (pendingAction.value === 'deleteLegacy') return 'Delete local data'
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
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
          Visitor Demo Mode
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
      </div>

      <!-- Guest / Visitor Details -->
      <div v-else class="space-y-4">
        <p class="text-sm text-gray-600 dark:text-gray-300">
          You are exploring Habit Tracker in Visitor Demo Mode with sample data. Create a free
          account or sign in to track personal habits with cloud sync.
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

    <!-- Legacy Local Data Section (Only visible if legacy personal data exists on this browser) -->
    <section
      v-if="legacyInfo.hasLegacyData"
      data-testid="legacy-data-section"
      class="bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-6 space-y-4"
    >
      <div class="flex items-start justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <span class="text-lg">💾</span>
            <h2 class="text-base font-semibold text-gray-900 dark:text-white">
              Legacy Browser Data
            </h2>
          </div>
          <p class="mt-1 text-xs sm:text-sm text-gray-600 dark:text-gray-300">
            Personal data is now stored securely in the cloud. Found
            <strong>{{ legacyInfo.habitCount }} habit(s)</strong>
            <span v-if="legacyInfo.completionCount > 0">
              and <strong>{{ legacyInfo.completionCount }} completion record(s)</strong>
            </span>
            stored locally from a previous version of Habit Tracker. This data is not used by the
            application and can be exported as a JSON backup or removed.
          </p>
        </div>
      </div>

      <div
        v-if="exportError"
        role="alert"
        class="p-3 rounded-xl bg-red-100 dark:bg-red-950/60 text-xs text-red-700 dark:text-red-300"
      >
        {{ exportError }}
      </div>

      <div
        v-if="exportSuccess"
        role="status"
        class="p-3 rounded-xl bg-green-100 dark:bg-green-950/60 text-xs text-green-700 dark:text-green-300"
      >
        Legacy data downloaded successfully.
      </div>

      <div class="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors focus:outline-none focus:ring-2 focus:ring-amber-500"
          @click="handleExportLegacy"
        >
          <span>📥</span>
          Export JSON backup
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/40 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
          @click="requestAction('deleteLegacy')"
        >
          <span>🗑️</span>
          Delete legacy local data
        </button>
      </div>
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
              class="px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2 bg-red-600 text-white hover:bg-red-700 focus:ring-red-500"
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
