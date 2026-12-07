import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const rclone = process.env.RCLONE_BIN || 'rclone'
const openssl = process.env.OPENSSL_BIN || 'openssl'
const rcloneFlags = ['--retries', '3', '--low-level-retries', '2', '--contimeout', '15s', '--timeout', '60s']
const childEnv = { ...process.env }
for (const name of ['BACKUP_STORAGE_EMAIL', 'BACKUP_STORAGE_PASSWORD', 'SUPABASE_ANON_KEY', 'SUPABASE_DB_URL']) {
  delete childEnv[name]
}

function hash(value) {
  return createHash('sha256').update(value).digest('hex')
}

async function fileDigests(file) {
  const sha256 = createHash('sha256')
  const md5 = createHash('md5')
  let size = 0
  for await (const chunk of createReadStream(file)) {
    size += chunk.length
    sha256.update(chunk)
    md5.update(chunk)
  }
  return { sha256: sha256.digest('hex'), md5: md5.digest('hex'), size }
}

async function run(command, args, operation, cwd, env = childEnv) {
  try {
    const { stdout } = await exec(command, args, {
      cwd,
      env,
      maxBuffer: 128 * 1024 * 1024,
      timeout: 30 * 60 * 1000,
      windowsHide: true,
    })
    return stdout
  } catch {
    throw new Error(operation)
  }
}

function remoteClient(env) {
  return (...args) => run(rclone, [...args, ...rcloneFlags], `rclone ${args[0]} failed`, undefined, env)
}

async function inventory(remote, source) {
  const listing = await remote('lsjson', source, '--recursive', '--files-only', '--hash', '--hash-type', 'MD5')
  return JSON.parse(listing).map(({ Path, Size, ModTime, Hashes }) => ({
    path: Path,
    size: Size,
    modified: ModTime,
    md5: (Hashes?.md5 || Hashes?.MD5)?.toLowerCase() || null,
  })).sort((a, b) => a.path < b.path ? -1 : Number(a.path > b.path))
}

async function supabaseStorage() {
  const {
    BACKUP_STORAGE_EMAIL: email, BACKUP_STORAGE_PASSWORD: password,
    SUPABASE_ANON_KEY: anonKey, SUPABASE_PROJECT_REF: project, SUPABASE_REGION: region,
  } = process.env
  if (!email || !password || !anonKey || !/^[a-z0-9]{20}$/.test(project) || !region) {
    throw new Error('Supabase Storage session credentials are incomplete')
  }

  let session
  try {
    const response = await fetch(`https://${project}.supabase.co/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error()
    session = await response.json()
  } catch {
    throw new Error('Supabase backup account sign-in failed')
  }
  if (!session.access_token || session.user?.app_metadata?.rota81_backup_reader !== true) {
    throw new Error('Supabase login did not return a dedicated backup session')
  }

  const prefix = 'RCLONE_CONFIG_ROTA81_SUPABASE_'
  return remoteClient({
    ...childEnv,
    [prefix + 'TYPE']: 's3',
    [prefix + 'PROVIDER']: 'Other',
    [prefix + 'ACCESS_KEY_ID']: project,
    [prefix + 'SECRET_ACCESS_KEY']: anonKey,
    [prefix + 'SESSION_TOKEN']: session.access_token,
    [prefix + 'REGION']: region,
    [prefix + 'ENDPOINT']: `https://${project}.storage.supabase.co/storage/v1/s3`,
    [prefix + 'FORCE_PATH_STYLE']: 'true',
    [prefix + 'NO_CHECK_BUCKET']: 'true',
    [prefix + 'LIST_VERSION']: '2',
  })
}

function child(parent, name) {
  return parent.endsWith(':') ? parent + name : `${parent}/${name}`
}

async function encrypt(directory, input, output) {
  await run(openssl, [
    'cms', '-encrypt', '-binary', '-aes-256-gcm', '-in', input,
    '-out', output, '-outform', 'DER', 'public.pem',
  ], 'Archive encryption failed', directory)
}

async function main() {
  const [sourceArg, destination] = process.argv.slice(2).map((value) => value.replace(/[\\/]+$/, ''))
  const useSupabase = sourceArg === '--supabase'
  const source = useSupabase ? 'rota81_supabase:hotel-photos' : sourceArg
  if (useSupabase && destination === '--check' && process.argv.length === 4) {
    const files = await inventory(await supabaseStorage(), source)
    console.log(`Supabase Storage listing verified: ${files.length} files, ${files.filter(({ md5 }) => !md5).length} without MD5.`)
    return
  }
  const certificate = process.env.BACKUP_CERTIFICATE
  if (!source || !destination || !certificate || source === destination || process.argv.length !== 4) {
    throw new Error('Usage: supabase-storage.mjs SOURCE_BUCKET|--supabase BACKUP_DESTINATION, or --supabase --check')
  }

  const remote = remoteClient()
  const sourceRemote = useSupabase ? await supabaseStorage() : remote
  const workspace = await mkdtemp(join(tmpdir(), 'rota81-storage-'))
  try {
    const publicCertificate = await readFile(certificate)
    await writeFile(join(workspace, 'public.pem'), publicCertificate)
    const namespace = child(destination, hash(publicCertificate))
    const objects = child(namespace, 'objects')
    const snapshots = child(namespace, 'snapshots')
    await remote('mkdir', objects)
    await remote('mkdir', snapshots)

    const saved = new Set(JSON.parse(await remote('lsjson', objects, '--files-only'))
      .filter(({ Size }) => Size > 0)
      .map(({ Name }) => Name))
    const before = await inventory(sourceRemote, source)
    const files = []
    let uploaded = 0
    let downloaded = 0

    for (const entry of before) {
      const objectDir = join(workspace, 'object')
      const reusableName = entry.md5 ? `${hash(JSON.stringify(entry))}.tar.cms` : null
      if (reusableName && saved.has(reusableName)) {
        files.push({ ...entry, object: reusableName })
        continue
      }

      await mkdir(objectDir)
      try {
        const payload = join(objectDir, 'payload')
        await sourceRemote('copyto', child(source, entry.path), payload)
        downloaded++
        const digest = await fileDigests(payload)
        if (digest.size !== entry.size || (entry.md5 && digest.md5 !== entry.md5)) {
          throw new Error('Storage object changed during download. Retry the snapshot.')
        }

        const name = reusableName || `${hash(JSON.stringify({ ...entry, sha256: digest.sha256 }))}.tar.cms`
        if (!saved.has(name)) {
          await writeFile(join(objectDir, 'SHA256SUMS'), `${digest.sha256}  payload\n`)
          await copyFile(join(workspace, 'public.pem'), join(objectDir, 'public.pem'))
          await run('tar', ['-cf', 'object.tar', 'payload', 'SHA256SUMS'], 'Object packaging failed', objectDir)
          await encrypt(objectDir, 'object.tar', 'object.tar.cms')
          await remote('copyto', join(objectDir, 'object.tar.cms'), child(objects, name), '--immutable')
          saved.add(name)
          uploaded++
        }
        files.push({ ...entry, object: name })
      } finally {
        await rm(objectDir, { recursive: true, force: true })
      }
    }

    if (JSON.stringify(before) !== JSON.stringify(await inventory(sourceRemote, source))) {
      throw new Error('Storage inventory changed during backup. Uploaded objects can be reused on retry.')
    }

    const createdAt = new Date().toISOString()
    await writeFile(join(workspace, 'manifest.json'), JSON.stringify({ version: 1, createdAt, files }))
    await encrypt(workspace, 'manifest.json', 'manifest.cms')
    const snapshot = `${createdAt.replace(/[:.]/g, '-')}-${randomUUID()}.json.cms`
    await remote('copyto', join(workspace, 'manifest.cms'), child(snapshots, snapshot), '--immutable')
    console.log(`Storage snapshot ${snapshot}: ${files.length} files, ${downloaded} downloads, ${uploaded} uploads.`)
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
