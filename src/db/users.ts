import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { categories, userSettings, users } from './schema.ts';

export const DEFAULT_CATEGORIES: Array<{ name: string; color: string }> = [
  { name: 'College & Academics', color: '#4F46E5' },
  { name: 'GATE Preparation', color: '#7C3AED' },
  { name: 'Programming & Development', color: '#0284C7' },
  { name: 'Personal Work', color: '#0D9488' },
  { name: 'Projects', color: '#D97706' },
  { name: 'Health & Fitness', color: '#16A34A' },
  { name: 'Reading & Learning', color: '#EA580C' },
  { name: 'Other', color: '#64748B' },
];

export async function ensureUserDefaults(userId: number): Promise<void> {
  try {
    await db
      .insert(userSettings)
      .values({ userId })
      .onConflictDoNothing({ target: userSettings.userId });

    const existingCats = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.userId, userId))
      .limit(1);

    if (existingCats.length === 0) {
      await db
        .insert(categories)
        .values(
          DEFAULT_CATEGORIES.map((cat) => ({
            userId,
            name: cat.name,
            color: cat.color,
            isDefault: true,
          })),
        )
        .onConflictDoNothing();
    }
  } catch (error) {
    console.error('Failed to ensure user defaults:', error);
    throw new Error('Failed to initialize user workspace.', { cause: error });
  }
}

export async function upsertFirebaseUser(
  uid: string,
  email: string,
  name?: string | null,
  avatarUrl?: string | null,
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const displayName = (name && name.trim()) || normalizedEmail.split('@')[0] || 'TaskFlow User';

    // Check if an account with the same email already exists (e.g. registered via email/password)
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    let userRecord;
    if (existingByEmail.length > 0 && existingByEmail[0].uid !== uid) {
      const updated = await db
        .update(users)
        .set({
          uid,
          avatarUrl: avatarUrl || existingByEmail[0].avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      userRecord = updated[0];
    } else {
      const inserted = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          name: displayName,
          avatarUrl: avatarUrl ?? null,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: normalizedEmail,
            avatarUrl: avatarUrl ?? undefined,
            updatedAt: new Date(),
          },
        })
        .returning();
      userRecord = inserted[0];
    }

    await ensureUserDefaults(userRecord.id);
    return userRecord;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserById(userId: number) {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getUserById failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
