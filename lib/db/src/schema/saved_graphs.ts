import { pgTable, text, serial, integer, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const savedGraphsTable = pgTable("saved_graphs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  graphName: text("graph_name").notNull(),
  graphData: jsonb("graph_data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertSavedGraphSchema = createInsertSchema(savedGraphsTable).omit({ id: true, createdAt: true });
export type InsertSavedGraph = z.infer<typeof insertSavedGraphSchema>;
export type SavedGraph = typeof savedGraphsTable.$inferSelect;
