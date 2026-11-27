import { z } from 'zod'

export const newPasswordSchema = z.object({
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.'),
  password_confirmation: z.string().min(1, 'Confirma tu contraseña.'),
}).refine((value) => value.password === value.password_confirmation, {
  path: ['password_confirmation'],
  message: 'Las contraseñas no coinciden.',
})

export type NewPasswordValues = z.infer<typeof newPasswordSchema>
