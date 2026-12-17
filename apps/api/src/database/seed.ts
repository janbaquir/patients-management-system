/**
 * Idempotent seed: the two demo users (upserted) and, only if the table is empty, about 120 deterministic
 * patients. Every patient row goes through the same PatientInput schema the API uses.
 */
import 'dotenv/config';
import { PatientInput } from '@pms/contracts';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcrypt';
import { PrismaClient, type Role } from '../generated/prisma/client.js';

const PATIENT_COUNT = 120;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (copy apps/api/.env.example to apps/api/.env)`);
  return value;
}

/** mulberry32: a tiny seeded PRNG, so every run produces the same patients. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  'Zoë',
  'José',
  'Siobhán',
  'Ada',
  'Grace',
  'Alan',
  'Mei',
  'Aarav',
  'Fatima',
  'Olu',
  'Sofia',
  'Liam',
  'Noah',
  'Emma',
  'Hiroshi',
  'Ingrid',
  'Mateo',
  'Chloé',
  'Kwame',
  'Anya',
];
const LAST_NAMES = [
  "O'Brien",
  'Nguyễn',
  'Smith-Jones',
  'García',
  'Smith',
  'Smith',
  'Kowalski',
  'Müller',
  'Okafor',
  'Tanaka',
  'Johansson',
  'Patel',
  'Rossi',
  'Dubois',
  'Chen',
  'Haddad',
  'Novak',
  'Silva',
  'Andersen',
  'Lovelace',
];
const AREA_CODES = ['212', '305', '415', '512', '617', '702', '808', '907'];

/** ASCII-folds a name for the email local part: "Nguyễn" -> "nguyen", "O'Brien" -> "o'brien". */
const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9'-]/g, '');

const pick = <T>(rand: () => number, items: readonly T[]): T =>
  items[Math.floor(rand() * items.length)]!;

function randomDob(rand: () => number, i: number): string {
  // A few fixed leap-day births prove Feb 29 round-trips.
  if (i % 40 === 0) return ['1952-02-29', '1988-02-29', '2004-02-29'][(i / 40) % 3]!;
  const start = Date.UTC(1930, 0, 1);
  const end = Date.UTC(
    new Date().getUTCFullYear(),
    new Date().getUTCMonth(),
    new Date().getUTCDate(),
  );
  return new Date(start + Math.floor(rand() * (end - start))).toISOString().slice(0, 10);
}

function buildPatients(count: number): PatientInput[] {
  const rand = mulberry32(20261217);
  return Array.from({ length: count }, (_, i) => {
    const firstName = pick(rand, FIRST_NAMES);
    const lastName = pick(rand, LAST_NAMES);
    const line = String(i % 100).padStart(2, '0');
    return PatientInput.parse({
      firstName,
      lastName,
      email: `${slug(firstName)}.${slug(lastName)}.${i + 1}@example.com`,
      phoneNumber: `+1${pick(rand, AREA_CODES)}55501${line}`,
      dob: randomDob(rand, i),
    });
  });
}

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: required('DATABASE_URL'),
      connectionTimeoutMillis: 5000,
    }),
  });
  try {
    const cost = Number(process.env['BCRYPT_COST'] ?? 12);
    const users: { email: string; password: string; role: Role }[] = [
      {
        email: required('SEED_ADMIN_EMAIL'),
        password: required('SEED_ADMIN_PASSWORD'),
        role: 'admin',
      },
      {
        email: required('SEED_USER_EMAIL'),
        password: required('SEED_USER_PASSWORD'),
        role: 'user',
      },
    ];
    const ids: Record<Role, string> = { admin: '', user: '' };
    for (const u of users) {
      const email = u.email.trim().toLowerCase();
      const passwordHash = await bcrypt.hash(u.password, cost);
      const row = await prisma.user.upsert({
        where: { email },
        update: { passwordHash, role: u.role },
        create: { email, passwordHash, role: u.role },
      });
      ids[u.role] = row.id;
    }

    const existing = await prisma.patient.count();
    if (existing > 0) {
      console.log(`Seed: users upserted; ${existing} patients already present, left alone.`);
      return;
    }
    const patients = buildPatients(PATIENT_COUNT);
    await prisma.patient.createMany({
      data: patients.map((p) => ({
        ...p,
        dob: new Date(`${p.dob}T00:00:00.000Z`),
        createdById: ids.admin,
        updatedById: ids.admin,
      })),
    });
    console.log(`Seed: users upserted; ${patients.length} patients inserted.`);
  } finally {
    await prisma.$disconnect();
  }
}

await main();
