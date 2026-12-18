import Image from "next/image";

/** KW Cvetković-Roškov · Keller Williams Serbia logo. */
export function Logo({ className = "h-9 w-auto" }: { className?: string }) {
  return (
    <Image
      src="/kw-cvetkovic-roskov-logo.png"
      alt="Keller Williams Serbia · Cvetković-Roškov"
      width={1600}
      height={522}
      priority
      className={className}
    />
  );
}
