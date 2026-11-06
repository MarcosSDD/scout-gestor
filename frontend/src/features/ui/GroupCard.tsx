import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import styles from "./GroupCard.module.css";

type Destination =
  | { to: string; href?: never }
  | { href: string; to?: never };

export type GroupCardAction = Destination & { label: string };

export type GroupCardProps = {
  coverSrc?: string;
  avatarSrc?: string;
  avatarAlt?: string;
  coverFallbackSrc?: string;
  avatarFallbackSrc?: string;
  avatarFallbackAlt?: string;
  title: string;
  description: string;
  iconAction?: GroupCardAction & { icon: ReactNode };
  primaryAction?: GroupCardAction;
  headingAs?: "h2" | "h3" | "h4";
  className?: string;
};

function ActionLink({
  action,
  className,
  children,
}: {
  action: GroupCardAction;
  className: string;
  children: ReactNode;
}) {
  const props = { className, "aria-label": action.label };
  return action.to !== undefined ? (
    <Link {...props} to={action.to}>{children}</Link>
  ) : (
    <a {...props} href={action.href}>{children}</a>
  );
}

// Keyed by source so a new image resets failure without effects or retry loops.
function CardImage({
  src,
  alt,
  className,
  fallback,
  fallbackSrc,
  fallbackAlt,
}: {
  src?: string;
  alt: string;
  className: string;
  fallback?: ReactNode;
  fallbackSrc?: string;
  fallbackAlt?: string;
}) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const currentSrc = [src, fallbackSrc].find(
    (candidate): candidate is string => Boolean(candidate) && !failedSources.includes(candidate!),
  );
  return currentSrc ? (
    <img
      src={currentSrc}
      alt={currentSrc === src ? alt : (fallbackAlt ?? alt)}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSources((previous) => [...previous, currentSrc])}
    />
  ) : <>{fallback}</>;
}

/** Presentational card; callers supply authorized image URLs and destinations. */
export function GroupCard({
  coverSrc,
  avatarSrc,
  avatarAlt,
  coverFallbackSrc,
  avatarFallbackSrc,
  avatarFallbackAlt,
  title,
  description,
  iconAction,
  primaryAction,
  headingAs: Heading = "h3",
  className,
}: GroupCardProps) {
  const titleId = useId();
  const initials = title.trim().split(/\s+/).filter(Boolean)
    .slice(0, 2).map((word) => Array.from(word)[0]).join("").toLocaleUpperCase();
  const imageAlt = avatarAlt ?? title;

  return (
    <article
      className={[styles.card, className].filter(Boolean).join(" ")}
      aria-labelledby={titleId}
    >
      <div className={styles.cover} aria-hidden="true">
        <CardImage
          key={JSON.stringify([coverSrc, coverFallbackSrc])}
          src={coverSrc} fallbackSrc={coverFallbackSrc}
          alt="" className={styles.coverImage}
        />
      </div>
      <div className={styles.body}>
        <div className={styles.topRow}>
          <div className={styles.avatar}>
            <CardImage
              key={JSON.stringify([avatarSrc, avatarFallbackSrc])}
              src={avatarSrc}
              alt={imageAlt}
              fallbackSrc={avatarFallbackSrc}
              fallbackAlt={avatarFallbackAlt}
              className={styles.avatarImage}
              fallback={
                <span
                  className={styles.initials}
                  role={imageAlt ? "img" : undefined}
                  aria-label={imageAlt || undefined}
                  aria-hidden={imageAlt ? undefined : true}
                >{initials || "?"}</span>
              }
            />
          </div>
          {iconAction || primaryAction ? (
            <div className={styles.actions}>
              {iconAction ? (
                <ActionLink action={iconAction} className={styles.iconAction}>
                  <span aria-hidden="true" className={styles.icon}>{iconAction.icon}</span>
                </ActionLink>
              ) : null}
              {primaryAction ? (
                <ActionLink action={primaryAction} className={styles.primaryAction}>
                  {primaryAction.label}
                </ActionLink>
              ) : null}
            </div>
          ) : null}
        </div>
        <Heading id={titleId} className={styles.title}>{title}</Heading>
        <p className={styles.description}>{description}</p>
      </div>
    </article>
  );
}
