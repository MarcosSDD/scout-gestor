import { getLocalTimeZone, parseDate, today, type CalendarDate } from "@internationalized/date";
import { useState } from "react";
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
} from "react-aria-components";
import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";
import { FiCalendar, FiChevronLeft, FiChevronRight } from "react-icons/fi";

import { maxDateTwoYearsFromToday } from "./dateUtils";
import styles from "./FormDatePicker.module.css";

type FormDatePickerProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  min?: string;
  max?: string;
};

/**
 * An ISO-date input with an accessible calendar popover. The native field
 * remains available for keyboard entry, mobile pickers and form tooling.
 */
export function FormDatePicker({
  id,
  label,
  value = "",
  onChange,
  onBlur,
  error,
  hint,
  min,
  max = maxDateTwoYearsFromToday(),
  name,
  required,
  disabled,
  ...inputProps
}: FormDatePickerProps) {
  const [open, setOpen] = useState(false);
  const [focusedDate, setFocusedDate] = useState(() => today(getLocalTimeZone()));
  const fieldId = id ?? name;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const latestYear = Number(max.slice(0, 4));
  const years = Array.from({ length: latestYear - 1900 + 1 }, (_, index) => 1900 + index);
  return (
    <div className={styles.field} id={`${fieldId}-field`}>
      <label htmlFor={fieldId}>{label}</label>
      <div className={styles.group}>
        <input
          {...inputProps}
          id={fieldId}
          name={name}
          type="date"
          value={value}
          min={min}
          max={max}
          required={required}
          disabled={disabled}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        />
        <button
          className={styles.trigger}
          type="button"
          disabled={disabled}
          aria-label={`Abrir calendario: ${label}`}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          <FiCalendar aria-hidden="true" />
        </button>
      </div>
      {hint ? <small id={hintId}>{hint}</small> : null}
      {error ? <p className="form-control__error" id={errorId}>{error}</p> : null}
      {open ? (
        <div className={styles.popover} role="dialog" aria-label={`Calendario: ${label}`}>
          
          <Calendar
            className={styles.calendar}
            value={value ? parseDate(value) : null}
            focusedValue={focusedDate}
            onFocusChange={setFocusedDate}
            onChange={(date) => {
              onChange(date.toString());
              setOpen(false);
            }}
            minValue={min ? parseDate(min) : undefined}
            maxValue={max ? parseDate(max) : undefined}
          >
            <header className={styles.header}>
              <Button slot="previous" className={styles.navButton} aria-label="Mes anterior"><FiChevronLeft aria-hidden="true" /></Button>
              <div className={styles.monthYearPickers}>
                <MonthPicker focusedDate={focusedDate} onChange={setFocusedDate} />
                <select
                  className={styles.yearPicker}
                  aria-label="Año"
                  value={focusedDate.year}
                  onChange={(event) => setFocusedDate(focusedDate.set({ year: Number(event.target.value) }))}
                >
                  {years.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </div>
              <Button slot="next" className={styles.navButton} aria-label="Mes siguiente"><FiChevronRight aria-hidden="true" /></Button>
            </header>
            <CalendarGrid className={styles.grid}>
              <CalendarGridHeader>{(day) => <CalendarHeaderCell className={styles.weekday}>{day}</CalendarHeaderCell>}</CalendarGridHeader>
              <CalendarGridBody>{(date) => <CalendarCell date={date} className={styles.day}>{date.day}</CalendarCell>}</CalendarGridBody>
            </CalendarGrid>
            <Button
              slot={null}
              className={styles.todayButton}
              onPress={() => setFocusedDate(today(getLocalTimeZone()))}
            >
              Hoy
            </Button>
          </Calendar>
        </div>
      ) : null}
    </div>
  );
}

function MonthPicker({ focusedDate, onChange }: { focusedDate: CalendarDate; onChange: (date: CalendarDate) => void }) {
  const formatter = new Intl.DateTimeFormat("es-CL", { month: "long" });
  return (
    <select
      className={styles.monthPicker}
      aria-label="Mes"
      value={focusedDate.month}
      onChange={(event) => onChange(focusedDate.set({ month: Number(event.target.value) }))}
    >
      {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
        <option key={month} value={month}>{formatter.format(new Date(Date.UTC(2026, month - 1, 1)))}</option>
      ))}
    </select>
  );
}

type FormDatePickerFieldProps<T extends FieldValues> = Omit<FormDatePickerProps, "value" | "onChange" | "onBlur" | "name"> & { control: Control<T>; name: Path<T> };

export function FormDatePickerField<T extends FieldValues>({ control, name, ...props }: FormDatePickerFieldProps<T>) {
  return <Controller control={control} name={name} render={({ field, fieldState }) => (
    <FormDatePicker {...props} name={field.name} value={field.value ?? ""} onChange={field.onChange} onBlur={field.onBlur} error={props.error ?? fieldState.error?.message} />
  )} />;
}
