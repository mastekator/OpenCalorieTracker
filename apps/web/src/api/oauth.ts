import { z } from 'zod';
import {
  oauthClientInfoSchema,
  oauthGrantSchema,
  type OauthAuthorizeQuery,
} from '@oct/shared';
import { api } from './client';

/** The consent page's client name; the same checks as consent itself (ADR-0063 §1). */
export const getOauthClient = (q: OauthAuthorizeQuery) =>
  api(
    `/api/oauth/client?${new URLSearchParams(q as Record<string, string>)}`,
    oauthClientInfoSchema,
  );

/** Allow or deny; the answer is where to send the browser. */
export const sendConsent = (q: OauthAuthorizeQuery, approve: boolean) =>
  api('/api/oauth/consent', z.object({ redirect: z.string() }), {
    method: 'POST',
    body: { ...q, approve },
  });

export const listGrants = () =>
  api('/api/oauth/grants', z.array(oauthGrantSchema));

export const deleteGrant = (id: number) =>
  api(`/api/oauth/grants/${id}`, z.undefined(), { method: 'DELETE' });
