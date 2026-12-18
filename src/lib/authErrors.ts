/** Supabase's free email service allows only a few emails per hour. */
export function resetErrorText(message: string) {
  return /rate limit|security purposes/i.test(message)
    ? "Poslato je previše emailova. Besplatan Supabase plan dozvoljava samo nekoliko na sat; pokušajte ponovo kasnije."
    : message;
}
