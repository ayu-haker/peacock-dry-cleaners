import axios from 'axios';

export const api = axios.create({
  // Production is same-origin (the API serves this build), so `/api` needs no
  // env var. Dev points at the separate Vite/Express ports via .env.development.
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  withCredentials: true,
});

/**
 * Global 401 -> login redirect (AGENTS.md §11). Session cookie is httpOnly,
 * so the only signal we get that it expired/was revoked is a 401 response.
 *
 * Two exceptions, so we don't bounce a legitimately-logged-out visitor:
 *  - public pages (/login, /bill/:id): the customer bill link has no session.
 *  - the /auth/profile|/me probe: a 401 there just means "not logged in", which
 *    AuthContext handles (and ProtectedRoute redirects if a staff page needs it).
 */
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url ?? '';
    const path = window.location.pathname;
    const onPublicPage = path === '/login' || path.startsWith('/bill/');
    const isAuthProbe = url.includes('/auth/profile') || url.includes('/auth/me');
    if (status === 401 && !onPublicPage && !isAuthProbe) {
      window.location.assign('/login');
    }
    return Promise.reject(error);
  },
);
