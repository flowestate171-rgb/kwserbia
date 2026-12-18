import { Mail } from "lucide-react";

/** Explains who sends the reset email: we use Supabase's free mail service. */
export function SupabaseEmailNote() {
  return (
    <div className="flex gap-3 rounded-xl bg-field px-4 py-3 text-[13px] leading-relaxed text-muted">
      <Mail size={16} className="mt-0.5 shrink-0 text-ink" aria-hidden />
      <p>
        Email stiže od <span className="font-semibold text-ink">Supabase Auth</span> (noreply@mail.app.supabase.io), a ne
        sa KW adrese, jer koristimo besplatan Supabase plan. Ako ga ne vidite za par minuta, proverite Spam ili
        Promocije. Link važi 1 sat i otvorite ga u istom pregledaču u kom ste ga zatražili.
      </p>
    </div>
  );
}
