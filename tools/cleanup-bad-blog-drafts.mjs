import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dbPath = path.join(process.cwd(), "data", "bdlp.sqlite");
const backupDir = path.join(process.cwd(), "data", "backups");
mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = path.join(backupDir, `bdlp-before-bad-blog-cleanup-${stamp}.sqlite`);
if (existsSync(dbPath)) copyFileSync(dbPath, backupPath);

const db = new DatabaseSync(dbPath);
const badDrafts = db.prepare(`
	SELECT id, source_artifact_id, title
	FROM blog_drafts
	WHERE status IN ('draft', 'review')
		AND (
			title LIKE '%Research-Heavy Evaluator%'
			OR title LIKE '%Make The First Post%'
			OR title LIKE '%Comparison Language Carefully%'
			OR title LIKE '%Open with The Specific%'
			OR body LIKE '%Sources and review notes%'
			OR body LIKE '%should verify the claims%'
			OR body LIKE '%Saved research brief:%'
			OR body LIKE '%medical statements%'
		)
`).all();

const deleteDraft = db.prepare("DELETE FROM blog_drafts WHERE id = ?");
const deleteArtifact = db.prepare("DELETE FROM kimi_artifacts WHERE id = ?");

for (const draft of badDrafts) {
	deleteDraft.run(draft.id);
	if (draft.source_artifact_id) deleteArtifact.run(draft.source_artifact_id);
}

db.exec("PRAGMA wal_checkpoint(FULL);");
db.close();

console.log(JSON.stringify({
	backup: backupPath,
	deleted: badDrafts.length,
	titles: badDrafts.map((draft) => draft.title),
}, null, 2));
