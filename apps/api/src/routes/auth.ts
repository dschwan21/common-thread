import type { FastifyInstance } from "fastify";
import {
  devLoginRequestSchema,
  magicLinkCallbackSchema,
  magicLinkRequestSchema,
  RepositoryError,
} from "@common-thread/schema";
import {
  clearSessionCookie,
  generateOpaqueToken,
  resolveActor,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  type ApiContext,
} from "../context.js";

const DEV_HANDLE_ALIASES: Record<string, string> = {
  maya: "mayachen",
  jordan: "jordanpatel",
  contributor: "jordanpatel",
  editor: "jordanpatel",
  elena: "elenavance",
  sam: "samrivera",
  reader: "samrivera",
};

export function registerAuthRoutes(app: FastifyInstance, ctx: ApiContext) {
  app.post("/v1/auth/magic-link", async (req, reply) => {
    const body = magicLinkRequestSchema.parse(req.body);
    const token = generateOpaqueToken(20);
    ctx.magicLinks.set(token, {
      token,
      email: body.email.toLowerCase(),
      redirectTo: body.redirect_to,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });

    const callbackUrl = `/v1/auth/callback?token=${token}`;
    await ctx.providers.email.sendMagicLink({
      email: body.email,
      url: callbackUrl,
      token,
    });

    const isProd = process.env.NODE_ENV === "production";
    return reply.status(200).send({
      ok: true,
      email: body.email.toLowerCase(),
      ...(isProd ? {} : { dev_token: token, callback_url: callbackUrl }),
    });
  });

  app.post("/v1/auth/callback", async (req, reply) => {
    const body = magicLinkCallbackSchema.parse(req.body);
    const record = ctx.magicLinks.get(body.token);
    if (!record || record.expiresAt < Date.now()) {
      throw new RepositoryError(
        "INVALID_TOKEN",
        "Magic link token is invalid or expired.",
        401
      );
    }
    ctx.magicLinks.delete(body.token);

    const user = ctx.repo.getUserByEmail(record.email);
    if (!user) {
      throw new RepositoryError(
        "USER_NOT_FOUND",
        `No user account found for ${record.email}.`,
        404
      );
    }

    const sessionToken = generateOpaqueToken(24);
    ctx.sessions.set(sessionToken, {
      token: sessionToken,
      userId: user.id,
      createdAt: new Date().toISOString(),
    });
    setSessionCookie(reply, sessionToken);

    const spaces = ctx.repo.listUserSpaces(user.id);
    return reply.send({ user, spaces, token: sessionToken });
  });

  app.post("/v1/auth/dev-login", async (req, reply) => {
    if (process.env.NODE_ENV === "production") {
      throw new RepositoryError(
        "FORBIDDEN",
        "Dev login is disabled in production.",
        403
      );
    }
    const body = devLoginRequestSchema.parse(req.body ?? {});
    let user = null;
    if (body.email) {
      user = ctx.repo.getUserByEmail(body.email);
    } else if (body.handle) {
      const normalized = body.handle.trim().toLowerCase();
      const resolvedHandle = DEV_HANDLE_ALIASES[normalized] ?? normalized;
      user = ctx.repo.getUserByHandle(resolvedHandle);
    } else {
      user = ctx.repo.getUserByHandle("mayachen");
    }

    if (!user) {
      throw new RepositoryError(
        "NOT_FOUND",
        "Seeded user not found for dev-login.",
        404
      );
    }

    const sessionToken = generateOpaqueToken(24);
    ctx.sessions.set(sessionToken, {
      token: sessionToken,
      userId: user.id,
      createdAt: new Date().toISOString(),
    });
    setSessionCookie(reply, sessionToken);

    const spaces = ctx.repo.listUserSpaces(user.id);
    return reply.send({ user, spaces, token: sessionToken });
  });

  app.post("/v1/auth/logout", async (req, reply) => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      ctx.sessions.delete(authHeader.slice(7).trim());
    }
    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (cookieToken) {
      ctx.sessions.delete(cookieToken);
    }
    clearSessionCookie(reply);
    return reply.send({ ok: true });
  });

  app.get("/v1/me", async (req, reply) => {
    const actor = resolveActor(ctx, req);
    if (!actor.userId) {
      throw new RepositoryError("UNAUTHORIZED", "Not authenticated.", 401);
    }
    const user = ctx.repo.getUserById(actor.userId);
    if (!user) {
      throw new RepositoryError("UNAUTHORIZED", "Session user not found.", 401);
    }
    const spaces = ctx.repo.listUserSpaces(user.id);
    return reply.send({ user, spaces });
  });
}
