import axios from 'axios';

/** Turns an axios error (express-validator field errors, or a plain message) into one display string. */
export function extractErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string; errors?: Array<{ msg?: string }> } | undefined;
    if (data?.errors?.length) {
      return data.errors.map((e) => e.msg).filter(Boolean).join(' ');
    }
    if (data?.message) return data.message;
  }
  return 'Something went wrong. Please try again.';
}
