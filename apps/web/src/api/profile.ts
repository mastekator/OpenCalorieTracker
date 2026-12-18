import { z } from 'zod';
import type { ProfileRequest, ProfileResponse } from '@oct/shared';
import type { Db } from '../data/db';
import { storeProfile } from '../data/sync';
import { api } from './client';

// Our own server: trust the shape, as data/sync.ts does.
const profileResponse = z.custom<ProfileResponse>();

/** PUT /api/profile, then the answer into the local copy. */
export const saveProfile = (db: Db, body: ProfileRequest) =>
  api('/api/profile', profileResponse, { method: 'PUT', body }).then((saved) =>
    storeProfile(db, saved),
  );
