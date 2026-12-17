/**
 * Idempotent seed: the two demo users (upserted) and, only if the table is empty, about 120 deterministic
 * patients. Every patient row goes through the same PatientInput schema the API uses.
 */
import 'dotenv/config';
import { fromIsoDate, PatientInput, Role, toIsoDate } from '@pms/contracts';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcrypt';
import { mulberry32 } from '../common/random.js';
import { validateSeedEnv } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { roleToDb } from './roles.js';

const PATIENT_COUNT = 120;
/** Fixed, so every fresh database gets the same patients (handy in demos and bug reports). */
const RANDOM_SEED = 20261217;
const EARLIEST_SEED_DOB = Date.UTC(1930, 0, 1);
/** Every LEAP_DAY_EVERY-th patient is born on Feb 29, to prove leap days round-trip. */
const LEAP_DAY_EVERY = 40;
const LEAP_DAY_BIRTHS = ['1952-02-29', '1988-02-29', '2004-02-29'] as const;
/** US numbers in the 555-01xx range, reserved for fiction. */
const FICTIONAL_EXCHANGE = '55501';
const PHONE_LINES = 100;
const EMAIL_DOMAIN = 'example.com';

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
  if (i % LEAP_DAY_EVERY === 0) {
    return LEAP_DAY_BIRTHS[(i / LEAP_DAY_EVERY) % LEAP_DAY_BIRTHS.length]!;
  }
  const end = fromIsoDate(toIsoDate(new Date())).getTime(); // today, UTC midnight
  return toIsoDate(new Date(EARLIEST_SEED_DOB + Math.floor(rand() * (end - EARLIEST_SEED_DOB))));
}

function buildPatients(count: number): PatientInput[] {
  const rand = mulberry32(RANDOM_SEED);
  return Array.from({ length: count }, (_, i) => {
    const firstName = pick(rand, FIRST_NAMES);
    const lastName = pick(rand, LAST_NAMES);
    const line = String(i % PHONE_LINES).padStart(String(PHONE_LINES - 1).length, '0');
    return PatientInput.parse({
      firstName,
      lastName,
      email: `${slug(firstName)}.${slug(lastName)}.${i + 1}@${EMAIL_DOMAIN}`,
      phoneNumber: `+1${pick(rand, AREA_CODES)}${FICTIONAL_EXCHANGE}${line}`,
      dob: randomDob(rand, i),
    });
  });
}

async function main() {
  // Copy apps/api/.env.example to apps/api/.env first; this names every missing setting.
  const env = validateSeedEnv(process.env);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: env.DATABASE_URL,
      connectionTimeoutMillis: env.DB_CONNECT_TIMEOUT_MS,
    }),
  });
  try {
    const users = [
      { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD, role: Role.Admin },
      { email: env.SEED_USER_EMAIL, password: env.SEED_USER_PASSWORD, role: Role.User },
    ];
    const ids: Record<Role, string> = { [Role.Admin]: '', [Role.User]: '' };
    for (const { email, password, role } of users) {
      const passwordHash = await bcrypt.hash(password, env.BCRYPT_COST);
      const row = await prisma.user.upsert({
        where: { email },
        update: { passwordHash, role: roleToDb[role] },
        create: { email, passwordHash, role: roleToDb[role] },
      });
      ids[role] = row.id;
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
        dob: fromIsoDate(p.dob),
        createdById: ids[Role.Admin],
        updatedById: ids[Role.Admin],
      })),
    });
    console.log(`Seed: users upserted; ${patients.length} patients inserted.`);
  } finally {
    await prisma.$disconnect();
  }
}

await main();
