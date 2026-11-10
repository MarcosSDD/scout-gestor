export type DetailItem = {
  label: string;
  value?: string | number | boolean | null;
};

/** Semantic detail pairs. Pages own section headings and layout around this primitive. */
export function DetailFields({ items }: { items: DetailItem[] }) {
  const visibleItems = items.filter(
    (item) =>
      item.value !== undefined && item.value !== null && item.value !== "",
  );
  return (
    <dl className="detail-list">
      {visibleItems.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>
            {typeof item.value === "boolean"
              ? item.value
                ? "Sí"
                : "No"
              : item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
