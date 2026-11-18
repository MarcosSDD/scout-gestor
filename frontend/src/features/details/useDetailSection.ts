import { useEffect, useRef, type MouseEventHandler } from "react";
import { useLocation, useNavigate } from "react-router-dom";

type Options = { ready?: boolean };
type SectionLink = {
  href: string;
  current: false | "location";
  onClick: MouseEventHandler<HTMLAnchorElement>;
};

/** Keeps a detail section in the URL hash while preserving accessible focus. */
export function useDetailSection<Id extends string>(
  ids: readonly Id[],
  fallback: Id,
  { ready = true }: Options = {},
) {
  const location = useLocation();
  const navigate = useNavigate();
  const shouldFocus = useRef(false);
  const requested = location.hash.slice(1) as Id;
  const current = ids.includes(requested) ? requested : fallback;

  useEffect(() => {
    if (!ready) return;
    const section = document.getElementById(current);
    if (!section) return;
    section.scrollIntoView?.({ block: "start" });
    if (shouldFocus.current) {
      shouldFocus.current = false;
      section.focus({ preventScroll: true });
    }
  }, [current, ready]);

  function link(id: Id): SectionLink {
    return {
      href: `#${id}`,
      current: current === id ? "location" : false,
      onClick: (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        shouldFocus.current = true;
        navigate({ hash: `#${id}` });
      },
    };
  }

  return { current, link };
}
