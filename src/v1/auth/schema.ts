import { t } from 'elysia'

export const signUpDto = t.Object({
  username: t.String(),
  password: t.String({ minLength: 8 }),
})

export const signInDto = t.Object({
  username: t.String(),
  password: t.String()
})

export const publicUser = t.Object({
  id: t.Number(),
  username: t.String(),
})

export const authResponse = t.Object({
  token: t.String(),
  user: publicUser
})

export const authErrorResponse = t.Object({
  error: t.String()
})