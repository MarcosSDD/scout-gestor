import { FaCircleArrowLeft } from "react-icons/fa6";
import { Link, type LinkProps } from "react-router-dom";
import type { MouseEventHandler } from "react";

import styles from "./BackLink.module.css";

type SharedProps = { label?: string; className?: string };
type LinkBackLinkProps = SharedProps & Pick<LinkProps,
  "to" | "replace" | "state" | "relative" | "preventScrollReset" | "viewTransition"> & {
  onClick?: never;
  buttonRef?: never;
  disabled?: never;
};
type ButtonBackLinkProps = SharedProps & {
  to?: never;
  onClick: MouseEventHandler<HTMLButtonElement>;
  buttonRef?: (node: HTMLButtonElement | null) => void;
  disabled?: boolean;
};

export type BackLinkProps = LinkBackLinkProps | ButtonBackLinkProps;

function BackLinkContent({ label }: { label: string }) {
  return <><FaCircleArrowLeft aria-hidden="true" focusable="false" /><span>{label}</span></>;
}

function NavigationBackLink({
  label = "Volver", className, to, replace, state, relative, preventScrollReset, viewTransition,
}: LinkBackLinkProps) {
  const classes = [styles.backLink, className].filter(Boolean).join(" ");
  return <Link className={classes} to={to} replace={replace} state={state}
    relative={relative} preventScrollReset={preventScrollReset}
    viewTransition={viewTransition}><BackLinkContent label={label} /></Link>;
}

function ConfirmationBackLink({
  label = "Volver", className, onClick, buttonRef, disabled,
}: ButtonBackLinkProps) {
  const classes = [styles.backLink, className].filter(Boolean).join(" ");
  return <button ref={buttonRef} className={classes} type="button"
    onClick={onClick} disabled={disabled}><BackLinkContent label={label} /></button>;
}

function isConfirmationBackLink(props: BackLinkProps): props is ButtonBackLinkProps {
  return typeof props.onClick === "function";
}

/** Standard back navigation; destinations stay explicit and consumers own confirmation flows. */
export function BackLink(props: BackLinkProps) {
  return isConfirmationBackLink(props)
    ? <ConfirmationBackLink {...props} />
    : <NavigationBackLink {...props} />;
}
