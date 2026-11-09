import { useId, useState, type MouseEventHandler, type ReactNode } from "react";
import { Link } from "react-router-dom";

import styles from "./ProfileHeaderCard.module.css";

type Destination = { to: string; href?: never } | { href: string; to?: never };

export type ProfileHeaderIndicator = {
  id: string;
  label: string;
  value: string | number;
};

type ActionBase = {
  label: string;
  icon?: ReactNode;
  iconOnly?: boolean;
  variant?: "primary" | "secondary" | "danger";
};

export type ProfileHeaderAction = ActionBase & (
  | (Destination & { onClick?: never; disabled?: never })
  | { onClick: () => void; disabled?: boolean; to?: never; href?: never }
);

export type ProfileHeaderNavigationItem = Destination & {
  id: string;
  label: string;
  current?: boolean | "page" | "location";
  onClick?: MouseEventHandler<HTMLAnchorElement>;
};

export type ProfileHeaderCardProps = {
  title: string;
  subtitle?: string;
  coverSrc?: string;
  coverAlt?: string;
  coverFallbackSrc?: string;
  avatarSrc?: string;
  avatarAlt?: string;
  avatarFallbackSrc?: string;
  avatarFallbackAlt?: string;
  indicators?: ProfileHeaderIndicator[];
  actions?: ProfileHeaderAction[];
  navigation?: ProfileHeaderNavigationItem[];
  headingAs?: "h1" | "h2" | "h3" | "h4";
  className?: string;
};

function initialsFor(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((word) => Array.from(word)[0]).join("").toLocaleUpperCase() || "?";
}

function CardImage({
  src, fallbackSrc, alt, fallbackAlt, className, fallback,
}: {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  fallbackAlt?: string;
  className: string;
  fallback: ReactNode;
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

function HeaderAction({ action }: { action: ProfileHeaderAction }) {
  const className = [styles.action, styles[`action${action.variant === "danger" ? "Danger" : action.variant === "secondary" ? "Secondary" : "Primary"}`]]
    .join(" ");
  const content = <>{action.icon ? <span className={styles.actionIcon} aria-hidden="true">{action.icon}</span> : null}{action.iconOnly ? null : <span>{action.label}</span>}</>;
  const shared = { className, "aria-label": action.label };
  if ("onClick" in action) {
    return <button {...shared} type="button" onClick={action.onClick} disabled={action.disabled}>{content}</button>;
  }
  return action.to !== undefined
    ? <Link {...shared} to={action.to}>{content}</Link>
    : <a {...shared} href={action.href}>{content}</a>;
}

function NavigationLink({ item }: { item: ProfileHeaderNavigationItem }) {
  const current = item.current === true ? "page" : item.current || undefined;
  const props = { className: styles.navigationLink, "aria-current": current, onClick: item.onClick };
  return item.to !== undefined
    ? <Link {...props} to={item.to}>{item.label}</Link>
    : <a {...props} href={item.href}>{item.label}</a>;
}

/** Presentational profile header. Consumers provide images, authorized actions and navigation. */
export function ProfileHeaderCard({
  title, subtitle, coverSrc, coverAlt = "", coverFallbackSrc,
  avatarSrc, avatarAlt, avatarFallbackSrc, avatarFallbackAlt,
  indicators = [], actions = [], navigation = [], headingAs: Heading = "h2", className,
}: ProfileHeaderCardProps) {
  const titleId = useId();
  const imageAlt = avatarAlt ?? title;
  return (
    <article className={[styles.card, className].filter(Boolean).join(" ")} aria-labelledby={titleId}>
      <div className={styles.cover}>
        <CardImage key={JSON.stringify([coverSrc, coverFallbackSrc])} src={coverSrc}
          fallbackSrc={coverFallbackSrc} alt={coverAlt} className={styles.coverImage}
          fallback={<div className={styles.coverFallback} aria-hidden="true" />} />
      </div>
      <div className={styles.identity}>
        {indicators.length ? (
          <dl className={styles.indicators}>
            {indicators.map((indicator) => <div key={indicator.id}>
              <dt>{indicator.label}</dt><dd>{indicator.value}</dd>
            </div>)}
          </dl>
        ) : null}
        <div className={styles.identityContent}>
          <div className={styles.avatar}>
            <CardImage key={JSON.stringify([avatarSrc, avatarFallbackSrc])} src={avatarSrc}
              fallbackSrc={avatarFallbackSrc} alt={imageAlt} fallbackAlt={avatarFallbackAlt}
              className={styles.avatarImage}
              fallback={<span className={styles.initials} role={imageAlt ? "img" : undefined}
                aria-label={imageAlt || undefined} aria-hidden={imageAlt ? undefined : true}>{initialsFor(title)}</span>} />
          </div>
          <Heading id={titleId} className={styles.title}>{title}{subtitle ? <span>{subtitle}</span> : null}</Heading>
        </div>
        {actions.length ? <div className={styles.actions}>{actions.map((action, index) =>
          <HeaderAction key={`${action.label}-${index}`} action={action} />)}</div> : null}
      </div>
      {navigation.length ? <nav className={styles.navigation} aria-label={`Secciones de ${title}`}>
        {navigation.map((item) => <NavigationLink key={item.id} item={item} />)}
      </nav> : null}
    </article>
  );
}
