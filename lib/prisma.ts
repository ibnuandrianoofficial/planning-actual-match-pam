import { PrismaClient } from "@prisma/client";
const g = globalThis as unknown as { prisma?: PrismaClient };
const datasourceUrl = process.env.DATABASE_URL ?? process.env.NETLIFY_DB_URL;
export const prisma = g.prisma ?? new PrismaClient({ datasourceUrl });
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
