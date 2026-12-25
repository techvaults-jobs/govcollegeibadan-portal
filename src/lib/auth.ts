import type { NextAuthOptions } from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import * as bcrypt from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { requestContext, writeAudit } from "@/lib/audit"

/**
 * The secret signs every session token. A weak or shared secret lets anyone who
 * guesses it mint a token for the bursar without a password, so production
 * refuses to boot on a missing or short one.
 */
function resolveAuthSecret() {
  const secret = process.env.NEXTAUTH_SECRET ?? ""
  if ((!secret || secret.length < 32) && process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("NEXTAUTH_SECRET is missing or too short. Set a random 32+ character secret (openssl rand -base64 32).")
  }
  return secret || "development-only-secret-not-for-production-use"
}

/** Five wrong passwords on one login in 15 minutes locks it for 15 minutes. */
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000
const MAX_FAILS_PER_LOGIN = 5
/** Generous: a whole staff room or cyber café signs in from one address. */
const MAX_FAILS_PER_ADDRESS = 60
export const LOCKED_OUT = "TooManyAttempts"
/** bcrypt of a random string, so an unknown login takes as long to refuse as a wrong password. */
const TIMING_DUMMY_HASH = "$2b$10$tjEEXjJCCx39ISSIBsCKFOpEV64Fhsf6wrKrPCESiMxttwlkhDfru"

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        identifier: { label: "Email or admission number", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const identifier = String(credentials?.identifier || "")
          .trim()
          .toLowerCase()
        const password = String(credentials?.password || "")
        if (!identifier || !password) throw new Error("Invalid credentials")

        const since = new Date(Date.now() - LOCKOUT_WINDOW_MS)
        const { ip } = await requestContext()
        const [loginFails, ipFails] = await Promise.all([
          prisma.auditLog.count({ where: { action: "LOGIN", success: false, entityId: identifier, createdAt: { gte: since } } }),
          ip
            ? prisma.auditLog.count({
                where: {
                  action: "LOGIN",
                  success: false,
                  ipAddress: ip,
                  createdAt: { gte: since },
                  NOT: { detail: { contains: "locked_out" } },
                },
              })
            : 0,
        ])
        if (loginFails >= MAX_FAILS_PER_LOGIN || ipFails >= MAX_FAILS_PER_ADDRESS) {
          await writeAudit({
            userId: null,
            action: "LOGIN",
            entityType: "User",
            entityId: identifier,
            detail: "locked_out",
            success: false,
          })
          throw new Error(LOCKED_OUT)
        }

        const user = await prisma.user.findFirst({
          where: { OR: [{ email: identifier }, { username: identifier }] },
        })
        const valid = user?.isActive
          ? await bcrypt.compare(password, user.password)
          : (await bcrypt.compare(password, TIMING_DUMMY_HASH)) && false

        if (!user || !user.isActive || !valid) {
          await writeAudit({
            userId: user?.id ?? null,
            action: "LOGIN",
            entityType: "User",
            entityId: identifier,
            detail: !user ? "unknown" : user.isActive ? "bad_password" : "deactivated",
            success: false,
          })
          throw new Error("Invalid credentials")
        }

        await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastLoginIp: ip } })
        await writeAudit({ userId: user.id, action: "LOGIN", entityType: "User", entityId: identifier })
        return { id: user.id, email: user.email, name: user.name, role: user.role }
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  events: {
    async signOut(message) {
      const id = "token" in message && typeof message.token?.id === "string" ? message.token.id : null
      if (id) await writeAudit({ userId: id, action: "LOGOUT", entityType: "User", entityId: id })
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.role = user.role
        token.iat = Math.floor(Date.now() / 1000)
      }
      return token
    },
    async session({ session, token }) {
      session.issuedAt = typeof token.iat === "number" ? token.iat : undefined
      if (session.user && token.id && token.role) {
        session.user.id = token.id
        session.user.role = token.role
      }
      return session
    },
  },
  secret: resolveAuthSecret(),
}
