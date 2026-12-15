import { db } from '../../prisma/db'
import { compare, hash } from 'bcryptjs'

type JwtSigner = (payload: {
  sub: string
  iat?: boolean
  exp?: string | number
}) => Promise<string>

export class AuthService {
  constructor(private readonly jwtSign: JwtSigner) {}

  async signUp(username: string, password: string) {
    const existing = await db.orm.public.User.where({ username }).first()
    if (existing) throw new Error('Conflict: Username already in use')

    const hashed = await hash(password, 10)
    const user = await db.orm.public.User
      .select('id', 'username')
      .create({ username, password: hashed })

    return { user, token: await this.#issueToken(user.id) }
  }

  async signIn(username: string, password: string) {
    const user = await db.orm.public.User
      .select('id', 'username', 'password')
      .where({ username })
      .first()

    if (!user) throw new Error('Invalid credentials')
    const ok = await compare(password, user.password)
    if (!ok) throw new Error('Invalid credentials')

    const { password: _, ...safeUser } = user
    return { user: safeUser, token: await this.#issueToken(user.id) }
  }

  #issueToken(userId: number) {
    return this.jwtSign({
      sub: String(userId),
      iat: true,
      exp: '24h'
    })
  }
}
