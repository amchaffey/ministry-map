/**
 * Populate the database with the initial ministry chart data.
 * Safe to run multiple times — skips existing records via INSERT OR IGNORE.
 *   npm run seed   (from /server)
 */
import db from './database.js';
import { randomUUID as uuid } from 'crypto';

const GROUPS = [
  { id: 'g1', name: "Jake's Group",  gender: 'guys'   },
  { id: 'g2', name: "Tyler's Group", gender: 'guys'   },
  { id: 'g3', name: "Nick's Group",  gender: 'guys'   },
  { id: 'g4', name: "Anna's Group",  gender: 'ladies' },
  { id: 'g5', name: "Laura's Group", gender: 'ladies' },
  { id: 'g6', name: "Kiley's Group", gender: 'ladies' },
];

// [name, gender, tier, groupId | null]
const PEOPLE = [
  ['Jake',        'guys',   'dgroup',    'g1'],
  ['Ben R',       'guys',   'dgroup',    'g1'],
  ['Isaac',       'guys',   'dgroup',    'g1'],
  ['Tyler',       'guys',   'dgroup',    'g2'],
  ['Jacob R',     'guys',   'dgroup',    'g2'],
  ['Anthony',     'guys',   'dgroup',    'g2'],
  ['Nick',        'guys',   'dgroup',    'g3'],
  ['Ben M',       'guys',   'dgroup',    'g3'],
  ['Jackson',     'guys',   'dgroup',    'g3'],
  ['Ian',         'guys',   'invest',    null],
  ['Nemo',        'guys',   'invest',    null],
  ['Pete',        'guys',   'invest',    null],
  ['Noah S',      'guys',   'invest',    null],
  ['Jamie',       'guys',   'invest',    null],
  ['Brandon',     'guys',   'invest',    null],
  ['Titus',       'guys',   'invest',    null],
  ['Will',        'guys',   'invest',    null],
  ['Xander',      'guys',   'involve',   null],
  ['Stephen',     'guys',   'involve',   null],
  ['Andrew',      'guys',   'involve',   null],
  ['Paul',        'guys',   'involve',   null],
  ['JP',          'guys',   'involve',   null],
  ['Mitchell',    'guys',   'involve',   null],
  ['Michael',     'guys',   'invite',    null],
  ['Devin',       'guys',   'invite',    null],
  ['Rees',        'guys',   'invite',    null],
  ['Bryan',       'guys',   'invite',    null],
  ['Allen',       'guys',   'invite',    null],
  ['Josh',        'guys',   'invite',    null],
  ['Christopher', 'guys',   'invite',    null],
  ['Austin',      'guys',   'invite',    null],
  ['Matt',        'guys',   'intercede', null],
  ['Tim',         'guys',   'intercede', null],
  ['Spencer',     'guys',   'intercede', null],
  ['Brandon R',   'guys',   'intercede', null],
  ['Ray',         'guys',   'intercede', null],
  ['Sam',         'guys',   'intercede', null],
  ['Anna',        'ladies', 'dgroup',    'g4'],
  ['Riley',       'ladies', 'dgroup',    'g4'],
  ['Kate',        'ladies', 'dgroup',    'g4'],
  ['Aubrey',      'ladies', 'dgroup',    'g4'],
  ['Laura',       'ladies', 'dgroup',    'g5'],
  ['Hannah',      'ladies', 'dgroup',    'g5'],
  ['Etheny',      'ladies', 'dgroup',    'g5'],
  ['Kiley',       'ladies', 'dgroup',    'g6'],
  ['Lyndsey',     'ladies', 'dgroup',    'g6'],
  ['Evania',      'ladies', 'dgroup',    'g6'],
  ['Emily',       'ladies', 'dgroup',    'g6'],
  ['Caelan',      'ladies', 'invest',    null],
  ['Angela',      'ladies', 'invest',    null],
  ['Kat',         'ladies', 'invest',    null],
  ['Kylin',       'ladies', 'invest',    null],
  ['Alissa',      'ladies', 'invest',    null],
  ['Kyra',        'ladies', 'invite',    null],
  ['Alyssa G',    'ladies', 'invite',    null],
  ['Katie',       'ladies', 'invite',    null],
  ['Kayra',       'ladies', 'intercede', null],
  ['Avery',       'ladies', 'intercede', null],
  ['Adrianna',    'ladies', 'intercede', null],
  ['Chloe',       'ladies', 'intercede', null],
  ['Kelly',       'ladies', 'intercede', null],
  ['Leah',        'ladies', 'intercede', null],
  ['Gloria',      'ladies', 'intercede', null],
];

const insertGroup  = db.prepare('INSERT OR IGNORE INTO groups (id, name, gender) VALUES (?, ?, ?)');
const insertPerson = db.prepare(
  `INSERT OR IGNORE INTO people (id, name, gender, tier, group_id, description)
   VALUES (?, ?, ?, ?, ?, '')`
);

db.exec('BEGIN');
try {
  for (const g of GROUPS) {
    insertGroup.run(g.id, g.name, g.gender);
  }
  for (const [name, gender, tier, groupId] of PEOPLE) {
    insertPerson.run(uuid(), name, gender, tier, groupId);
  }
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}

console.log('Seed complete —', GROUPS.length, 'groups,', PEOPLE.length, 'people.');
