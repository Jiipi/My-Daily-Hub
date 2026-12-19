import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import {
  LoginAccountSchema,
  SetupOwnerAccountSchema,
  UpdateAccountPasswordSchema,
  UpdateAccountProfileSchema
} from '../../shared/schemas';
import {
  clearCurrentSession,
  createSessionForUser,
  getAuthStatus,
  listUserSessions,
  revokeOtherSessions,
  revokeUserSession,
  setupInitialOwnerAndCreateSession,
  updateOwnerPassword,
  updateOwnerProfile,
  validateSessionCookie,
  verifyPasswordLoginAndCreateSession
} from '../auth/account-auth';
import {
  consumeMobileAuthTicket,
  createGoogleLoginAuthUrl,
  exchangeGoogleLoginCallback,
  issueMobileAuthTicket
} from '../auth/google-auth';
import { resolveClientOrigin } from '../domain/google-drive';

export const publicAuthRoutes = new Hono<{ Bindings: Env }>();
export const protectedAuthRoutes = new Hono<{ Bindings: Env }>();

publicAuthRoutes.get('/auth/status', async (c) => {
  const status = await getAuthStatus(c);
  return c.json(status);
});

const MobileExchangeSchema = v.object({
  ticket: v.pipe(v.string(), v.trim(), v.minLength(32), v.maxLength(128))
});

publicAuthRoutes.get('/auth/google/start', async (c) => {
  const mobile = c.req.query('mobile') === '1';
  const result = await createGoogleLoginAuthUrl(
    c.env,
    c.req.url,
    c.req.header('referer'),
    { mobileHandoff: mobile }
  );
  if (!result.ok) {
    if (mobile) {
      return c.redirect(
        `nhip://auth/callback?authError=${encodeURIComponent(result.errorCode)}`,
        302
      );
    }
    return c.redirect(
      `${result.clientOrigin}/?authError=${encodeURIComponent(result.errorCode)}`,
      302
    );
  }
  return c.redirect(result.authUrl, 302);
});

publicAuthRoutes.get('/auth/google/callback', async (c) => {
  const origin = resolveClientOrigin(c.env, c.req.url);
  const oauthError = c.req.query('error')?.trim();
  if (oauthError) {
    return c.redirect(`${origin}/?authError=oauth_denied`, 302);
  }

  const code = c.req.query('code')?.trim() ?? '';
  const state = c.req.query('state')?.trim() ?? '';
  if (!code || !state) {
    return c.redirect(`${origin}/?authError=oauth_state_invalid`, 302);
  }

  const exchanged = await exchangeGoogleLoginCallback(c.env, c.req.url, code, state);
  if (!exchanged.ok) {
    if (exchanged.mobileHandoff) {
      return c.redirect(
        `nhip://auth/callback?authError=${encodeURIComponent(exchanged.errorCode)}`,
        302
      );
    }
    return c.redirect(
      `${exchanged.clientOrigin}/?authError=${encodeURIComponent(exchanged.errorCode)}`,
      302
    );
  }

  if (exchanged.mobileHandoff) {
    const ticket = await issueMobileAuthTicket(c.env, exchanged.userId);
    return c.redirect(`nhip://auth/callback?ticket=${encodeURIComponent(ticket)}`, 302);
  }

  await createSessionForUser(c, exchanged.userId, 'google');
  return c.redirect(`${exchanged.clientOrigin}/`, 302);
});

publicAuthRoutes.post('/auth/mobile/exchange', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(MobileExchangeSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_MOBILE_TICKET', message: 'Mã xác thực không hợp lệ.' },
      400
    );
  }
  const userId = await consumeMobileAuthTicket(c.env, parsed.output.ticket);
  if (!userId) {
    return c.json(
      {
        error: 'INVALID_MOBILE_TICKET',
        message: 'Mã xác thực đã hết hạn hoặc đã được sử dụng.'
      },
      401
    );
  }
  const created = await createSessionForUser(c, userId, 'google');
  return c.json({ ok: true, user: created.user, sessionToken: created.rawToken });
});

publicAuthRoutes.post('/auth/mobile/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(LoginAccountSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_INPUT',
        message: 'Vui lòng nhập email hợp lệ và mật khẩu từ 6 ký tự trở lên.'
      },
      400
    );
  }

  const result = await verifyPasswordLoginAndCreateSession(
    c,
    parsed.output.email,
    parsed.output.password
  );
  if (!result.ok) {
    return c.json({ error: 'AUTH_FAILED', message: result.error }, result.status);
  }
  return c.json({ ok: true, user: result.user, sessionToken: result.rawToken });
});

publicAuthRoutes.post('/auth/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(LoginAccountSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_INPUT',
        message: 'Vui lòng nhập email hợp lệ và mật khẩu từ 6 ký tự trở lên.'
      },
      400
    );
  }

  const result = await verifyPasswordLoginAndCreateSession(
    c,
    parsed.output.email,
    parsed.output.password
  );
  if (!result.ok) {
    return c.json({ error: 'AUTH_FAILED', message: result.error }, result.status);
  }
  return c.json({ ok: true, user: result.user });
});

publicAuthRoutes.post('/auth/setup', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(SetupOwnerAccountSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_INPUT',
        message: 'Vui lòng nhập tên hiển thị, email hợp lệ và mật khẩu ít nhất 8 ký tự.'
      },
      400
    );
  }

  const result = await setupInitialOwnerAndCreateSession(c, parsed.output);
  if (!result.ok) {
    return c.json({ error: 'SETUP_FORBIDDEN', message: result.error }, result.status);
  }
  return c.json({ ok: true, user: result.user }, 201);
});

publicAuthRoutes.post('/auth/logout', async (c) => {
  await clearCurrentSession(c);
  return c.json({ ok: true });
});

// ─── Protected Account & Session Management Routes ──────────────────────────

protectedAuthRoutes.get('/auth/sessions', async (c) => {
  const session = await validateSessionCookie(c);
  if (!session) {
    return c.json({ error: 'UNAUTHORIZED' }, 401);
  }
  const sessions = await listUserSessions(c.env.DB, session.user.id, session.sessionId);
  return c.json({ sessions });
});

protectedAuthRoutes.delete('/auth/sessions/:id', async (c) => {
  const session = await validateSessionCookie(c);
  if (!session) {
    return c.json({ error: 'UNAUTHORIZED' }, 401);
  }
  const targetId = c.req.param('id')?.trim();
  if (!targetId) {
    return c.json({ error: 'INVALID_SESSION_ID' }, 400);
  }

  const revokedCurrent = targetId === session.sessionId;
  const { deleted } = await revokeUserSession(c.env.DB, session.user.id, targetId);
  if (!deleted) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy phiên đăng nhập này.' }, 404);
  }
  if (revokedCurrent) {
    await clearCurrentSession(c);
  }
  return c.json({ ok: true, revokedCurrent });
});

protectedAuthRoutes.post('/auth/sessions/revoke-others', async (c) => {
  const session = await validateSessionCookie(c);
  if (!session) {
    return c.json({ error: 'UNAUTHORIZED' }, 401);
  }
  const { revokedCount } = await revokeOtherSessions(
    c.env.DB,
    session.user.id,
    session.sessionId
  );
  return c.json({ ok: true, revokedCount });
});

protectedAuthRoutes.put('/auth/password', async (c) => {
  const session = await validateSessionCookie(c);
  if (!session) {
    return c.json({ error: 'UNAUTHORIZED' }, 401);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateAccountPasswordSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_INPUT',
        message: 'Mật khẩu mới cần ít nhất 8 ký tự.'
      },
      400
    );
  }
  const result = await updateOwnerPassword(c.env.DB, session.user.id, parsed.output);
  if (!result.ok) {
    return c.json({ error: 'PASSWORD_UPDATE_FAILED', message: result.error }, result.status);
  }
  return c.json({ ok: true, user: result.user });
});

protectedAuthRoutes.put('/auth/profile', async (c) => {
  const session = await validateSessionCookie(c);
  if (!session) {
    return c.json({ error: 'UNAUTHORIZED' }, 401);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateAccountProfileSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_INPUT', message: 'Tên hiển thị cần từ 1 đến 80 ký tự.' },
      400
    );
  }
  const result = await updateOwnerProfile(c.env.DB, session.user.id, parsed.output.displayName);
  if (!result.ok) {
    return c.json({ error: 'PROFILE_UPDATE_FAILED', message: result.error }, result.status);
  }
  return c.json({ ok: true, user: result.user });
});
