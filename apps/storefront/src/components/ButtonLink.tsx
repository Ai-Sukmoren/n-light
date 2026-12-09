import Link from "next/link";

type Props = { href: string; children: React.ReactNode; variant?: "primary" | "secondary" | "light"; external?: boolean; className?: string };

const styles = {
  primary: "bg-forest text-ivory hover:bg-forest-700",
  secondary: "border-2 border-forest text-forest hover:bg-forest/5",
  light: "bg-ivory text-forest hover:bg-white",
};

export function ButtonLink({ href, children, variant = "primary", external, className = "" }: Props) {
  const cls = `inline-flex min-h-12 items-center justify-center rounded-full px-7 text-base font-bold transition-colors ${styles[variant]} ${className}`;
  if (external || !href.startsWith("/")) {
    return (
      <a href={href} className={cls} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}
