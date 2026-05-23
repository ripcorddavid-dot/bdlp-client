import { existsSync, copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getServerEnv } from "../src/server/env.ts";

function timestamp() {
	return new Date().toISOString().replace(/[:.]/g, "-");
}

function checkpoint(dbPath) {
	try {
		const db = new DatabaseSync(dbPath);
		db.exec("PRAGMA wal_checkpoint(FULL);");
		db.close();
	} catch (error) {
		console.warn(`WAL checkpoint skipped: ${error instanceof Error ? error.message : String(error)}`);
	}
}

const dbPath = path.resolve(getServerEnv("BDLP_ASTRO_DB_PATH", "./data/bdlp.sqlite"));
if (!existsSync(dbPath)) {
	console.error(`Database not found: ${dbPath}`);
	process.exit(1);
}

checkpoint(dbPath);

const backupDir = path.resolve(getServerEnv("BDLP_BACKUP_DIR", path.join(path.dirname(dbPath), "backups")));
mkdirSync(backupDir, { recursive: true });

const dbName = path.basename(dbPath, ".sqlite");
const stamp = timestamp();
const copied = [];

for (const suffix of ["", "-wal", "-shm"]) {
	const source = `${dbPath}${suffix}`;
	if (!existsSync(source)) continue;
	const targetName = suffix ? `${dbName}-${stamp}.sqlite${suffix}` : `${dbName}-${stamp}.sqlite`;
	const target = path.join(backupDir, targetName);
	copyFileSync(source, target);
	copied.push(target);
}

console.log(JSON.stringify({ ok: true, backup_dir: backupDir, copied }, null, 2));

