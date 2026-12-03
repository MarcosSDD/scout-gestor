import type { ReactNode } from "react";

import type { ApiError } from "../../api/types";
import { BackLink } from "../ui/BackLink";
import { DetailFields, type DetailItem } from "./DetailFields";
import { DetailState } from "./DetailState";

export type { DetailItem } from "./DetailFields";

type DetailViewProps = {
  title: string;
  eyebrow: string;
  backTo: string;
  backLabel: string;
  items: DetailItem[];
  isLoading: boolean;
  error: ApiError | null;
  onRetry: () => void;
  media?: ReactNode;
};

export function DetailView({
  title,
  eyebrow,
  backTo,
  backLabel,
  items,
  isLoading,
  error,
  onRetry,
  media,
}: DetailViewProps) {
  if (isLoading || error)
    return (
      <DetailState
        title="la ficha"
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
      />
    );
  return (
    <section className="home-feed detail-page" aria-labelledby="detail-title">
      <BackLink to={backTo} label={`Volver a ${backLabel}`} />
      <article className="home-card detail-card">
        <div>
          <p className="shell-panel-caption">{eyebrow}</p>
          <h1 id="detail-title">{title}</h1>
        </div>
        {media}
        <DetailFields items={items} />
      </article>
    </section>
  );
}
