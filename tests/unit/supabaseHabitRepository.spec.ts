import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SupabaseHabitRepository } from '@/services/repository/SupabaseHabitRepository'
import type { Habit } from '@/models/habit'

let lastResult: unknown = { data: null, error: null }

const mockSelect = vi.fn()
const mockInsert = vi.fn()
const mockUpsert = vi.fn()
const mockUpdate = vi.fn()
const mockDelete = vi.fn()
const mockEq = vi.fn()
const mockMatch = vi.fn()
const mockOrder = vi.fn()

const mockQueryBuilder = {
  select: (...args: unknown[]) => {
    lastResult = mockSelect(...args)
    return mockQueryBuilder
  },
  insert: (...args: unknown[]) => {
    lastResult = mockInsert(...args)
    return mockQueryBuilder
  },
  upsert: (...args: unknown[]) => {
    lastResult = mockUpsert(...args)
    return mockQueryBuilder
  },
  update: (...args: unknown[]) => {
    lastResult = mockUpdate(...args)
    return mockQueryBuilder
  },
  delete: (...args: unknown[]) => {
    lastResult = mockDelete(...args)
    return mockQueryBuilder
  },
  eq: (...args: unknown[]) => {
    lastResult = mockEq(...args)
    return mockQueryBuilder
  },
  match: (...args: unknown[]) => {
    lastResult = mockMatch(...args)
    return mockQueryBuilder
  },
  order: (...args: unknown[]) => {
    lastResult = mockOrder(...args)
    return mockQueryBuilder
  },
  then: (onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) => {
    return Promise.resolve(lastResult).then(onFulfilled, onRejected)
  }
}

const mockGetUser = vi.fn()

vi.mock('@/services/supabase/client', () => ({
  getSupabase: () => ({
    auth: {
      getUser: () => mockGetUser()
    },
    from: () => mockQueryBuilder
  })
}))

describe('SupabaseHabitRepository', () => {
  let repo: SupabaseHabitRepository

  beforeEach(() => {
    vi.clearAllMocks()
    lastResult = { data: null, error: null }
    mockSelect.mockReturnValue({ data: null, error: null })
    mockInsert.mockReturnValue({ data: null, error: null })
    mockUpsert.mockReturnValue({ data: null, error: null })
    mockUpdate.mockReturnValue({ data: null, error: null })
    mockDelete.mockReturnValue({ data: null, error: null })
    mockEq.mockReturnValue({ data: null, error: null })
    mockMatch.mockReturnValue({ data: null, error: null })
    mockOrder.mockReturnValue({ data: null, error: null })
    repo = new SupabaseHabitRepository()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null })
  })

  it('fetches habits for the authenticated user directly from Supabase', async () => {
    const dbHabits = [
      {
        id: 'h-1',
        name: 'Exercise',
        emoji: '💪',
        color: '#6366f1',
        archived: false,
        is_demo: false,
        created_at: '2026-01-01T00:00:00Z'
      }
    ]
    mockOrder.mockResolvedValueOnce({ data: dbHabits, error: null })

    const habits = await repo.getHabits()

    expect(habits).toHaveLength(1)
    expect(habits[0]?.name).toBe('Exercise')
    expect(mockEq).toHaveBeenCalledWith('user_id', 'user-123')
  })

  it('throws error when user is not authenticated', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') })

    await expect(repo.getHabits()).rejects.toThrow('User is not authenticated with Supabase.')
  })

  it('throws error when fetch habits fails', async () => {
    mockOrder.mockResolvedValueOnce({ data: null, error: { message: 'Database unreachable' } })

    await expect(repo.getHabits()).rejects.toThrow(
      'Failed to fetch habits from Supabase: Database unreachable'
    )
  })

  it('saves habit scoped to user_id', async () => {
    mockUpsert.mockResolvedValueOnce({ error: null })

    const habit: Habit = {
      id: 'h-2',
      name: 'Meditate',
      emoji: '🧘',
      color: '#10b981',
      createdAt: '2026-01-02T00:00:00Z'
    }

    await repo.saveHabit(habit)

    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'h-2',
        user_id: 'user-123',
        name: 'Meditate'
      }),
      { onConflict: 'id' }
    )
  })

  it('updates habit matching id and user_id', async () => {
    mockMatch.mockResolvedValueOnce({ error: null })

    await repo.updateHabit('h-1', { name: 'Run 5km' })

    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ name: 'Run 5km' }))
    expect(mockMatch).toHaveBeenCalledWith({ id: 'h-1', user_id: 'user-123' })
  })

  it('deletes habit matching id and user_id', async () => {
    mockMatch.mockResolvedValueOnce({ error: null })

    await repo.deleteHabit('h-1')

    expect(mockDelete).toHaveBeenCalled()
    expect(mockMatch).toHaveBeenCalledWith({ id: 'h-1', user_id: 'user-123' })
  })

  it('fetches completions directly from Supabase and aggregates them into dictionary', async () => {
    const dbCompletions = [
      { habit_id: 'h-1', date: '2026-01-01' },
      { habit_id: 'h-1', date: '2026-01-02' },
      { habit_id: 'h-2', date: '2026-01-01' }
    ]
    mockEq.mockResolvedValueOnce({ data: dbCompletions, error: null })

    const completions = await repo.getCompletions()

    expect(completions['h-1']).toEqual(['2026-01-01', '2026-01-02'])
    expect(completions['h-2']).toEqual(['2026-01-01'])
    expect(mockEq).toHaveBeenCalledWith('user_id', 'user-123')
  })

  it('toggles completion true (upsert) and false (delete)', async () => {
    mockUpsert.mockResolvedValueOnce({ error: null })
    await repo.toggleCompletion('h-1', '2026-01-03', true)
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        habit_id: 'h-1',
        user_id: 'user-123',
        date: '2026-01-03'
      }),
      { onConflict: 'habit_id,date' }
    )

    mockMatch.mockResolvedValueOnce({ error: null })
    await repo.toggleCompletion('h-1', '2026-01-03', false)
    expect(mockDelete).toHaveBeenCalled()
    expect(mockMatch).toHaveBeenCalledWith({
      habit_id: 'h-1',
      user_id: 'user-123',
      date: '2026-01-03'
    })
  })

  it('sets batch completions by deleting existing and inserting new ones', async () => {
    mockMatch.mockResolvedValueOnce({ error: null })
    mockInsert.mockResolvedValueOnce({ error: null })

    await repo.setCompletions('h-1', ['2026-01-01', '2026-01-02'])

    expect(mockDelete).toHaveBeenCalled()
    expect(mockMatch).toHaveBeenCalledWith({ habit_id: 'h-1', user_id: 'user-123' })
    expect(mockInsert).toHaveBeenCalledWith([
      expect.objectContaining({ habit_id: 'h-1', user_id: 'user-123', date: '2026-01-01' }),
      expect.objectContaining({ habit_id: 'h-1', user_id: 'user-123', date: '2026-01-02' })
    ])
  })

  it('clears all cloud data for the authenticated user', async () => {
    mockEq.mockResolvedValueOnce({ error: null })

    await repo.clearAll()

    expect(mockDelete).toHaveBeenCalled()
    expect(mockEq).toHaveBeenCalledWith('user_id', 'user-123')
  })
})
