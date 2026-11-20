import { generateDemoData, type GeneratedDemo } from '@/utils/demoGenerator'

/**
 * Provides read-only in-memory demo data for visitor mode.
 * Contains no write operations and never persists to local storage or external servers.
 */
export function getDemoData(endDate?: Date): GeneratedDemo {
  return generateDemoData(endDate)
}
