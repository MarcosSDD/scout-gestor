import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { FiMoreHorizontal } from "react-icons/fi";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import type {
  ProfileHeaderAction,
  ProfileHeaderNavigationItem,
} from "./ProfileHeaderCard";
import styles from "./PersonProfileHeaderCard.module.css";

export type PersonProfileHeaderCardProps = {
  name: string;
  role: string;
  coverSrc?: string;
  coverAlt?: string;
  coverFallbackSrc?: string;
  avatarSrc?: string;
  avatarAlt?: string;
  avatarFallbackSrc?: string;
  avatarFallbackAlt?: string;
  avatarShape?: "circle" | "rounded";
  actions?: ProfileHeaderAction[];
  overflowActions?: ProfileHeaderAction[];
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

function actionVariant(action: ProfileHeaderAction) {
  return action.variant === "danger" ? styles.actionDanger
    : action.variant === "secondary" ? styles.actionSecondary
      : styles.actionPrimary;
}

function ActionContent({ action }: { action: ProfileHeaderAction }) {
  return <>{action.icon ? <span className={styles.actionIcon} aria-hidden="true">{action.icon}</span> : null}
    {action.iconOnly ? null : <span>{action.label}</span>}</>;
}

function HeaderAction({ action }: { action: ProfileHeaderAction }) {
  const className = [styles.action, actionVariant(action)].join(" ");
  const shared = { className, "aria-label": action.label };
  if ("onClick" in action) {
    return <button {...shared} type="button" onClick={action.onClick} disabled={action.disabled}>
      <ActionContent action={action} />
    </button>;
  }
  return action.to !== undefined
    ? <Link {...shared} to={action.to}><ActionContent action={action} /></Link>
    : <a {...shared} href={action.href}><ActionContent action={action} /></a>;
}

function OverflowAction({ action }: { action: ProfileHeaderAction }) {
  const className = [styles.overflowItem, action.variant === "danger" ? styles.overflowItemDanger : ""].filter(Boolean).join(" ");
  const shared = { className, "aria-label": action.label };
  if ("onClick" in action) {
    return <MenuItem>
      <button {...shared} type="button" onClick={action.onClick} disabled={action.disabled}>
        <ActionContent action={action} />
      </button>
    </MenuItem>;
  }
  return <MenuItem>
    {action.to !== undefined
      ? <Link {...shared} to={action.to}><ActionContent action={action} /></Link>
      : <a {...shared} href={action.href}><ActionContent action={action} /></a>}
  </MenuItem>;
}

function OverflowMenu({ actions }: { actions: ProfileHeaderAction[] }) {
  return <Menu as="div" className={styles.overflow}>
    <MenuButton className={styles.overflowTrigger} aria-label="Más acciones">
      <FiMoreHorizontal aria-hidden="true" focusable="false" />
    </MenuButton>
    <MenuItems className={styles.overflowItems} aria-label="Más acciones de la ficha">
      {actions.map((action, index) => <OverflowAction key={`${action.label}-${index}`} action={action} />)}
    </MenuItems>
  </Menu>;
}

function NavigationLink({ item }: { item: ProfileHeaderNavigationItem }) {
  const current = item.current === true ? "page" : item.current || undefined;
  const props = { className: styles.navigationLink, "aria-current": current, onClick: item.onClick };
  return item.to !== undefined
    ? <Link {...props} to={item.to}>{item.label}</Link>
    : <a {...props} href={item.href}>{item.label}</a>;
}

/** Presentational person-detail header. Consumers provide authorized images, actions and destinations. */
export function PersonProfileHeaderCard({
  name, role, coverSrc, coverAlt = "", coverFallbackSrc,
  avatarSrc, avatarAlt, avatarFallbackSrc, avatarFallbackAlt,
  avatarShape = "circle", actions = [], overflowActions = [], navigation = [],
  headingAs: Heading = "h2", className,
}: PersonProfileHeaderCardProps) {
  const titleId = useId();
  const imageAlt = avatarAlt ?? name;
  return (
    <article className={[styles.card, className].filter(Boolean).join(" ")} aria-labelledby={titleId}>
      <div className={styles.cover}>
        <CardImage key={JSON.stringify([coverSrc, coverFallbackSrc])} src={coverSrc}
          fallbackSrc={coverFallbackSrc} alt={coverAlt} className={styles.coverImage}
          fallback={<div className={styles.coverFallback} aria-hidden="true" />} />
      </div>
      <div className={styles.identity}>
        <div className={[styles.avatar, avatarShape === "rounded" ? styles.avatarRounded : ""].filter(Boolean).join(" ")}>
          <CardImage key={JSON.stringify([avatarSrc, avatarFallbackSrc])} src={avatarSrc}
            fallbackSrc={avatarFallbackSrc} alt={imageAlt} fallbackAlt={avatarFallbackAlt}
            className={styles.avatarImage}
            fallback={<span className={styles.initials} role="img" aria-label={imageAlt}>{initialsFor(name)}</span>} />
        </div>
        <div className={styles.identityText}>
          <Heading id={titleId} className={styles.title}>{name}</Heading>
          <p className={styles.role}>{role}</p>
        </div>
        {actions.length || overflowActions.length ? <div className={styles.actions}>
          {actions.map((action, index) => <HeaderAction key={`${action.label}-${index}`} action={action} />)}
          {overflowActions.length ? <OverflowMenu actions={overflowActions} /> : null}
        </div> : null}
      </div>
      {navigation.length ? <nav className={styles.navigation} aria-label={`Secciones de ${name}`}>
        {navigation.map((item) => <NavigationLink key={item.id} item={item} />)}
      </nav> : null}
    </article>
  );
}
