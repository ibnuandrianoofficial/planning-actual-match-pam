import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import authConfig from "./auth.config";
import { prisma } from "./prisma";
import { loginSchema } from "./validators";
import { rateLimit } from "./ratelimit";

export const { handlers, auth: readSession, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const p = loginSchema.safeParse(raw);
        if (!p.success) return null;
        const email = p.data.email.toLowerCase();
        if (!rateLimit(`login:${email}`, 8, 60_000)) return null;
        const u = await prisma.user.findUnique({ where: { email } });
        if (!u?.approved || u.disabledAt || !(await bcrypt.compare(p.data.password, u.password))) return null;
        await prisma.activityLog.create({ data: { userId: u.id, action: "LOGIN" } });
        return { id: u.id, name: u.name, email: u.email, role: u.role, authVersion: u.authVersion };
      },
    }),
  ],
});

export async function auth() {
  const session = await readSession();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, role: true, approved: true, disabledAt: true, superAdmin: true, authVersion: true, department: true, nik: true, employeeNumber: true },
  });
  if (!user?.approved || user.disabledAt || user.authVersion !== session.user.authVersion) return null;
  return { ...session, user };
}
