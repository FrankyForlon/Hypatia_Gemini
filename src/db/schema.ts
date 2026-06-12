import { relations } from 'drizzle-orm';
import { pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdBy: text('created_by').notNull(), // points to users.uid
  createdAt: timestamp('created_at').defaultNow(),
  context: text('context').default('Medical Engineering'),
  targetLang: text('target_lang').default('es'),
  personaId: text('persona_id').default('carolina'),
});

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  sessionId: text('session_id').notNull().references(() => sessions.id),
  en: text('en'),
  ru: text('ru'),
  es: text('es'),
  fr: text('fr'),
  pt: text('pt'),
  zh: text('zh'),
  de: text('de'),
  ar: text('ar'),
  sv: text('sv'),
  sourceLang: text('source_lang').notNull(),
  userId: text('user_id').notNull(), // points to users.uid
  userName: text('user_name').notNull(),
  speaker: text('speaker').default('Speaker 1'),
  timestamp: timestamp('timestamp').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  messages: many(messages),
}));
