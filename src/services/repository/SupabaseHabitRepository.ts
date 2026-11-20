import type { Habit } from '@/models/habit'
import type { IHabitRepository } from './IHabitRepository'
import { getSupabase } from '@/services/supabase/client'

export class SupabaseHabitRepository implements IHabitRepository {
  private async getUserId(): Promise<string> {
    const supabase = getSupabase()
    const { data, error } = await supabase.auth.getUser()
    if (error || !data.user) {
      throw new Error('User is not authenticated with Supabase.')
    }
    return data.user.id
  }

  async getHabits(): Promise<Habit[]> {
    const supabase = getSupabase()
    const userId = await this.getUserId()

    const { data, error } = await supabase
      .from('habits')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })

    if (error) {
      throw new Error(`Failed to fetch habits from Supabase: ${error.message}`)
    }

    return (data || []).map((row) => ({
      id: row.id,
      name: row.name,
      emoji: row.emoji,
      color: row.color,
      archived: Boolean(row.archived),
      isDemo: Boolean(row.is_demo),
      createdAt: row.created_at
    }))
  }

  async saveHabit(habit: Habit): Promise<void> {
    const supabase = getSupabase()
    const userId = await this.getUserId()

    const { error } = await supabase.from('habits').upsert(
      {
        id: habit.id,
        user_id: userId,
        name: habit.name,
        emoji: habit.emoji,
        color: habit.color,
        archived: Boolean(habit.archived),
        is_demo: Boolean(habit.isDemo),
        created_at: habit.createdAt
      },
      { onConflict: 'id' }
    )

    if (error) {
      throw new Error(`Failed to save habit to Supabase: ${error.message}`)
    }
  }

  async updateHabit(
    id: string,
    updates: Partial<Pick<Habit, 'name' | 'emoji' | 'color' | 'archived'>>
  ): Promise<void> {
    const supabase = getSupabase()
    const userId = await this.getUserId()

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString()
    }
    if (updates.name !== undefined) patch.name = updates.name.trim()
    if (updates.emoji !== undefined) patch.emoji = updates.emoji
    if (updates.color !== undefined) patch.color = updates.color
    if (updates.archived !== undefined) patch.archived = updates.archived

    const { error } = await supabase.from('habits').update(patch).match({ id, user_id: userId })

    if (error) {
      throw new Error(`Failed to update habit in Supabase: ${error.message}`)
    }
  }

  async deleteHabit(id: string): Promise<void> {
    const supabase = getSupabase()
    const userId = await this.getUserId()

    const { error } = await supabase.from('habits').delete().match({ id, user_id: userId })

    if (error) {
      throw new Error(`Failed to delete habit from Supabase: ${error.message}`)
    }
  }

  async getCompletions(): Promise<Record<string, string[]>> {
    const supabase = getSupabase()
    const userId = await this.getUserId()

    const { data, error } = await supabase
      .from('completions')
      .select('habit_id, date')
      .eq('user_id', userId)

    if (error) {
      throw new Error(`Failed to fetch completions from Supabase: ${error.message}`)
    }

    const completions: Record<string, string[]> = {}
    for (const row of data || []) {
      if (!completions[row.habit_id]) {
        completions[row.habit_id] = []
      }
      completions[row.habit_id]!.push(row.date)
    }

    return completions
  }

  async toggleCompletion(habitId: string, date: string, completed: boolean): Promise<void> {
    const supabase = getSupabase()
    const userId = await this.getUserId()

    if (completed) {
      const { error } = await supabase.from('completions').upsert(
        {
          habit_id: habitId,
          user_id: userId,
          date,
          completed_at: new Date().toISOString()
        },
        { onConflict: 'habit_id,date' }
      )
      if (error) {
        throw new Error(`Failed to mark completion in Supabase: ${error.message}`)
      }
    } else {
      const { error } = await supabase
        .from('completions')
        .delete()
        .match({ habit_id: habitId, user_id: userId, date })

      if (error) {
        throw new Error(`Failed to delete completion in Supabase: ${error.message}`)
      }
    }
  }

  async setCompletions(habitId: string, dates: string[]): Promise<void> {
    const supabase = getSupabase()
    const userId = await this.getUserId()

    // Delete existing completions for this habit
    const { error: delError } = await supabase
      .from('completions')
      .delete()
      .match({ habit_id: habitId, user_id: userId })

    if (delError) {
      throw new Error(`Failed to reset completions in Supabase: ${delError.message}`)
    }

    if (dates.length > 0) {
      const rows = dates.map((date) => ({
        habit_id: habitId,
        user_id: userId,
        date,
        completed_at: new Date().toISOString()
      }))

      const { error: insError } = await supabase.from('completions').insert(rows)
      if (insError) {
        throw new Error(`Failed to insert completions in Supabase: ${insError.message}`)
      }
    }
  }

  async clearAll(): Promise<void> {
    const supabase = getSupabase()
    const userId = await this.getUserId()

    // Deleting habits cascades automatically to completions
    const { error } = await supabase.from('habits').delete().eq('user_id', userId)
    if (error) {
      throw new Error(`Failed to delete all cloud data: ${error.message}`)
    }
  }
}

export const supabaseHabitRepository = new SupabaseHabitRepository()
