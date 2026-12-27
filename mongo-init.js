// Runs once on an empty MongoDB volume via the official image entrypoint.
if (!process.env.MONGO_APP_PASSWORD) throw Error('Missing application password')
db.getSiblingDB('krikbuzz').createUser({
  user: 'krikbuzz',
  pwd: process.env.MONGO_APP_PASSWORD,
  roles: [{ role: 'readWrite', db: 'krikbuzz' }],
})
