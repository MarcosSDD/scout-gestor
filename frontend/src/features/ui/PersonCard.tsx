import { useId, useState } from "react";
import { FiEye } from "react-icons/fi";
import { Link } from "react-router-dom";

import styles from "./PersonCard.module.css";

export type PersonCardProps = {
  name: string;
  role: string;
  avatarSrc?: string;
  avatarAlt?: string;
  headingAs?: "h2" | "h3" | "h4";
  className?: string;
} & (
  | { to: string; href?: never }
  | { href: string; to?: never }
);

function PersonAvatar({ src, alt, name }: { src?: string; alt: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((word) => Array.from(word)[0]).join("").toLocaleUpperCase();

  return src && !failed ? (
    <img src={src} alt={alt} width={65} height={65} loading="lazy"
      decoding="async" onError={() => setFailed(true)} />
  ) : (
    <span className={styles.initials} role={alt ? "img" : undefined}
      aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
      {initials || "?"}
    </span>
  );
}

/** Presentation only: callers supply authorized images and navigation destinations. */
export function PersonCard({
  name, role, avatarSrc, avatarAlt, headingAs: Heading = "h4", className, to, href,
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
      <div className={styles.avatar}>
        <PersonAvatar key={avatarSrc} src={avatarSrc} alt={avatarAlt ?? name} name={name} />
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
