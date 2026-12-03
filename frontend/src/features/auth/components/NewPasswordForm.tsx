import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { toApiError } from '../../../api/errors'
import { newPasswordSchema, type NewPasswordValues } from '../schemas/newPasswordSchema'
import styles from './NewPasswordForm.module.css'

export type { NewPasswordValues } from '../schemas/newPasswordSchema'

type NewPasswordFormProps = {
  onSubmit: (values: NewPasswordValues) => Promise<void>
  isPending: boolean
  buttonLabel: string
}

function errorMessage(value: unknown) {
  return String(Array.isArray(value) ? value[0] : value)
}

/** Presentational password fields shared by public account activation flows. */
export function NewPasswordForm({ onSubmit, isPending, buttonLabel }: NewPasswordFormProps) {
  const [submitError, setSubmitError] = useState('')
  const form = useForm<NewPasswordValues>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '', password_confirmation: '' },
  })

  async function submit(values: NewPasswordValues) {
    setSubmitError('')
    try {
      await onSubmit(values)
      form.reset()
    } catch (error) {
      const apiError = toApiError(error)
      const details = apiError.error.details
      const fields = details && typeof details === 'object' && !Array.isArray(details)
        ? details as Record<string, unknown>
        : {}
      if (fields.password) form.setError('password', { type: 'server', message: errorMessage(fields.password) })
      if (fields.password_confirmation) form.setError('password_confirmation', { type: 'server', message: errorMessage(fields.password_confirmation) })
      setSubmitError(apiError.error.message)
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={form.handleSubmit(submit)}>
      <div className={styles.field}>
        <label htmlFor="new-password">Contraseña</label>
        <input
          id="new-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(form.formState.errors.password)}
          aria-describedby={form.formState.errors.password ? 'new-password-error' : undefined}
          {...form.register('password')}
        />
        {form.formState.errors.password ? <p id="new-password-error" className={styles.error} role="alert">{form.formState.errors.password.message}</p> : null}
      </div>
      <div className={styles.field}>
        <label htmlFor="new-password-confirmation">Confirmar contraseña</label>
        <input
          id="new-password-confirmation"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(form.formState.errors.password_confirmation)}
          aria-describedby={form.formState.errors.password_confirmation ? 'new-password-confirmation-error' : undefined}
          {...form.register('password_confirmation')}
        />
        {form.formState.errors.password_confirmation ? <p id="new-password-confirmation-error" className={styles.error} role="alert">{form.formState.errors.password_confirmation.message}</p> : null}
      </div>
      {submitError ? <p className={styles.error} role="alert">{submitError}</p> : null}
      <button className={styles.button} type="submit" disabled={isPending}>{buttonLabel}</button>
    </form>
  )
}
