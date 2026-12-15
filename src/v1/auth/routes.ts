import { Elysia } from 'elysia'
import jwt from '@elysiajs/jwt'
import { AuthService } from './service'
import { signUpDto, signInDto, authResponse, authErrorResponse } from './schema'

export function createAuthController(secret: string) {
  return new Elysia({ prefix: '/auth/v1' })

.use(jwt({ name: 'jwt', secret }))

.post('/signup', async ({ body, jwt }) => {
    const service = new AuthService(jwt.sign)
    const { user, token } = await service.signUp(body.username, body.password)
    return { token, user }
  }, {
    body: signUpDto,
    response: authResponse
  })
  
.post('/signin', async ({ body, jwt, set }) => {
    const service = new AuthService(jwt.sign)
    try {
      const { user, token } = await service.signIn(body.username, body.password)
      return { token, user }
    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid credentials') {
        set.status = 401
        return { error: error.message }
      }

      throw error
    }
  }, {
    body: signInDto,
    response: {
      200: authResponse,
      401: authErrorResponse,
	  409: authErrorResponse
    }
  })
}
