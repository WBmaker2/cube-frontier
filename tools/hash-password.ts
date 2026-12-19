// Prints a PBKDF2 hash for the admin password. Usage: npx tsx tools/hash-password.ts
// Then: cd server && npx wrangler secret put ADMIN_PASSWORD_HASH  (paste the printed line)
import { hashPassword } from '../server/src/admin/auth';
import { createInterface } from 'node:readline/promises';

const arg = process.argv[2];
const pw = arg ?? (await createInterface({ input: process.stdin, output: process.stderr }).question('관리자 비밀번호: '));
if (!pw || pw.length < 8) { console.error('8자 이상으로 정해 주세요.'); process.exit(1); }
console.log(await hashPassword(pw));
process.exit(0);
