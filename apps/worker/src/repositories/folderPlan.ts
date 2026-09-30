import type { Category } from '@wortschatz/shared'
import { nowIso, ulid } from '../lib/ids'
import type { BatchStatement, Db } from './db'
import * as t from './schema'
import { listCategories } from './categories'
import { listSections } from './sections'

/**
 * The folder tree an import asks for, resolved once before anything is written.
 * Categories and sections the file mentions are generated here as statements,
 * so the whole commit can run as a single D1 batch.
 */
export class FolderPlan {
  readonly statements: BatchStatement[] = []
  readonly categories = new Map<string, { id: string; color: string }>()
  readonly sections = new Map<string, string>()
  readonly sectionCategory = new Map<string, string>()
  createdCategories = 0
  createdSections = 0

  private categoryOrder: number
  private sectionOrder = new Map<string, number>()
  private readonly now = nowIso()

  private constructor(
    private readonly db: Db,
    private readonly userId: string,
    categories: Category[],
    sections: Awaited<ReturnType<typeof listSections>>,
  ) {
    this.categoryOrder = Math.max(0, ...categories.map((c) => c.sortOrder)) + 1
    for (const category of categories) {
      this.categories.set(category.name.toLowerCase(), { id: category.id, color: category.color })
    }
    for (const section of sections) {
      this.sections.set(this.sectionKey(section.categoryId, section.name), section.id)
      this.sectionCategory.set(section.id, section.categoryId)
      const current = this.sectionOrder.get(section.categoryId) ?? 0
      this.sectionOrder.set(section.categoryId, Math.max(current, section.sortOrder + 1))
    }
  }

  static async open(db: Db, userId: string): Promise<FolderPlan> {
    return new FolderPlan(
      db,
      userId,
      await listCategories(db, userId),
      await listSections(db, userId),
    )
  }

  private sectionKey(categoryId: string, name: string): string {
    return `${categoryId}|${name.trim().toLowerCase()}`
  }

  ensureCategory(name: string, color: string): string {
    const key = name.trim().toLowerCase()
    const known = this.categories.get(key)
    if (known) return known.id
    const id = ulid()
    const sortOrder = this.categoryOrder++
    this.categories.set(key, { id, color })
    this.sectionOrder.set(id, 1)
    this.statements.push(
      this.db.insert(t.categories).values({
        id,
        userId: this.userId,
        name,
        color,
        sortOrder,
        createdAt: this.now,
        updatedAt: this.now,
      }),
    )
    this.createdCategories += 1
    return id
  }

  ensureSection(categoryId: string, name: string): string {
    const key = this.sectionKey(categoryId, name)
    const known = this.sections.get(key)
    if (known) return known
    const id = ulid()
    const sortOrder = this.sectionOrder.get(categoryId) ?? 1
    this.sectionOrder.set(categoryId, sortOrder + 1)
    this.sections.set(key, id)
    this.sectionCategory.set(id, categoryId)
    this.statements.push(
      this.db.insert(t.sections).values({
        id,
        userId: this.userId,
        categoryId,
        name,
        sortOrder,
        createdAt: this.now,
        updatedAt: this.now,
      }),
    )
    this.createdSections += 1
    return id
  }
}
