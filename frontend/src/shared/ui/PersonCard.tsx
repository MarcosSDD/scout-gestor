import { useId, useState } from "react";
import { FiEye } from "react-icons/fi";
import { Link } from "react-router-dom";

import styles from "./PersonCard.module.css";

export type PersonCardProps = {
  name: string;
  role: string;
  avatarSrc?: string;
  avatarAlt?: string;
  avatarFallbackSrc?: string;
  fallbackAlt?: string;
  headingAs?: "h2" | "h3" | "h4";
  className?: string;
  inactive?: boolean;
} & (
  | { to: string; href?: never }
  | { href: string; to?: never }
);

function PersonAvatar({ src, alt, fallbackSrc, fallbackAlt, name }: {
  src?: string; alt: string; fallbackSrc?: string; fallbackAlt: string; name: string;
}) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const source = [src, fallbackSrc].find((value) => value && !failedSources.includes(value));
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((word) => Array.from(word)[0]).join("").toLocaleUpperCase();

  return source ? (
    <img src={source} alt={source === src ? alt : fallbackAlt} width={65} height={65} loading="lazy"
      decoding="async" onError={() => setFailedSources((failed) => [...failed, source])} />
  ) : (
    <span className={styles.initials} role={alt ? "img" : undefined}
      aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
      {initials || "?"}
    </span>
  );
}

/** Presentation only: callers supply authorized images and navigation destinations. */
export function PersonCard({
  name, role, avatarSrc, avatarAlt, avatarFallbackSrc, fallbackAlt,
  headingAs: Heading = "h4", className, inactive = false, to, href,
}: PersonCardProps) {
  const titleId = useId();
  const actionProps = {
    className: styles.action,
    "aria-label": `Ver ficha de ${name}`,
  };
  const actionContent = <><FiEye aria-hidden="true" focusable="false" /><span>Ver</span></>;

  return (
    <article className={[styles.card, className].filter(Boolean).join(" ")}
      aria-labelledby={titleId}>
      {inactive ? <span className={styles.inactive} role="img" aria-label="Inactivo" title="Inactivo">🚫</span> : null}
      <div className={styles.avatar}>
        <PersonAvatar key={JSON.stringify([avatarSrc, avatarFallbackSrc])}
          src={avatarSrc} alt={avatarAlt ?? name} fallbackSrc={avatarFallbackSrc}
          fallbackAlt={fallbackAlt ?? name} name={name} />
      </div>
      <Heading id={titleId} className={styles.name}>{name}</Heading>
      <p className={styles.role}>{role}</p>
      {to !== undefined ? (
        <Link {...actionProps} to={to}>{actionContent}</Link>
      ) : (
        <a {...actionProps} href={href}>{actionContent}</a>
      )}
    </article>
  );
}
