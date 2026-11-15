<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useHabitStore } from '@/stores/habitStore'

const habitStore = useHabitStore()
const migrationError = ref<string | null>(null)
const conflictResolutions = ref<Record<string, 'merge' | 'separate'>>({})

// Initialize resolutions for detected conflicts
watch(
  () => habitStore.migrationConflicts,
  (conflicts) => {
    const map: Record<string, 'merge' | 'separate'> = {}
    for (const c of conflicts) {
      map[c.localHabit.id] = c.resolution || 'separate'
    }
    conflictResolutions.value = map
  },
  { immediate: true }
)

async function handleUpload() {
  migrationError.value = null
  try {
    await habitStore.executeMigration(conflictResolutions.value)
  } catch (err) {
    migrationError.value = (err as Error).message || 'Failed to upload habits. Please try again.'
  }
}

async function handleKeepCloudData() {
  migrationError.value = null
  await habitStore.keepCloudData()
}

async function handleDecideLater() {
  migrationError.value = null
  await habitStore.decideLater()
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && habitStore.migrationPromptOpen) {
    handleDecideLater()
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown)
  }
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeyDown)
  }
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="habitStore.migrationPromptOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-title"
      @click.self="handleDecideLater"
    >
      <div
        class="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-6 animate-in fade-in zoom-in-95 duration-150 relative"
      >
        <!-- Close (×) button -->
        <button
          type="button"
          aria-label="Close dialog"
          class="absolute top-5 right-5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          @click="handleDecideLater"
        >
          <span class="text-xl leading-none">×</span>
        </button>

        <div class="flex items-start gap-4 pr-6">
          <div
            class="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-2xl flex-shrink-0"
          >
            <span>☁️</span>
          </div>
          <div>
            <h3 id="migration-title" class="text-xl font-bold text-gray-900 dark:text-white">
              {{
                habitStore.migrationHasCloudData
                  ? 'Import device habits to your account'
                  : 'Migrate your local habits'
              }}
            </h3>
            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {{
                habitStore.migrationHasCloudData
                  ? 'We found local habits stored on this device. You can import them into your existing cloud account or keep your cloud habits as is.'
                  : 'We found existing habits stored on this device. Would you like to upload them to your cloud account?'
              }}
            </p>
          </div>
        </div>

        <!-- Summary Badge Card -->
        <div
          v-if="habitStore.localMigrationCandidate"
          class="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200/80 dark:border-gray-700/50 space-y-2 text-sm text-gray-700 dark:text-gray-300"
        >
          <div class="flex justify-between items-center">
            <span class="font-medium">Local habits found:</span>
            <span class="font-bold text-indigo-600 dark:text-indigo-400">
              {{ habitStore.localMigrationCandidate.habits.length }}
            </span>
          </div>
          <div class="flex justify-between items-center">
            <span class="font-medium">Completion records:</span>
            <span class="font-bold text-indigo-600 dark:text-indigo-400">
              {{ habitStore.localMigrationCandidate.completionsCount }}
            </span>
          </div>
          <p class="pt-1 text-xs text-gray-500 dark:text-gray-400">
            🔒 Demo habits are automatically excluded. Local data is safely preserved until the
            upload succeeds.
          </p>
        </div>

        <!-- Duplicate Habit Conflicts Resolution (if any) -->
        <div
          v-if="habitStore.migrationConflicts.length > 0"
          class="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 space-y-3"
        >
          <div class="flex items-center gap-2">
            <span class="text-amber-600 dark:text-amber-400 text-sm font-semibold">
              ⚠️ Matching Habit Names Detected
            </span>
          </div>
          <p class="text-xs text-gray-600 dark:text-gray-300">
            The following habits share a name with existing cloud habits. Choose how you want to
            handle each:
          </p>

          <div class="space-y-2.5">
            <div
              v-for="conflict in habitStore.migrationConflicts"
              :key="conflict.localHabit.id"
              class="p-2.5 bg-white dark:bg-gray-900 rounded-xl border border-amber-200/50 dark:border-amber-900/50 text-xs space-y-2"
            >
              <div class="flex items-center justify-between font-medium">
                <span class="flex items-center gap-1.5 text-gray-900 dark:text-white">
                  <span>{{ conflict.localHabit.emoji }}</span>
                  <span>{{ conflict.localHabit.name }}</span>
                </span>
                <span class="text-[11px] text-gray-500 dark:text-gray-400">
                  Matches cloud habit
                </span>
              </div>
              <div class="flex items-center gap-3 pt-0.5">
                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    v-model="conflictResolutions[conflict.localHabit.id]"
                    type="radio"
                    :name="'conflict-' + conflict.localHabit.id"
                    value="separate"
                    class="text-indigo-600 focus:ring-indigo-500"
                  />
                  <span class="text-gray-700 dark:text-gray-300">Keep as separate habit</span>
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    v-model="conflictResolutions[conflict.localHabit.id]"
                    type="radio"
                    :name="'conflict-' + conflict.localHabit.id"
                    value="merge"
                    class="text-indigo-600 focus:ring-indigo-500"
                  />
                  <span class="text-gray-700 dark:text-gray-300">Merge completions</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <!-- Error alert -->
        <div
          v-if="migrationError"
          role="alert"
          class="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5"
        >
          <span class="text-base flex-shrink-0">⚠️</span>
          <p>{{ migrationError }}</p>
        </div>

        <!-- Action Buttons -->
        <div class="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            :disabled="habitStore.migrationLoading"
            class="order-1 sm:order-3 w-full sm:w-auto flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 transition-colors shadow-sm disabled:opacity-50"
            @click="handleUpload"
          >
            <span v-if="habitStore.migrationLoading" class="inline-block animate-spin">⏳</span>
            {{ habitStore.migrationLoading ? 'Importing...' : 'Import Local Habits' }}
          </button>
          <button
            type="button"
            :disabled="habitStore.migrationLoading"
            class="order-2 w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
            @click="handleKeepCloudData"
          >
            Keep Cloud Data
          </button>
          <button
            type="button"
            :disabled="habitStore.migrationLoading"
            class="order-3 sm:order-1 w-full sm:w-auto inline-flex items-center justify-center px-3 py-2.5 rounded-xl text-sm font-medium text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors disabled:opacity-50"
            @click="handleDecideLater"
          >
            Decide Later
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
