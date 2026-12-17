import pg from 'pg';
import { inject } from 'vitest';
import { TEST_USERS } from './users.js';

export interface FixturePatient {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  dob: string;
}

/** Nine patients chosen to exercise every query rule (unicode, duplicates, LIKE wildcards, phones). */
export const FIXTURE: FixturePatient[] = [
  {
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    phoneNumber: '+14155550101',
    dob: '1990-12-10',
  },
  {
    firstName: 'Alan',
    lastName: 'Turing',
    email: 'alan.turing@example.com',
    phoneNumber: '+14155550102',
    dob: '1985-06-23',
  },
  {
    firstName: 'Grace',
    lastName: 'Hopper',
    email: 'grace@example.com',
    phoneNumber: '+12125550103',
    dob: '1970-12-09',
  },
  {
    firstName: 'Zoë',
    lastName: 'Nguyễn',
    email: 'zoe.nguyen@example.com',
    phoneNumber: '+12125550104',
    dob: '2000-02-29',
  },
  {
    firstName: 'José',
    lastName: "O'Brien",
    email: 'jose.obrien@example.com',
    phoneNumber: '+13055550105',
    dob: '1965-03-17',
  },
  {
    firstName: 'Sam',
    lastName: 'Smith',
    email: 'sam.smith@example.com',
    phoneNumber: '+13055550106',
    dob: '1999-01-01',
  },
  {
    firstName: 'Alex',
    lastName: 'Smith',
    email: 'alex.smith@example.com',
    phoneNumber: '+13055550107',
    dob: '1999-01-01',
  },
  {
    firstName: 'Kim',
    lastName: 'Snake_Case',
    email: 'kim.snake@example.com',
    phoneNumber: '+17025550108',
    dob: '1980-07-04',
  },
  {
    firstName: 'Lee',
    lastName: 'SnakeXCase',
    email: 'lee.snakex@example.com',
    phoneNumber: '+17025550109',
    dob: '1981-08-05',
  },
];

/** Inserts patients directly (as the test admin) and returns their ids in order. */
export async function insertPatients(patients: FixturePatient[]): Promise<string[]> {
  const client = new pg.Client({ connectionString: inject('databaseUrl') });
  await client.connect();
  try {
    const ids: string[] = [];
    for (const p of patients) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO patients (id, "firstName", "lastName", email, "phoneNumber", dob, "createdById", "updatedById", "updatedAt")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $6, now()) RETURNING id`,
        [p.firstName, p.lastName, p.email, p.phoneNumber, p.dob, TEST_USERS.admin.id],
      );
      ids.push(rows[0]!.id);
    }
    return ids;
  } finally {
    await client.end();
  }
}

/**
 * Inserts rows with fixed ids in one statement, so they share createdAt (now() is per transaction).
 * Used to prove the id tie-breaker: insert in reverse id order, expect id order back.
 */
export async function insertWithIds(patients: (FixturePatient & { id: string })[]): Promise<void> {
  const COLUMNS = 7;
  const placeholders = patients.map((_, i) => {
    const p = (k: number) => `$${i * COLUMNS + k}`;
    return `(${p(1)}::uuid, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)}, ${p(6)}::date, ${p(7)}::uuid, ${p(7)}::uuid, now())`;
  });
  const client = new pg.Client({ connectionString: inject('databaseUrl') });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO patients (id, "firstName", "lastName", email, "phoneNumber", dob, "createdById", "updatedById", "updatedAt")
       VALUES ${placeholders.join(', ')}`,
      patients.flatMap((p) => [
        p.id,
        p.firstName,
        p.lastName,
        p.email,
        p.phoneNumber,
        p.dob,
        TEST_USERS.admin.id,
      ]),
    );
  } finally {
    await client.end();
  }
}
