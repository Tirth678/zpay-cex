import { Redis } from '@upstash/redis'
const redis = new Redis({
  url: 'https://unified-starfish-199884.upstash.io',
  token: 'gQAAAAAAAwzMAAIgcDFkN2QxYmM2OGRjMGE0NDJjYWI5MGMyYWY4Zjk2YzdjNw',
})

await redis.set("foo", "bar");
await redis.get("foo");