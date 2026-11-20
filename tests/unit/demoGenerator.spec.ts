import { describe, it, expect } from 'vitest'
import { generateDemoData, DEMO_HABITS } from '@/utils/demoGenerator'
import { getDemoData } from '@/services/demo/demoDataProvider'
import { formatDateToIso } from '@/utils/date'

// Fixed anchor date for determinism — always the same regardless of when the tests run
const ANCHOR = new Date(2024, 0, 1) // 2024-01-01 (month is 0-indexed)

/** Returns YYYY-MM-DD for a Date using local time (matches the generator). */
function toLocal(d: Date): string {
  return formatDateToIso(d)
}

// ── Generator tests ──────────────────────────────────────────────────────────

describe('generateDemoData', () => {
  it('is deterministic — same output for same anchor date', () => {
    const a = generateDemoData(ANCHOR)
    const b = generateDemoData(ANCHOR)
    expect(a.habits).toEqual(b.habits)
    expect(a.completions).toEqual(b.completions)
  })

  it('produces exactly 5 habits all flagged isDemo', () => {
    const { habits } = generateDemoData(ANCHOR)
    expect(habits).toHaveLength(5)
    for (const h of habits) {
      expect(h.isDemo).toBe(true)
    }
  })

  it('produces at most 90 completion dates per habit, all non-empty', () => {
    const { completions } = generateDemoData(ANCHOR)
    for (const dh of DEMO_HABITS) {
      const days = completions[dh.id] ?? []
      expect(days.length).toBeLessThanOrEqual(90)
      expect(days.length).toBeGreaterThan(0)
    }
  })

  it('all completion dates are within the 90-day window (local time)', () => {
    const { completions } = generateDemoData(ANCHOR)

    const startDate = new Date(ANCHOR)
    startDate.setDate(ANCHOR.getDate() - 89)
    const startStr = toLocal(startDate)
    const endStr = toLocal(ANCHOR)

    for (const dh of DEMO_HABITS) {
      for (const d of completions[dh.id] ?? []) {
        expect(d >= startStr).toBe(true)
        expect(d <= endStr).toBe(true)
      }
    }
  })

  it('the "perfect" habit has ≥ 85 % completion rate', () => {
    const { completions } = generateDemoData(ANCHOR)
    const days = completions['demo-1'] ?? []
    expect(days.length / 90).toBeGreaterThanOrEqual(0.85)
  })

  it('the "fading" habit has lower completion in the second half than first', () => {
    const { completions } = generateDemoData(ANCHOR)
    const days = completions['demo-2'] ?? []

    // Build the full 90-day array in local time
    const dates: string[] = []
    for (let i = 89; i >= 0; i--) {
      const d = new Date(ANCHOR)
      d.setDate(ANCHOR.getDate() - i)
      dates.push(toLocal(d))
    }
    const daySet = new Set(days)
    const firstHalf = dates.slice(0, 45).filter((d) => daySet.has(d)).length
    const secondHalf = dates.slice(45).filter((d) => daySet.has(d)).length

    expect(firstHalf).toBeGreaterThan(secondHalf)
  })

  it('the "weekdays" habit has a clearly lower weekend completion rate', () => {
    const { completions } = generateDemoData(ANCHOR)
    const daySet = new Set(completions['demo-3'] ?? [])

    let weekdayCompleted = 0,
      weekdayTotal = 0
    let weekendCompleted = 0,
      weekendTotal = 0

    for (let i = 89; i >= 0; i--) {
      const d = new Date(ANCHOR)
      d.setDate(ANCHOR.getDate() - i)
      const str = toLocal(d)
      const dow = d.getDay() // 0=Sun, 6=Sat
      const isWeekend = dow === 0 || dow === 6
      if (isWeekend) {
        weekendTotal++
        if (daySet.has(str)) weekendCompleted++
      } else {
        weekdayTotal++
        if (daySet.has(str)) weekdayCompleted++
      }
    }

    const weekdayRate = weekdayCompleted / weekdayTotal
    const weekendRate = weekendCompleted / weekendTotal
    // Weekday rate must be clearly higher — allow looser margin given sample size
    expect(weekdayRate).toBeGreaterThan(weekendRate)
    // Additionally verify weekend rate is below 30 %
    expect(weekendRate).toBeLessThan(0.3)
  })

  it('the "improving" habit has higher completion in the second half', () => {
    const { completions } = generateDemoData(ANCHOR)
    const days = completions['demo-5'] ?? []

    const dates: string[] = []
    for (let i = 89; i >= 0; i--) {
      const d = new Date(ANCHOR)
      d.setDate(ANCHOR.getDate() - i)
      dates.push(toLocal(d))
    }
    const daySet = new Set(days)
    const firstHalf = dates.slice(0, 45).filter((d) => daySet.has(d)).length
    const secondHalf = dates.slice(45).filter((d) => daySet.has(d)).length

    expect(secondHalf).toBeGreaterThan(firstHalf)
  })

  it('the "irregular" habit has ~50 % completion rate (25–75 % range)', () => {
    const { completions } = generateDemoData(ANCHOR)
    const rate = (completions['demo-4'] ?? []).length / 90
    expect(rate).toBeGreaterThan(0.25)
    expect(rate).toBeLessThan(0.75)
  })
})

// ── Demo Provider tests ──────────────────────────────────────────────────────

describe('demoDataProvider', () => {
  it('returns 5 demo habits flagged isDemo', () => {
    const demo = getDemoData()
    expect(demo.habits).toHaveLength(5)
    expect(demo.habits.every((h) => h.isDemo)).toBe(true)
  })

  it('provides completions for each demo habit', () => {
    const demo = getDemoData()
    for (const h of demo.habits) {
      expect(demo.completions[h.id]).toBeDefined()
      expect(demo.completions[h.id]!.length).toBeGreaterThan(0)
    }
  })
})
